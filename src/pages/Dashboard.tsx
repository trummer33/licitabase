import { useMemo } from 'react'
import useSWR from 'swr'
import { ArrowUpRight, FileCheck2, FileClock, Landmark, RefreshCw } from 'lucide-react'
import type { Profile } from '../auth/AuthContext'
import { requireSupabase } from '../lib/supabase'

interface TenderRow { id: string; numero: string; fornecedor: string; vigencia_fim: string; saldo_financeiro: number }
interface DocumentRow { id: string; original_name: string; created_at: string }

const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })
const date = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'medium' })

export function Dashboard({ profile, onNavigate }: { profile: Profile; onNavigate: (page: 'documents' | 'pncp' | 'audit' | 'backup') => void }) {
  const { data, error, isLoading, mutate } = useSWR(['institution-dashboard', profile.instituicao_id], async () => {
    const client = requireSupabase()
    const [tenders, documents, audits] = await Promise.all([
      client.from('licitacoes').select('id, numero, fornecedor, vigencia_fim, saldo_financeiro').eq('instituicao_id', profile.instituicao_id).order('created_at', { ascending: false }).limit(100),
      client.from('contract_documents').select('id, original_name, created_at').eq('instituicao_id', profile.instituicao_id).order('created_at', { ascending: false }).limit(5),
      client.from('audit_events').select('id, action, entity, created_at').eq('instituicao_id', profile.instituicao_id).order('created_at', { ascending: false }).limit(5),
    ])
    if (tenders.error) throw tenders.error
    if (documents.error) throw documents.error
    return { tenders: (tenders.data ?? []) as TenderRow[], documents: (documents.data ?? []) as DocumentRow[], audits: audits.data ?? [] }
  }, { refreshInterval: 30_000, revalidateOnFocus: true })

  const metrics = useMemo(() => {
    const tenders = data?.tenders ?? []
    const expiring = tenders.filter((item) => {
      const remaining = new Date(`${item.vigencia_fim}T23:59:59`).getTime() - Date.now()
      return remaining >= 0 && remaining <= 45 * 24 * 60 * 60 * 1000
    }).length
    return [
      { label: 'Licitações acompanhadas', value: String(tenders.length), icon: Landmark, note: 'Registros da instituição' },
      { label: 'Documentos armazenados', value: String(data?.documents.length ?? 0), icon: FileCheck2, note: 'PDFs no repositório privado' },
      { label: 'Vigências próximas', value: String(expiring), icon: FileClock, note: 'Encerram em até 45 dias' },
    ]
  }, [data])

  return (
    <div className="page-stack">
      <section className="welcome-panel"><div><p className="eyebrow">PAINEL INSTITUCIONAL</p><h2>Bom dia, {profile.nome.split(' ')[0]}.</h2><p>O que acontece na sua instituição, em um só lugar.</p></div><button className="button button-secondary" onClick={() => void mutate()}><RefreshCw size={16} aria-hidden="true" /> Atualizar dados</button></section>
      {error && <div className="notice notice-danger" role="alert">Não foi possível carregar os dados institucionais. Verifique seu acesso e tente novamente.</div>}
      <section className="metric-grid" aria-label="Indicadores institucionais">
        {metrics.map(({ label, value, icon: Icon, note }) => <article className="metric-card" key={label}><div className="metric-icon"><Icon size={19} aria-hidden="true" /></div><p>{label}</p><strong>{isLoading ? '—' : value}</strong><span>{note}</span></article>)}
      </section>
      <div className="dashboard-grid">
        <section className="content-panel"><div className="panel-heading"><div><p className="eyebrow">ACOMPANHAMENTO</p><h3>Licitações recentes</h3></div><button className="text-action" onClick={() => onNavigate('pncp')}>Consultar PNCP <ArrowUpRight size={15} /></button></div>
          {isLoading ? <p className="empty-state">Carregando dados da instituição…</p> : !data?.tenders.length ? <p className="empty-state">Nenhuma licitação cadastrada ainda. Consulte o PNCP para acompanhar contratações oficiais.</p> : <div className="table-wrap"><table><thead><tr><th>Número</th><th>Fornecedor</th><th>Vigência</th><th>Saldo</th></tr></thead><tbody>{data.tenders.slice(0, 6).map((row) => <tr key={row.id}><td>{row.numero}</td><td>{row.fornecedor}</td><td>{date.format(new Date(`${row.vigencia_fim}T00:00:00`))}</td><td>{money.format(Number(row.saldo_financeiro))}</td></tr>)}</tbody></table></div>}
        </section>
        <section className="content-panel"><div className="panel-heading"><div><p className="eyebrow">ARQUIVO DIGITAL</p><h3>Documentos recentes</h3></div><button className="text-action" onClick={() => onNavigate('documents')}>Ver documentos <ArrowUpRight size={15} /></button></div>
          {isLoading ? <p className="empty-state">Carregando…</p> : !data?.documents.length ? <p className="empty-state">Os contratos e PDFs importados aparecerão aqui.</p> : <ul className="activity-list">{data.documents.map((item) => <li key={item.id}><div className="list-icon"><FileCheck2 size={16} /></div><div><strong>{item.original_name}</strong><span>Importado em {date.format(new Date(item.created_at))}</span></div></li>)}</ul>}
        </section>
      </div>
      <section className="sync-strip"><div className="sync-mark"><RefreshCw size={17} aria-hidden="true" /></div><div><strong>Seus dados estão sincronizados</strong><span>As alterações são salvas no Supabase e ficam disponíveis nos dispositivos autorizados.</span></div><button className="text-action" onClick={() => onNavigate('backup')}>Opções de backup <ArrowUpRight size={15} /></button></section>
    </div>
  )
}
