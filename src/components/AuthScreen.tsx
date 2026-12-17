import { useState, type FormEvent } from 'react'
import { ArrowRight, KeyRound, ShieldCheck } from 'lucide-react'
import { useAuth } from '../auth/AuthContext'
import { supabase } from '../lib/supabase'

export function AuthScreen() {
  const { signIn } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setSubmitting(true)
    const result = await signIn(email.trim(), password)
    setSubmitting(false)
    if (result.error) setError(result.error)
  }

  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="login-title">
        <div className="brand-mark" aria-hidden="true">L</div>
        <p className="eyebrow">GESTÃO PÚBLICA · ACESSO SEGURO</p>
        <h1 id="login-title">LicitaFlow</h1>
        <p className="auth-description">Entre com sua conta institucional para acessar licitações, contratos e documentos.</p>
        {!supabase ? (
          <div className="notice notice-danger" role="alert">A conexão com o banco de dados não está configurada neste ambiente.</div>
        ) : (
          <form className="auth-form" onSubmit={handleSubmit}>
            <label className="field-label" htmlFor="email">E-mail institucional</label>
            <input id="email" autoComplete="username" type="email" required maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} />
            <label className="field-label" htmlFor="password">Senha</label>
            <input id="password" autoComplete="current-password" type="password" required minLength={8} maxLength={128} value={password} onChange={(event) => setPassword(event.target.value)} />
            {error && <div className="notice notice-danger" role="alert">{error}</div>}
            <button className="button button-primary button-full" disabled={submitting} type="submit">
              {submitting ? 'Verificando acesso…' : 'Entrar'} <ArrowRight size={17} aria-hidden="true" />
            </button>
          </form>
        )}
        <div className="auth-assurance"><ShieldCheck size={18} aria-hidden="true" /><span>Acesso protegido por autenticação e permissões da sua instituição.</span></div>
        <p className="auth-help"><KeyRound size={14} aria-hidden="true" /> Precisa de acesso? Solicite ao administrador da sua instituição.</p>
      </section>
    </main>
  )
}
