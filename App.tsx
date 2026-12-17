import { lazy, Suspense, useState } from 'react'
import { AuthProvider, useAuth } from './src/auth/AuthContext'
import { AppShell, type PageKey } from './src/components/AppShell'
import { AuthScreen } from './src/components/AuthScreen'

const Dashboard = lazy(() => import('./src/pages/Dashboard').then((module) => ({ default: module.Dashboard })))
const Documents = lazy(() => import('./src/pages/Documents').then((module) => ({ default: module.Documents })))
const PncpSearch = lazy(() => import('./src/pages/PncpSearch').then((module) => ({ default: module.PncpSearch })))
const AuditPage = lazy(() => import('./src/pages/AuditAndBackup').then((module) => ({ default: module.AuditPage })))
const BackupPage = lazy(() => import('./src/pages/AuditAndBackup').then((module) => ({ default: module.BackupPage })))

function Portal() {
  const { user, profile, loading, profileLoading, signOut } = useAuth()
  const [page, setPage] = useState<PageKey>('overview')

  if (loading || (user && profileLoading)) {
    return <main className="loading-page"><div className="loading-indicator" /><p>Validando sua sessão institucional…</p></main>
  }
  if (!user) return <AuthScreen />
  if (!profile) {
    return <main className="loading-page"><section className="auth-card"><div className="brand-mark" aria-hidden="true">L</div><p className="eyebrow">ACESSO INSTITUCIONAL</p><h1>Conta sem vínculo</h1><p className="auth-description">Sua conta ainda não está vinculada a uma instituição. Peça ao administrador que atribua um perfil antes de acessar dados.</p><button className="button button-secondary button-full" onClick={() => void signOut()}>Sair da conta</button></section></main>
  }

  const content = page === 'overview'
    ? <Dashboard profile={profile} onNavigate={setPage} />
    : page === 'documents'
      ? <Documents profile={profile} />
      : page === 'pncp'
        ? <PncpSearch />
        : page === 'audit'
          ? <AuditPage profile={profile} />
          : <BackupPage profile={profile} />

  return <AppShell profile={profile} page={page} onNavigate={setPage} onSignOut={() => void signOut()}><Suspense fallback={<main className="loading-page"><div className="loading-indicator" /><p>Abrindo espaço de trabalho…</p></main>}>{content}</Suspense></AppShell>
}

export default function App() {
  return <AuthProvider><Portal /></AuthProvider>
}
