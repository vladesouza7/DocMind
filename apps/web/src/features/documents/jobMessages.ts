import type { Job } from '../../shared/api/types'

// A API escreve os erros dos jobs em inglês, para desenvolvedores: {step, code, message}.
// Aqui viram uma explicação em português: o que falhou, em que etapa e o que fazer.

export const FINAL_JOB = new Set(['succeeded', 'failed', 'cancelled'])

/** Etapas da ingestão (vlade_rag.core.application.ingestion), nas palavras do usuário. */
export const STEP_LABELS: Record<string, string> = {
  dispatch: 'início do processamento',
  extract: 'leitura do arquivo',
  normalize: 'preparação do texto',
  chunk: 'divisão do texto em trechos',
  embed: 'geração dos vetores (embeddings)',
  index_vectors: 'indexação dos vetores',
  validate_indexes: 'verificação dos índices',
  publish: 'publicação do documento',
  graph_index: 'extração do grafo de conhecimento',
}

// vlade_rag.integrations.external.http: "<provider> is unreachable: ..." ou "<provider> returned HTTP <status>: ...".
const PROVIDER = /^([\w.-]+) (?:is unreachable|returned HTTP (\d{3}))/

export interface JobFailure {
  /** Explicação para o usuário. */
  message: string
  /** Erro original da API, para quem precisar investigar. */
  technical?: string
}

/** Explica um job que não deu certo. null se o job terminou bem ou ainda está rodando. */
export function jobFailure(job: Job): JobFailure | null {
  if (job.status === 'cancelled') return { message: 'O processamento foi cancelado. Envie o arquivo de novo.' }
  if (job.status !== 'failed') return null
  const error = (job.error ?? job.steps.find((s) => s.error)?.error ?? {}) as Record<string, unknown>
  const code = String(error.code ?? 'internal')
  const detail = String(error.message ?? error.detail ?? '')
  const step = STEP_LABELS[String(error.step ?? '')]
  const where = step ? ` na etapa de ${step}` : ''
  return {
    message: `O processamento parou${where}. ${explain(code, detail)}`,
    technical: detail ? `${code}: ${detail}` : undefined,
  }
}

function explain(code: string, detail: string): string {
  const m = PROVIDER.exec(detail)
  const provider = m?.[1]
  const http = m?.[2] ? Number(m[2]) : null
  if (code === 'unavailable') {
    if (provider === 'ollama' && http == null) {
      return 'A pasta usa o Ollama, que roda os modelos no próprio servidor, e ele não respondeu. Inicie o Ollama ou crie uma pasta com um provedor remoto, como o OpenRouter.'
    }
    if (http === 401 || http === 403) return `O provedor ${provider} recusou a chave de API (HTTP ${http}). Verifique a chave no .env do servidor.`
    if (http === 402) return `A conta do provedor ${provider} está sem saldo (HTTP 402). Adicione créditos e envie o arquivo de novo.`
    if (http === 429) return `O provedor ${provider} limitou as requisições (HTTP 429). Espere alguns minutos e envie o arquivo de novo.`
    if (http != null) return `O provedor ${provider} está com problemas (HTTP ${http}). Espere alguns minutos e envie o arquivo de novo.`
    if (provider) return `O provedor ${provider} não respondeu. Verifique a conexão do servidor com a internet e envie o arquivo de novo.`
    return 'Um serviço externo não respondeu. Espere alguns minutos e envie o arquivo de novo.'
  }
  if (code === 'invalid_argument') {
    if (detail.toLowerCase().includes('no text')) {
      return 'O arquivo não tem texto que o sistema consiga ler. Um PDF digitalizado tem só imagens e precisa de OCR (extra docling na API).'
    }
    if (provider) return `O provedor ${provider} recusou o pedido (HTTP ${http}). Verifique o nome do modelo na configuração da pasta.`
    return 'O arquivo ou a configuração da pasta tem um problema. Veja o detalhe técnico.'
  }
  if (code === 'rate_limited') return 'O limite de requisições acabou. Espere um minuto e envie o arquivo de novo.'
  if (code === 'quota_exceeded') return 'A cota do servidor acabou. Fale com o administrador.'
  if (code === 'forbidden' || code === 'unauthenticated') return 'Sua chave de acesso não tem permissão para esta ação.'
  if (code === 'conflict') return 'A pasta mudou durante o processamento. Envie o arquivo de novo.'
  return 'Ocorreu um erro inesperado no servidor. Veja os logs da API.'
}

/** Id do job graph_index que o servidor cria depois de uma ingestão, quando a pasta usa o grafo. */
export function graphJobOf(job: Job): string | undefined {
  const id = job.result?.graph_job_id
  return typeof id === 'string' && id ? id : undefined
}
