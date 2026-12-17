import { createClient } from '@supabase/supabase-js'
import type { ApiRequest } from './http'

const allowedRoles = new Set(['admin', 'gestor', 'licitacoes'])

export async function authorizeRequest(request: ApiRequest) {
  const authorization = request.headers.authorization
  const token = typeof authorization === 'string' && authorization.startsWith('Bearer ')
    ? authorization.slice(7)
    : ''
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.SUPABASE_ANON_KEY

  if (!token || !url || !key) return null

  const client = createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  })
  const { data: authData, error: authError } = await client.auth.getUser(token)
  if (authError || !authData.user) return null

  const { data: profile, error: profileError } = await client
    .from('profiles')
    .select('id, instituicao_id, nome, role')
    .eq('id', authData.user.id)
    .maybeSingle()

  if (profileError || !profile?.instituicao_id || !allowedRoles.has(profile.role)) return null
  return { client, user: authData.user, profile }
}
