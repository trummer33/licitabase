import { authorizeRequest } from '../src/server/auth'
import { sendJson, type ApiRequest, type ApiResponse } from '../src/server/http'

function validDate(value: string | null) {
  if (!value || !/^\\d{8}$/.test(value)) return false
  const year = Number(value.slice(0, 4))
  const month = Number(value.slice(4, 6))
  const day = Number(value.slice(6, 8))
  const parsed = new Date(Date.UTC(year, month - 1, day))
  return parsed.getUTCFullYear() === year && parsed.getUTCMonth() === month - 1 && parsed.getUTCDate() === day
}

export default async function handler(request: ApiRequest, response: ApiResponse) {
  if (request.method !== 'GET') return sendJson(response, 405, { error: 'Método não permitido.' })

  const identity = await authorizeRequest(request)
  if (!identity) return sendJson(response, 401, { error: 'Sessão inválida ou permissão insuficiente.' })

  const query = new URL(request.url ?? '/', 'http://localhost').searchParams
  const today = new Date()
  const startDate = new Date(today)
  startDate.setDate(today.getDate() - 30)
  const formatDate = (date: Date) => `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}${String(date.getDate()).padStart(2, '0')}`
  const dataInicial = query.get('dataInicial') ?? formatDate(startDate)
  const dataFinal = query.get('dataFinal') ?? formatDate(today)
  const page = Number(query.get('pagina') ?? '1')

  if (!validDate(dataInicial) || !validDate(dataFinal) || !Number.isInteger(page) || page < 1 || page > 1000) {
    return sendJson(response, 400, { error: 'Informe datas válidas e uma página entre 1 e 1000.' })
  }
  const start = Date.parse(`${dataInicial.slice(0, 4)}-${dataInicial.slice(4, 6)}-${dataInicial.slice(6, 8)}T00:00:00Z`)
  const end = Date.parse(`${dataFinal.slice(0, 4)}-${dataFinal.slice(4, 6)}-${dataFinal.slice(6, 8)}T00:00:00Z`)
  if (end < start || end - start > 90 * 24 * 60 * 60 * 1000) {
    return sendJson(response, 400, { error: 'O intervalo deve ser de até 90 dias.' })
  }

  const upstream = new URL('https://pncp.gov.br/api/consulta/v1/contratos')
  upstream.searchParams.set('dataInicial', dataInicial)
  upstream.searchParams.set('dataFinal', dataFinal)
  upstream.searchParams.set('pagina', String(page))
  upstream.searchParams.set('tamanhoPagina', '10')

  try {
    const result = await fetch(upstream, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(12_000),
      cache: 'no-store',
    })
    if (!result.ok) return sendJson(response, 502, { error: 'A fonte oficial do PNCP não respondeu corretamente.' })
    response.setHeader('Cache-Control', 'private, max-age=60, stale-while-revalidate=120')
    response.statusCode = 200
    response.setHeader('Content-Type', 'application/json; charset=utf-8')
    response.end(await result.text())
  } catch {
    return sendJson(response, 502, { error: 'Não foi possível consultar o PNCP agora.' })
  }
}
