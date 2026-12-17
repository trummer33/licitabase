import { useState } from 'react'
import JSZip from 'jszip'
import useSWR from 'swr'
import { Archive, Download, History, LoaderCircle, RefreshCw, ShieldCheck } from 'lucide-react'
import type { Profile } from '../auth/AuthContext'
import { requireSupabase } from '../lib/supabase'

interface AuditEvent { id: string; actor_id: string | null; action: string; entity: string; entity_id: string | null; details: Record<string, unknown>; created_at: string; source?: 'legacy' | 'database' }
const dateTime = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'medium', timeStyle: 'short' })
const canViewAudit = new Set(['admin', 'gestor', 'auditor'])
const maximumBackupBytes = 100 * 1024 * 1024

export function AuditPage({ profile }: { profile: Profile }) {
  const canRead = canViewAudit.has(profile.role)
  const { data, error, isLoading, mutate } = useSWR(canRead ? ['institution-audit-events', profile.instituicao_id] : null, async () => {
    const client = requireSupabase()
    const [events, legacyEvents] = await Promise.all([
      client.from('audit_events').select('id, actor_id, action, entity, entity_id, details, created_at').eq('instituicao_id', profile.instituicao_id).order('created_at', { ascending: false }).limit(100),
      client.from('audit_logs').select('id, user_id, acao, entidade, entidade_id, detalhes, created_at').eq('instituicao_id', profile.instituicao_id).order('created_at', { ascending: false }).limit(100),
    ])
    if (events.error || legacyEvents.error) throw events.error ?? legacyEvents.error
    const current = ((events.data ?? []) as AuditEvent[]).map((event) => ({ ...event, source: 'database' as const }))
    const legacy = (legacyEvents.data ?? []).map((event) => ({ id: `legacy-${event.id}`, actor_id: event.user_id, action: event.acao, entity: event.entidade, entity_id: event.entidade_id, details: event.detalhes, created_at: event.created_at, source: 'legacy' as const }))
    return [...current, ...legacy].sort((left, right) => Date.parse(right.created_at) - Date.parse(left.created_at)).slice(0, 100)
  }, { refreshInterval: 30_000 })

  return (
    <div className="page-stack">
      <section className="page-intro"><div><p className="eyebrow">TRILHA IMUTÁVEL DE EVENTOS</p><h2>Histórico e auditoria</h2><p>Operações sobre documentos são registradas pelo banco, com usuário, ação e horário.</p></div><button className="button button-secondary" disabled={!canRead} onClick={() => void mutate()}><RefreshCw size={16} aria-hidden="true" /> Atualizar histórico</button></section>
      {!canRead && <div className="notice notice-neutral">A consulta de auditoria está disponível para administradores, gestores e auditores.</div>}
      {error && <div className="notice notice-danger" role="alert">Não foi possível ler a trilha de auditoria.</div>}
      <section className="content-panel"><div className="panel-heading"><div><p className="eyebrow">REGISTROS DA INSTITUIÇÃO</p><h3><History size={18} aria-hidden="true" /> Eventos recentes <span className="count-chip">{data?.length ?? 0}</span></h3></div><span className="intro-badge"><ShieldCheck size={15} aria-hidden="true" /> Somente leitura</span></div>
        {!canRead ? null : isLoading ? <p className="empty-state">Carregando histórico…</p> : !data?.length ? <p className="empty-state">Ainda não há eventos registrados para os documentos nesta instituição.</p> : <div className="table-wrap"><table><thead><tr><th>Data e hora</th><th>Evento</th><th>Entidade</th><th>Usuário</th><th>Detalhes</th></tr></thead><tbody>{data.map((event) => <tr key={event.id}><td>{dateTime.format(new Date(event.created_at))}</td><td><span className="event-pill">{event.action}</span>{event.source === 'legacy' && <small className="cell-subtitle">Registro legado</small>}</td><td>{event.entity}{event.entity_id ? <small className="cell-subtitle">{event.entity_id.slice(0, 8)}</small> : null}</td><td>{event.actor_id ? event.actor_id.slice(0, 8) : 'Sistema'}</td><td>{typeof event.details.name === 'string' ? event.details.name : '—'}</td></tr>)}</tbody></table></div>}
      </section>
      <p className="small-print">A trilha do banco não permite escrita direta pelo cliente; eventos são criados por gatilhos em operações documentais.</p>
    </div>
  )
}

