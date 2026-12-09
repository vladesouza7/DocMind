import { useCallback, useEffect, useRef, useState } from 'react'
import type { Api } from '../../shared/api/client'
import { friendlyError } from '../../shared/lib/errors'
import { plural } from '../../shared/lib/format'
import { cleanText } from '../../shared/lib/text'
import type { GraphMode, GraphReindexOut, GraphSearchOut, Job, KnowledgeBase, LocalDoc } from '../../shared/api/types'
import { Alert, Badge, Button, Card, EmptyState, Icon, Modal } from '../../shared/ui'
import ChipMenu from '../../shared/ui/ChipMenu'
import { useToast } from '../../shared/ui/Toast'
import { useDocNames } from '../documents/useDocNames'
import { FINAL_JOB, jobFailure } from '../documents/jobMessages'
import GraphView, { colorOf } from './GraphView'
import { useAccess } from '../auth/access'
import { useStored } from '../../shared/hooks/useStored'
import { Description } from './Description'

const MODES = [
  { value: '', label: 'Modo da pasta', hint: 'Usa o modo configurado na pasta' },
  { value: 'hybrid', label: 'Híbrido', hint: 'Entidades próximas e temas gerais' },
  { value: 'local', label: 'Local', hint: 'Entidades e vizinhos diretos' },
  { value: 'global', label: 'Global', hint: 'Relações e temas da pasta inteira' },
  { value: 'mix', label: 'Misto', hint: 'Grafo somado à busca por vetores' },
  { value: 'naive', label: 'Simples', hint: 'Só trechos, sem o grafo' },
]

interface GraphConfig {
  enabled?: boolean
  model?: string
  provider?: string
  mode?: string
}

// Os documentos desta pasta enviados por este navegador (gravados pela tela Documentos).
function uploadJobsOf(slug: string): Tracked[] {
  try {
    const docs = JSON.parse(localStorage.getItem(`vrag.docs.${slug}`) || '[]') as LocalDoc[]
    return docs.filter((d) => d.graphJobId).map((d) => ({ title: d.title, jobId: d.graphJobId! }))
  } catch {
    return []
  }
}

interface Tracked {
  jobId: string
  /** Sem título, o nome vem do documento da tarefa. */
  title?: string
}

/** Tarefas da última remontagem do grafo desta pasta, guardadas neste navegador. */
const reindexKey = (slug: string) => `vrag.graphReindex.${slug}`

/** Andamento das tarefas do grafo. Uma falha não tira o documento do chat. */
function GraphJobs({ api, slug, tracked, label, unit, onDismiss }: {
  api: Api
  slug: string
  tracked: Tracked[]
  label: string
  unit: [string, string]
  onDismiss?: () => void
}) {
  const docNames = useDocNames(slug)
  const [jobs, setJobs] = useState<{ title: string; job: Job | null }[]>([])
  const [loading, setLoading] = useState(false)
  const ids = tracked.map((t) => t.jobId).join(',')
  const refresh = useCallback(async () => {
    if (!tracked.length) return setJobs([])
    setLoading(true)
    setJobs(await Promise.all(tracked.map(async (t) => {
      const job = await api.getJob(t.jobId).catch(() => null)
      const docId = typeof job?.input.document_id === 'string' ? job.input.document_id : ''
      return { title: t.title ?? docNames.nameOf(docId, 'Documento'), job }
    })))
    setLoading(false)
    // Refaz só quando a lista de tarefas muda; o nome do documento é lido na hora.
  }, [api, ids])
  useEffect(() => {
    refresh()
  }, [refresh])
  const running = jobs.filter((j) => j.job && !FINAL_JOB.has(j.job.status)).length
  useEffect(() => {
    if (!running) return
    const timer = setInterval(refresh, 5000)
    return () => clearInterval(timer)
  }, [running, refresh])

  if (!jobs.length) return null
  const done = jobs.filter((j) => j.job?.status === 'succeeded').length
  const failed = jobs.filter((j) => j.job && (j.job.status === 'failed' || j.job.status === 'cancelled'))
  const lost = jobs.filter((j) => !j.job).length
  return (
    <Card className="card-pad graph-jobs" aria-live="polite">
      <div className="row" style={{ gap: '0.75rem' }}>
        <Icon name={running ? 'loader-4-line' : failed.length ? 'error-warning-line' : 'checkbox-circle-line'} className={running ? 'spin' : ''} />
        <span className="grow">
          <b>{label}: {done} de {plural(jobs.length, unit[0], unit[1])}</b>
          {running > 0 && `, ${running} em processamento`}
          {failed.length > 0 && `, ${failed.length} com falha`}
          {lost > 0 && `, ${lost} sem informação`}.
        </span>
        <Button size="sm" icon="refresh-line" loading={loading} onClick={refresh}>Atualizar</Button>
        {onDismiss && !running && (
          <button type="button" className="icon-btn sm" aria-label="Fechar o andamento" title="Fechar" onClick={onDismiss}><Icon name="close-line" /></button>
        )}
      </div>
      {failed.map(({ title, job }) => {
        const f = jobFailure(job!)
        return (
          <Alert key={job!.id} title={`${title}:`}>
            {f?.message}
            {f?.technical && <div className="small mono">Detalhe técnico: {f.technical}</div>}
          </Alert>
        )
      })}
    </Card>
  )
}

