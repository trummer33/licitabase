import type { ReactNode } from 'react'
import { Activity, Archive, ClipboardList, FileText, LayoutDashboard, LogOut, Search, ShieldCheck } from 'lucide-react'
import type { Profile } from '../auth/AuthContext'

export type PageKey = 'overview' | 'documents' | 'pncp' | 'audit' | 'backup'

const navigation: { key: PageKey; label: string; icon: typeof LayoutDashboard }[] = [
  { key: 'overview', label: 'Visão geral', icon: LayoutDashboard },
  { key: 'documents', label: 'Documentos', icon: FileText },
  { key: 'pncp', label: 'Licitações oficiais', icon: Search },
  { key: 'audit', label: 'Auditoria', icon: Activity },
  { key: 'backup', label: 'Backup e sync', icon: Archive },
]

const pageTitles: Record<PageKey, string> = {
  overview: 'Visão geral', documents: 'Contratos e documentos', pncp: 'Fonte oficial · PNCP', audit: 'Histórico e auditoria', backup: 'Backup e sincronização',
}

export function AppShell({ profile, page, onNavigate, onSignOut, children }: {
  profile: Profile
  page: PageKey
  onNavigate: (page: PageKey) => void
  onSignOut: () => void
  children: ReactNode
}) {
  return (
    <div className="app-frame">
      <aside className="sidebar" aria-label="Navegação principal">
        <div className="sidebar-brand"><div className="brand-mark brand-mark-small" aria-hidden="true">L</div><div><strong>LicitaFlow</strong><span>Gestão institucional</span></div></div>
        <p className="sidebar-label">ESPAÇO DE TRABALHO</p>
        <nav className="sidebar-nav">
          {navigation.map(({ key, label, icon: Icon }) => (
            <button key={key} className={`nav-item ${page === key ? 'nav-item-active' : ''}`} onClick={() => onNavigate(key)} aria-current={page === key ? 'page' : undefined}>
              <Icon size={18} aria-hidden="true" /><span>{label}</span>
            </button>
          ))}
        </nav>
        <div className="sidebar-footnote"><ShieldCheck size={16} aria-hidden="true" /><span>Dados isolados por instituição</span></div>
      </aside>
      <div className="app-main">
        <header className="topbar">
          <div className="topbar-title"><span className="mobile-brand"><ClipboardList size={18} aria-hidden="true" /> LicitaFlow</span><h1>{pageTitles[page]}</h1></div>
          <div className="user-menu"><div className="user-avatar" aria-hidden="true">{profile.nome.slice(0, 1).toUpperCase()}</div><div className="user-details"><strong>{profile.nome}</strong><span>{profile.role}</span></div><button className="icon-button" onClick={onSignOut} aria-label="Sair da conta" title="Sair"><LogOut size={18} /></button></div>
        </header>
        <main className="page-content">{children}</main>
      </div>
    </div>
  )
}