export function BackupPage({ profile }: { profile: Profile }) {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  async function createBackup() {
    setBusy(true)
    setMessage('')
    setError('')
    const client = requireSupabase()
    try {
      const [institution, tenders, documents, events, legacyEvents] = await Promise.all([
        client.from('instituicoes').select('id, nome, cidade').eq('id', profile.instituicao_id).maybeSingle(),
        client.from('licitacoes').select('id, numero, fornecedor, vigencia_inicio, vigencia_fim, orcamento_global, saldo_financeiro, created_at').eq('instituicao_id', profile.instituicao_id).order('created_at', { ascending: false }).limit(5000),
        client.from('contract_documents').select('id, licitacao_id, original_name, content_type, size_bytes, sha256, ai_analysis, created_at, storage_path').eq('instituicao_id', profile.instituicao_id).order('created_at', { ascending: false }).limit(500),
        canViewAudit.has(profile.role) ? client.from('audit_events').select('id, actor_id, action, entity, entity_id, details, created_at').eq('instituicao_id', profile.instituicao_id).order('created_at', { ascending: false }).limit(5000) : Promise.resolve({ data: [], error: null }),
        canViewAudit.has(profile.role) ? client.from('audit_logs').select('id, user_id, acao, entidade, entidade_id, detalhes, created_at').eq('instituicao_id', profile.instituicao_id).order('created_at', { ascending: false }).limit(5000) : Promise.resolve({ data: [], error: null }),
      ])
      if (institution.error || tenders.error || documents.error || events.error || legacyEvents.error) throw new Error('query')
      const zip = new JSZip()
      zip.file('backup.json', JSON.stringify({ generatedAt: new Date().toISOString(), institution: institution.data, tenders: tenders.data, documents: documents.data?.map(({ storage_path: _path, ...document }) => document), auditEvents: events.data, legacyAuditLogs: legacyEvents.data }, null, 2))
      let totalBytes = 0
      for (const document of documents.data ?? []) {
        if (totalBytes + document.size_bytes > maximumBackupBytes) throw new Error('size')
        const { data: file, error: downloadError } = await client.storage.from('contract-documents').download(document.storage_path)
        if (downloadError || !file) throw new Error('file')
        totalBytes += file.size
        zip.file(`documentos/${document.id}.pdf`, file)
      }
      const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 1 } })
      const url = URL.createObjectURL(blob)
      const link = window.document.createElement('a')
      link.href = url
      link.download = `licitaflow-backup-${profile.instituicao_id.slice(0, 8)}-${new Date().toISOString().slice(0, 10)}.zip`
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1_000)
      setMessage(`Backup exportado com ${tenders.data?.length ?? 0} licitações e ${documents.data?.length ?? 0} PDFs. Mantenha esta cópia em local institucional protegido.`)
    } catch (cause) {
      const reason = cause instanceof Error ? cause.message : ''
      setError(reason === 'size' ? 'O conjunto de PDFs ultrapassa o limite de 100 MB por exportação. Exporte os documentos em lotes menores.' : 'Não foi possível gerar o backup. Verifique o armazenamento e as permissões da instituição.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="page-stack">
      <section className="page-intro"><div><p className="eyebrow">DADOS NA NUVEM</p><h2>Backup e sincronização</h2><p>O Supabase sincroniza os registros da sua instituição entre dispositivos autenticados.</p></div><span className="intro-badge"><RefreshCw size={15} aria-hidden="true" /> Sincronização ativa</span></section>
      {error && <div className="notice notice-danger" role="alert">{error}</div>}{message && <div className="notice notice-success" role="status">{message}</div>}
      <div className="backup-grid"><section className="backup-card backup-card-primary"><div className="backup-icon"><Archive size={21} aria-hidden="true" /></div><p className="eyebrow">EXPORTAÇÃO SOB DEMANDA</p><h3>Baixe uma cópia dos seus dados</h3><p>Gera um arquivo ZIP com as licitações, metadados dos documentos, histórico acessível e PDFs privados da sua instituição.</p><button className="button button-primary" disabled={busy} onClick={() => void createBackup()}>{busy ? <LoaderCircle className="spin" size={16} /> : <Download size={16} aria-hidden="true" />}{busy ? 'Preparando backup…' : 'Baixar backup ZIP'}</button></section>
        <section className="backup-card"><div className="backup-icon"><RefreshCw size={21} aria-hidden="true" /></div><p className="eyebrow">SINCRONIZAÇÃO MULTIDISPOSITIVO</p><h3>Uma conta, dados atualizados</h3><p>Entre com a mesma conta em outro dispositivo. Os dados são carregados do banco institucional, não do navegador local.</p><div className="sync-detail"><ShieldCheck size={17} aria-hidden="true" /><span>Acesso às linhas limitado pelo seu perfil e instituição.</span></div></section>
      </div>
      <div className="notice notice-neutral"><strong>Importante sobre recuperação:</strong> o ZIP é uma cópia exportada para download. A retenção automática e restauração pontual do banco dependem do plano e da política de backup configurados no projeto Supabase; este app não promete snapshots automáticos.</div>
    </div>
  )
}
