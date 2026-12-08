// Espelha packages/python/vlade_rag/api/schemas.py do Vlade-RAG.
export interface KnowledgeBase {
  id: string
  slug: string
  name: string
  language: string
  document_count: number
  config: Record<string, unknown>
}

export interface Step {
  name: string
  status: string
  attempt: number
  error: Record<string, unknown> | null
  started_at: string | null
  finished_at: string | null
}

export type JobStatus = 'pending' | 'running' | 'succeeded' | 'failed' | 'cancelled'

export interface Job {
  id: string
  kind: string
  status: JobStatus
  knowledge_base_id: string | null
  input: Record<string, unknown>
  result: Record<string, unknown> | null
  error: Record<string, unknown> | null
  attempt: number
  steps: Step[]
  created_at: string | null
  started_at: string | null
  finished_at: string | null
}

export interface IngestOut {
  job: Job
  document_id: string
  skipped: boolean
}

export interface DocumentOut {
  id: string
  title: string
  mime_type: string
  source_type: string
  source_uri: string | null
  external_id: string | null
  metadata: Record<string, unknown>
  version: number | null
  status: string | null
  created_at: string | null
  updated_at: string | null
  text: string | null
  truncated: boolean
}

export interface DeletionOut {
  executed: boolean
  document_id: string
  will_delete: Record<string, number>
}

export interface SearchHit {
  rank: number
  score: number
  chunk_id: string
  document_id: string
  document_title: string
  text: string
  page: number | null
  section: string | null
  metadata: Record<string, unknown>
}

export interface SearchOut {
  results: SearchHit[]
  trace_id: string | null
}

export interface Citation {
  index: number
  document_id: string
  chunk_id: string
  document_title: string
  page: number | null
  start_offset: number
  end_offset: number
}

export interface AnswerOut {
  answer: string
  grounded: boolean
  citations: Citation[]
  model: string
  prompt_name: string
  prompt_version: string
  usage: { input_tokens: number; output_tokens: number }
  trace_id: string | null
}

/** Papel de uma chave. admin inclui writer, que inclui reader. */
export type Role = 'reader' | 'writer' | 'admin'

/** Quem é a chave (GET /v1/me). */
export interface Me {
  tenant_id: string
  principal_id: string
  roles: Role[]
}

export interface Usage {
  documents: number
  bytes: number
  requests_today: number
  quotas: { documents: number | null; bytes: number | null; requests_per_day: number | null }
}

/** Documento como aparece na lista: dados do servidor somados ao andamento do envio. */
export interface LocalDoc {
  id: string
  title: string
  filename: string
  size: number
  jobId: string
  jobStatus: JobStatus
  error?: string
  /** Erro original da API (código e mensagem em inglês). */
  errorDetail?: string
  skipped: boolean
  uploadedAt: string
  /** Job graph_index criado depois da ingestão, quando a pasta usa o grafo. */
  graphJobId?: string
}

/** Filtro de metadados dos trechos: {"k": v}, {"k": {"in": [...]}}; chaves no topo combinam com E. */
export type Filters = Record<string, unknown>

// ---------------------------------------------------------- grafo de conhecimento (ADR-0032)

export type GraphMode = 'local' | 'global' | 'hybrid' | 'mix' | 'naive'

export interface GraphEntity {
  name: string
  type: string
  description: string
}

export interface GraphRelation {
  source: string
  target: string
  keywords: string
  description: string
  weight: number
}

export interface GraphSearchOut {
  entities: GraphEntity[]
  relations: GraphRelation[]
  chunks: SearchHit[]
  trace_id: string | null
}

export interface GraphReindexOut {
  executed: boolean
  documents: number
  jobs: number
  /** Tarefas criadas pela remontagem. Servidores antigos não mandam este campo. */
  job_ids?: string[]
}

// ------------------------------------------------------------------ LLM-Wiki (ADR-0033)

export interface WikiPage {
  path: string
  type: string
  title: string | null
  description: string | null
  /** Página inteira: frontmatter OKF e corpo em Markdown. */
  content: string
}

export interface WikiLintOut {
  pages: number
  links: number
  problems: string[]
}
