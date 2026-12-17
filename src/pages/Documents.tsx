import { useMemo, useState, type ChangeEvent } from 'react'
import useSWR from 'swr'
import { FileCheck2, FileUp, LoaderCircle, Search, Sparkles, SquareArrowOutUpRight } from 'lucide-react'
import type { Profile } from '../auth/AuthContext'
import { requireSupabase } from '../lib/supabase'

interface DocumentRecord {
  id: string
  licitacao_id: string | null
  storage_path: string
  original_name: string
  size_bytes: number
  ai_analysis: { analysis?: string; model?: string; analyzed_at?: string } | null
  created_at: string
}
interface TenderRecord { id: string; numero: string; fornecedor: string }

const date = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'medium' })
const allowedUploadRoles = new Set(['admin', 'gestor', 'licitacoes'])

function formatBytes(bytes: number) {
  return new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 }).format(bytes / 1024 / 1024) + ' MB'
}

async function extractPdfText(file: Blob) {
  const [{ GlobalWorkerOptions, getDocument }, workerModule] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ])
  GlobalWorkerOptions.workerSrc = workerModule.default
  const document = await getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise
  const pages: string[] = []
  for (let pageNumber = 1; pageNumber <= Math.min(document.numPages, 120); pageNumber += 1) {
    const page = await document.getPage(pageNumber)
    const content = await page.getTextContent()
    pages.push(content.items.map((item) => 'str' in item ? item.str : '').join(' '))
  }
  return pages.join('\n').slice(0, 80_000)
}

