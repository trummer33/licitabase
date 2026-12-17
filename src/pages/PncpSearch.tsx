import { useState } from 'react'
import { ArrowUpRight, ExternalLink, Search, ShieldCheck } from 'lucide-react'
import { useAuth } from '../auth/AuthContext'

interface PncpContract {
  numeroContratoEmpenho?: string
  objetoContrato?: string
  valorGlobal?: number | string
  dataVigenciaInicio?: string
  dataVigenciaFim?: string
  dataAssinatura?: string
  numeroControlePNCP?: string
  nomeRazaoSocialFornecedor?: string
  orgaoEntidade?: { razaoSocial?: string; cnpj?: string }
  unidadeOrgao?: { nomeUnidade?: string; municipioNome?: string; ufSigla?: string }
  [key: string]: unknown
}
interface PncpResult { data?: PncpContract[]; items?: PncpContract[]; totalRegistros?: number; totalPaginas?: number; [key: string]: unknown }

function localDate(offsetDays = 0) {
  const date = new Date()
  date.setDate(date.getDate() + offsetDays)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}
function apiDate(value: string) { return value.replace(/-/g, '') }
function safeText(value: unknown, fallback = 'Não informado') { return typeof value === 'string' && value.trim() ? value : fallback }

export function PncpSearch() {
  const { session } = useAuth()
  const [startDate, setStartDate] = useState(localDate(-30))
  const [endDate, setEndDate] = useState(localDate())
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [result, setResult] = useState<PncpResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function searchContracts(event?: React.FormEvent<HTMLFormElement>, targetPage = page) {
    event?.preventDefault()
    setLoading(true)
    setError('')
    try {
      const params = new URLSearchParams({ dataInicial: apiDate(startDate), dataFinal: apiDate(endDate), pagina: String(targetPage) })
      const response = await fetch(`/api/pncp-contracts?${params}`, { headers: { Authorization: `Bearer ${session?.access_token ?? ''}` } })
      const json = await response.json() as PncpResult & { error?: string }
      if (!response.ok) throw new Error(json.error ?? 'PNCP indisponível')
      setResult(json)
    } catch {
      setError('A consulta à fonte oficial não foi concluída. Verifique as datas e tente novamente.')
    } finally {
      setLoading(false)
    }
  }

  const contracts = result?.data ?? result?.items ?? []
  const filtered = contracts.filter((contract) => `${contract.objetoContrato ?? ''} ${contract.nomeRazaoSocialFornecedor ?? ''} ${contract.orgaoEntidade?.razaoSocial ?? ''}`.toLocaleLowerCase('pt-BR').includes(search.toLocaleLowerCase('pt-BR')))
  const totalPages = Number(result?.totalPaginas ?? 1)

  return (
    <div className="page-stack">
      <section className="page-intro"><div><p className="eyebrow">DADOS PÚBLICOS · FONTE PRIMÁRIA</p><h2>Consulte contratos publicados no PNCP</h2><p>Consulta autenticada para usuários da instituição, com dados obtidos diretamente da API oficial do Portal Nacional de Contratações Públicas.</p></div><a className="intro-badge link-badge" href="https://pncp.gov.br/app/contratos" target="_blank" rel="noreferrer"><ShieldCheck size={15} aria-hidden="true" /> Portal oficial <ExternalLink size={13} aria-hidden="true" /></a></section>
      <form className="content-panel pncp-filters" onSubmit={(event) => void searchContracts(event)}><label className="field-label" htmlFor="date-start">Data inicial<input id="date-start" type="date" required value={startDate} onChange={(event) => setStartDate(event.target.value)} /></label><label className="field-label" htmlFor="date-end">Data final<input id="date-end" type="date" required value={endDate} onChange={(event) => setEndDate(event.target.value)} /></label><button className="button button-primary" disabled={loading}>{loading ? 'Consultando…' : <><Search size={16} aria-hidden="true" /> Consultar PNCP</>}</button></form>
      {error && <div className="notice notice-danger" role="alert">{error}</div>}
      {result && <section className="content-panel"><div className="panel-heading"><div><p className="eyebrow">RETORNO DA API OFICIAL</p><h3>Contratos publicados <span className="count-chip">{result.totalRegistros ?? filtered.length}</span></h3></div><label className="search-box"><Search size={16} aria-hidden="true" /><input aria-label="Filtrar resultados do PNCP" placeholder="Filtrar resultados…" value={search} onChange={(event) => setSearch(event.target.value)} /></label></div>
        {!filtered.length ? <p className="empty-state">Nenhum resultado para este filtro e período.</p> : <div className="pncp-results">{filtered.map((contract, index) => {
          const control = safeText(contract.numeroControlePNCP, '')
          const link = control ? `https://pncp.gov.br/app/contratos/${encodeURIComponent(control)}` : 'https://pncp.gov.br/app/contratos'
          return <article className="pncp-result" key={`${control}-${index}`}><div className="pncp-result-top"><span className="result-number">{safeText(contract.numeroContratoEmpenho, 'Contrato sem número')}</span><span className="official-pill">PNCP</span></div><h4>{safeText(contract.objetoContrato, 'Objeto não informado pela fonte')}</h4><p>{safeText(contract.orgaoEntidade?.razaoSocial)} · {safeText(contract.unidadeOrgao?.municipioNome)}, {safeText(contract.unidadeOrgao?.ufSigla, '')}</p><div className="pncp-result-meta"><span>Fornecedor: <strong>{safeText(contract.nomeRazaoSocialFornecedor)}</strong></span><span>Valor: <strong>{typeof contract.valorGlobal === 'number' || typeof contract.valorGlobal === 'string' ? new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(contract.valorGlobal)) : 'Não informado'}</strong></span><a href={link} target="_blank" rel="noreferrer">Ver publicação <ArrowUpRight size={14} aria-hidden="true" /></a></div></article>
        })}</div>}
        <div className="pagination"><span>Página {page}{totalPages > 1 ? ` de ${totalPages}` : ''}</span><div><button className="button button-secondary button-compact" disabled={page <= 1 || loading} onClick={() => { const nextPage = page - 1; setPage(nextPage); void searchContracts(undefined, nextPage) }}>Anterior</button><button className="button button-secondary button-compact" disabled={page >= totalPages || loading} onClick={() => { const nextPage = page + 1; setPage(nextPage); void searchContracts(undefined, nextPage) }}>Próxima</button></div></div>
      </section>}
      {!result && !loading && <section className="pncp-empty"><div className="official-mark"><LandmarkIcon /></div><h3>Consulta direto na fonte</h3><p>Escolha um período de até 90 dias. Os resultados não são mockups nem uma cópia local: vêm da API oficial e abrem no registro do PNCP.</p></section>}
      <p className="small-print">Fonte: <a href="https://pncp.gov.br/api/consulta/swagger-ui/index.html" target="_blank" rel="noreferrer">API de consulta do PNCP</a>. O conteúdo publicado é de responsabilidade dos órgãos contratantes.</p>
    </div>
  )
}

function LandmarkIcon() { return <ShieldCheck size={22} aria-hidden="true" /> }