/** Grafo de conhecimento (LightRAG, ADR-0032): entidades, relações e os trechos que as sustentam. */
export default function GraphScreen({ api, kb }: { api: Api; kb: KnowledgeBase }) {
  const toast = useToast()
  const docNames = useDocNames(kb.slug)
  const [uploads] = useState(() => uploadJobsOf(kb.slug))
  const config = kb.config as { graph?: GraphConfig; retrieval?: { retrievers?: string[] } }
  const graph = config.graph ?? {}
  const inChat = (config.retrieval?.retrievers ?? []).includes('graph')
  const [query, setQuery] = useState('')
  const [mode, setMode] = useState('')
  const [result, setResult] = useState<GraphSearchOut | null>(null)
  const [searched, setSearched] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [reindex, setReindex] = useState<GraphReindexOut | null>(null)
  const [reindexing, setReindexing] = useState(false)
  const [reindexJobs, setReindexJobs] = useStored<string[]>(reindexKey(kb.slug), [])
  const canReindex = useAccess().can('admin')
  const lastSearch = useRef(0) // número da última busca: a resposta de uma busca anterior é descartada

  async function search(e: React.FormEvent) {
    e.preventDefault()
    await runSearch(query)
  }

  async function runSearch(term: string, searchMode = mode) {
    const q = term.trim()
    if (!q) return
    const id = ++lastSearch.current
    setQuery(q)
    setLoading(true)
    setError(null)
    try {
      const out = await api.graphSearch(kb.slug, q, (searchMode || null) as GraphMode | null, null)
      if (id !== lastSearch.current) return
      setResult(out)
      setSearched(q)
    } catch (err) {
      if (id === lastSearch.current) setError(friendlyError(err))
    } finally {
      if (id === lastSearch.current) setLoading(false)
    }
  }

  // Com um resultado na tela, trocar o modo refaz a busca: o desenho não fica com o modo antigo.
  function changeMode(next: string) {
    if (next === mode) return
    setMode(next)
    if (result || error) void runSearch(query || searched, next)
  }

  async function previewReindex() {
    setReindexing(true)
    try {
      setReindex(await api.graphReindex(kb.slug, false))
    } catch (err) {
      toast('error', friendlyError(err))
    } finally {
      setReindexing(false)
    }
  }

  async function confirmReindex() {
    setReindexing(true)
    try {
      const out = await api.graphReindex(kb.slug, true)
      toast('success', `Remontagem iniciada: ${plural(out.jobs, 'tarefa criada', 'tarefas criadas')}.`)
      setReindexJobs(out.job_ids ?? [])
      setReindex(null)
    } catch (err) {
      toast('error', friendlyError(err))
    } finally {
      setReindexing(false)
    }
  }

  return (
    <div className="graph-page">
      <header className="docs-head">
        <div>
          <h1>Grafo de conhecimento</h1>
          <p className="docs-count">Pessoas, lugares, assuntos e as relações entre eles, extraídos dos documentos.</p>
        </div>
        {graph.enabled && canReindex && (
          <div className="docs-actions">
            <Button icon="restart-line" loading={reindexing && !reindex} onClick={previewReindex}>Remontar o grafo</Button>
          </div>
        )}
      </header>

      {graph.enabled ? (
        <div className="row wrap" style={{ gap: '0.375rem' }}>
          <Badge tone="success" icon="checkbox-circle-line">Grafo ligado nesta pasta</Badge>
          {graph.model && <Badge icon="cpu-line">Extração: {graph.model}</Badge>}
          {graph.mode && <Badge icon="route-line">Modo {graph.mode}</Badge>}
          <Badge tone={inChat ? 'brand' : 'warning'} icon={inChat ? 'chat-check-line' : 'chat-off-line'}>
            {inChat ? 'O chat usa o grafo nas respostas' : 'O chat não usa o grafo (falta o retriever graph)'}
          </Badge>
        </div>
      ) : (
        <Alert tone="warning" title="O grafo está desligado nesta pasta.">
          A busca abaixo vai devolver um erro. O grafo é ligado ao criar uma pasta (opção “Grafo de conhecimento”), e o servidor precisa de
          VLADE_GRAPH__DATABASE_URL. Para usar o grafo com estes documentos, crie uma pasta com o grafo e envie os arquivos de novo.
        </Alert>
      )}

      <GraphJobs
        api={api}
        slug={kb.slug}
        tracked={reindexJobs.map((jobId) => ({ jobId }))}
        label="Remontagem do grafo"
        unit={['documento pronto', 'documentos prontos']}
        onDismiss={() => setReindexJobs([])}
      />
      <GraphJobs api={api} slug={kb.slug} tracked={uploads} label="Grafo" unit={['arquivo pronto', 'arquivos prontos']} />

      <form className="search-box graph-search" onSubmit={search} role="search">
        <div className="search-row">
          <Icon name="share-circle-line" />
          <label htmlFor="graph-q" className="sr-only">Pergunta ou termo</label>
          <input id="graph-q" placeholder="Uma pergunta ou um termo, como o nome de uma pessoa ou de um assunto" value={query} onChange={(e) => setQuery(e.target.value)} autoComplete="off" />
        </div>
        <div className="composer-bar">
          <ChipMenu icon="route-line" label="Modo da busca" value={mode} onChange={changeMode} options={MODES} />
          <span className="grow" />
          <button type="submit" className="send-btn" disabled={!query.trim() || loading} aria-label="Buscar no grafo" title="Buscar no grafo">
            <Icon name={loading ? 'loader-4-line' : 'arrow-up-line'} className={loading ? 'spin' : ''} />
          </button>
        </div>
      </form>

      {error && <Alert>{error}</Alert>}

      {!result && !error && graph.enabled && (
        // Antes da primeira busca a tela não tem o que desenhar: diz o que fazer e sugere a pasta.
        <EmptyState
          icon="share-circle-line"
          title="Busque um termo para ver o grafo"
          actions={
            <Button icon="search-line" loading={loading} onClick={() => runSearch(kb.name)}>
              Buscar “{kb.name}”
            </Button>
          }
        >
          O desenho mostra as pessoas, os lugares e os assuntos ligados à busca e as relações entre eles. Digite uma
          pergunta ou um nome na caixa acima.
        </EmptyState>
      )}

      {result && (
        <>
          <p className="search-meta">
            {plural(result.entities.length, 'entidade', 'entidades')}, {plural(result.relations.length, 'relação', 'relações')} e{' '}
            {plural(result.chunks.length, 'trecho', 'trechos')} para “{searched}”.
          </p>
          {result.entities.length + result.relations.length > 0 ? (
            <Card className="graph-card">
              <GraphView entities={result.entities} relations={result.relations} />
            </Card>
          ) : (
            <p className="search-empty">O grafo não tem entidades sobre “{searched}”.</p>
          )}

          {result.entities.length > 0 && (
            <details className="graph-table">
              <summary>Entidades ({result.entities.length})</summary>
              <table>
                <thead><tr><th>Nome</th><th>Tipo</th><th>Descrição</th></tr></thead>
                <tbody>
                  {result.entities.map((e) => (
                    <tr key={e.name}>
                      <td><i className="dot" style={{ background: colorOf(e.type) }} /> {e.name}</td>
                      <td>{e.type}</td>
                      <td><Description text={e.description} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          )}
          {result.relations.length > 0 && (
            <details className="graph-table">
              <summary>Relações ({result.relations.length})</summary>
              <table>
                <thead><tr><th>De</th><th>Para</th><th>Palavras-chave</th><th>Descrição</th><th>Peso</th></tr></thead>
                <tbody>
                  {result.relations.map((r, i) => (
                    <tr key={i}>
                      <td>{r.source}</td>
                      <td>{r.target}</td>
                      <td>{r.keywords}</td>
                      <td><Description text={r.description} /></td>
                      <td className="num">{r.weight.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          )}
          {result.chunks.length > 0 && (
            <div className="hits">
              {result.chunks.map((h) => (
                <article key={h.chunk_id} className="hit">
                  <div className="hit-head">
                    <Icon name="file-text-line" />
                    <b className="truncate">{docNames.nameOf(h.document_id, h.document_title)}</b>
                    {h.page != null && <span>· p. {h.page}</span>}
                  </div>
                  <p>{cleanText(h.text.length > 1200 ? `${h.text.slice(0, 1200)}…` : h.text)}</p>
                </article>
              ))}
            </div>
          )}
        </>
      )}

      {reindex && (
        <Modal
          title="Remontar o grafo?"
          icon="restart-line"
          onClose={() => setReindex(null)}
          footer={
            <>
              <Button variant="ghost" onClick={() => setReindex(null)}>Cancelar</Button>
              <Button variant="primary" icon="restart-line" loading={reindexing} disabled={!reindex.documents} onClick={confirmReindex}>Remontar</Button>
            </>
          }
        >
          <p>
            O servidor vai extrair de novo o grafo de {plural(reindex.documents, 'documento', 'documentos')}, uma tarefa por documento.
          </p>
          <p className="small muted">O modelo de extração lê cada trecho de novo e gasta créditos do provedor.</p>
        </Modal>
      )}
    </div>
  )
}