export function Documents({ profile }: { profile: Profile }) {
  const client = requireSupabase()
  const canUpload = allowedUploadRoles.has(profile.role)
  const [file, setFile] = useState<File | null>(null)
  const [tenderId, setTenderId] = useState('')
  const [search, setSearch] = useState('')
  const [busy, setBusy] = useState(false)
  const [analyzingId, setAnalyzingId] = useState<string | null>(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const { data, error: loadError, isLoading, mutate } = useSWR(['institution-documents', profile.instituicao_id], async () => {
    const [documents, tenders] = await Promise.all([
      client.from('contract_documents').select('id, licitacao_id, storage_path, original_name, size_bytes, ai_analysis, created_at').eq('instituicao_id', profile.instituicao_id).order('created_at', { ascending: false }).limit(200),
      client.from('licitacoes').select('id, numero, fornecedor').eq('instituicao_id', profile.instituicao_id).order('created_at', { ascending: false }).limit(200),
    ])
    if (documents.error) throw documents.error
    if (tenders.error) throw tenders.error
    return { documents: documents.data as DocumentRecord[], tenders: tenders.data as TenderRecord[] }
  })

  const visibleDocuments = useMemo(() => (data?.documents ?? []).filter((item) => item.original_name.toLowerCase().includes(search.toLowerCase())), [data, search])

  function onFileChange(event: ChangeEvent<HTMLInputElement>) {
    setError('')
    const nextFile = event.target.files?.[0] ?? null
    if (!nextFile) return setFile(null)
    if (nextFile.type !== 'application/pdf' || nextFile.size > 25 * 1024 * 1024 || nextFile.size === 0) {
      setFile(null)
      event.target.value = ''
      setError('Selecione um PDF válido de até 25 MB.')
      return
    }
    setFile(nextFile)
  }

  async function uploadDocument(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!file || !canUpload) return
    setBusy(true)
    setError('')
    setMessage('')
    const prefix = new Uint8Array(await file.slice(0, 5).arrayBuffer())
    if (new TextDecoder().decode(prefix) !== '%PDF-') {
      setError('O arquivo selecionado não parece ser um PDF válido.')
      setBusy(false)
      return
    }
    const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer())
    const sha256 = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
    const path = `${profile.instituicao_id}/${crypto.randomUUID()}.pdf`
    const { error: storageError } = await client.storage.from('contract-documents').upload(path, file, { contentType: 'application/pdf', upsert: false })
    if (storageError) {
      setError('O PDF não pôde ser armazenado. Confirme suas permissões e tente novamente.')
      setBusy(false)
      return
    }
    const { error: rowError } = await client.from('contract_documents').insert({
      instituicao_id: profile.instituicao_id,
      licitacao_id: tenderId || null,
      storage_path: path,
      original_name: file.name.slice(0, 255),
      content_type: 'application/pdf',
      size_bytes: file.size,
      sha256,
    })
    if (rowError) {
      const { error: cleanupError } = await client.storage.from('contract-documents').remove([path])
      setError(cleanupError ? 'O registro do documento falhou e o arquivo temporário não pôde ser removido. Avise o administrador para revisar o armazenamento.' : 'O registro do documento não foi salvo. Nenhuma cópia foi mantida no armazenamento.')
      setBusy(false)
      return
    }
    setFile(null)
    setTenderId('')
    setMessage('PDF armazenado com acesso privado e registrado no histórico de auditoria.')
    setBusy(false)
    await mutate()
  }

  async function analyzeDocument(document: DocumentRecord) {
    setAnalyzingId(document.id)
    setError('')
    setMessage('')
    try {
      const { data: storedPdf, error: downloadError } = await client.storage.from('contract-documents').download(document.storage_path)
      if (downloadError || !storedPdf) throw new Error('download')
      const text = await extractPdfText(storedPdf)
      if (text.trim().length < 100) throw new Error('empty')
      const { data: sessionData } = await client.auth.getSession()
      const response = await fetch('/api/analyze-document', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionData.session?.access_token ?? ''}` },
        body: JSON.stringify({ documentId: document.id, text }),
      })
      const result = await response.json() as { analysis?: string; error?: string }
      if (!response.ok || !result.analysis) throw new Error(result.error ?? 'analysis')
      setMessage(`Análise concluída para ${document.original_name}. Revise as conclusões antes de utilizá-las.`)
      await mutate()
    } catch (cause) {
      const reason = cause instanceof Error ? cause.message : ''
      setError(reason === 'empty' ? 'Não foi possível extrair texto deste PDF. Verifique se ele contém texto pesquisável.' : 'A análise não foi concluída. Verifique o arquivo, sua permissão e a conexão com o serviço de IA.')
    } finally {
      setAnalyzingId(null)
    }
  }

  async function openDocument(document: DocumentRecord) {
    const previewWindow = window.open('about:blank', '_blank')
    if (!previewWindow) {
      setError('Permita a abertura de uma nova aba para visualizar o PDF.')
      return
    }
    previewWindow.opener = null
    const { data: signed, error: signedError } = await client.storage.from('contract-documents').createSignedUrl(document.storage_path, 60)
    if (signedError || !signed?.signedUrl) {
      previewWindow.close()
      setError('Não foi possível abrir este PDF com as permissões atuais.')
      return
    }
    previewWindow.location.href = signed.signedUrl
  }

  return (
    <div className="page-stack">
      <section className="page-intro"><div><p className="eyebrow">REPOSITÓRIO PRIVADO</p><h2>Contratos e documentos</h2><p>Armazene PDFs por instituição e use IA para resumir cláusulas e prazos.</p></div><div className="intro-badge"><ShieldIcon /> Dados protegidos por RLS</div></section>
      {error && <div className="notice notice-danger" role="alert">{error}</div>}{message && <div className="notice notice-success" role="status">{message}</div>}{loadError && <div className="notice notice-danger" role="alert">Não foi possível carregar documentos desta instituição.</div>}
      {canUpload && <form className="upload-panel" onSubmit={(event) => void uploadDocument(event)}>
        <div className="upload-panel-heading"><div className="upload-icon"><FileUp size={20} aria-hidden="true" /></div><div><h3>Importar contrato em PDF</h3><p>PDF privado, até 25 MB. Os arquivos ficam isolados por instituição.</p></div></div>
        <div className="upload-controls"><label className="file-drop" htmlFor="contract-pdf"><input id="contract-pdf" type="file" accept="application/pdf,.pdf" onChange={onFileChange} /><span><FileUp size={17} aria-hidden="true" />{file ? file.name : 'Selecionar arquivo PDF'}</span><small>{file ? formatBytes(file.size) : 'PDF · máximo de 25 MB'}</small></label>
          <label className="field-label tender-select-label" htmlFor="tender-link">Licitação relacionada <select id="tender-link" value={tenderId} onChange={(event) => setTenderId(event.target.value)}><option value="">Sem vínculo</option>{(data?.tenders ?? []).map((tender) => <option key={tender.id} value={tender.id}>{tender.numero} · {tender.fornecedor}</option>)}</select></label>
          <button className="button button-primary" disabled={!file || busy}><FileUp size={16} aria-hidden="true" />{busy ? 'Enviando…' : 'Armazenar PDF'}</button>
        </div>
      </form>}
      {!canUpload && <div className="notice notice-neutral">Seu perfil permite consulta. Para importar ou analisar documentos, solicite a permissão de licitações ao administrador.</div>}
      <section className="content-panel"><div className="panel-heading"><div><p className="eyebrow">ARQUIVO INSTITUCIONAL</p><h3>Documentos armazenados <span className="count-chip">{visibleDocuments.length}</span></h3></div><label className="search-box"><Search size={16} aria-hidden="true" /><input aria-label="Buscar documentos" placeholder="Buscar PDF…" value={search} onChange={(event) => setSearch(event.target.value)} /></label></div>
        {isLoading ? <p className="empty-state">Carregando documentos…</p> : !visibleDocuments.length ? <p className="empty-state">Nenhum PDF importado nesta instituição.</p> : <div className="document-list">{visibleDocuments.map((document) => <article className="document-row" key={document.id}><div className="list-icon"><FileCheck2 size={18} aria-hidden="true" /></div><div className="document-main"><strong>{document.original_name}</strong><span>{formatBytes(document.size_bytes)} · {date.format(new Date(document.created_at))}</span>{document.ai_analysis?.analysis && <details className="analysis-details"><summary>Ver análise da IA</summary><p>{document.ai_analysis.analysis}</p><small>Assistida por IA · requer revisão humana</small></details>}</div><div className="document-actions"><button className="icon-button" onClick={() => void openDocument(document)} title="Abrir PDF" aria-label={`Abrir ${document.original_name}`}><SquareArrowOutUpRight size={17} /></button>{canUpload && <button className="button button-secondary button-compact" disabled={analyzingId === document.id} onClick={() => void analyzeDocument(document)}>{analyzingId === document.id ? <LoaderCircle className="spin" size={16} /> : <Sparkles size={16} />}<span>{analyzingId === document.id ? 'Analisando…' : 'Analisar'}</span></button>}</div></article>)}</div>}
      </section>
      <p className="small-print">As análises são apoio operacional, não substituem validação jurídica ou conferência dos documentos originais.</p>
    </div>
  )
}

function ShieldIcon() {
  return <FileCheck2 size={15} aria-hidden="true" />
}
