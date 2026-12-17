import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import type { Session, User } from '@supabase/supabase-js'
import useSWR from 'swr'
import { requireSupabase, supabase } from '../lib/supabase'

export type Role = 'admin' | 'gestor' | 'almoxarifado' | 'licitacoes' | 'funcionario' | 'auditor'

export interface Profile {
  id: string
  instituicao_id: string
  nome: string
  role: Role
}

interface AuthContextValue {
  session: Session | null
  user: User | null
  profile: Profile | null
  loading: boolean
  profileLoading: boolean
  signIn: (email: string, password: string) => Promise<{ error: string | null }>
  signOut: () => Promise<void>
  refreshProfile: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)
  const user = session?.user ?? null

  const { data: profile, isLoading: profileLoading, mutate } = useSWR<Profile | null>(
    user ? ['institution-profile', user.id] : null,
    async () => {
      const client = requireSupabase()
      const { data, error } = await client
        .from('profiles')
        .select('id, instituicao_id, nome, role')
        .eq('id', user!.id)
        .maybeSingle()

      if (error) throw error
      return data as Profile | null
    },
    { revalidateOnFocus: true },
  )

  useEffect(() => {
    const client = supabase
    if (!client) {
      setLoading(false)
      return
    }

    let active = true
    const initialize = async () => {
      const code = new URLSearchParams(window.location.search).get('code')
      if (code && window.location.pathname === '/auth/callback') {
        await client.auth.exchangeCodeForSession(code)
        window.history.replaceState({}, '', '/')
      }

      const { data } = await client.auth.getSession()
      if (active) {
        setSession(data.session)
        setLoading(false)
      }
    }

    void initialize().catch(() => {
      if (active) {
        setSession(null)
        setLoading(false)
      }
    })
    const { data } = client.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession)
      setLoading(false)
    })

    return () => {
      active = false
      data.subscription.unsubscribe()
    }
  }, [])

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      user,
      profile: profile ?? null,
      loading,
      profileLoading: Boolean(user) && profileLoading,
      signIn: async (email, password) => {
        if (!supabase) return { error: 'A conexão segura não está configurada.' }
        const { error } = await supabase.auth.signInWithPassword({ email, password })
        if (!error) return { error: null }
        if (error.status === 429) return { error: 'Muitas tentativas. Aguarde alguns minutos e tente novamente.' }
        if (/invalid login credentials|invalid.*credential/i.test(error.message)) {
          return { error: 'E-mail ou senha inválidos.' }
        }
        if (/email not confirmed/i.test(error.message)) {
          return { error: 'Confirme seu e-mail antes de entrar.' }
        }
        return { error: 'Não foi possível entrar agora. Tente novamente mais tarde.' }
      },
      signOut: async () => {
        if (supabase) await supabase.auth.signOut()
        setSession(null)
        await mutate(null, false)
      },
      refreshProfile: async () => {
        await mutate()
      },
    }),
    [session, user, profile, loading, profileLoading, mutate],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth deve ser usado dentro de AuthProvider')
  return context
}
