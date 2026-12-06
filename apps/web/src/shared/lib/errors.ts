import { ApiError } from '../api/client'

const WIKI_OFF =
  'O servidor não tem a LLM-Wiki ligada. Defina VLADE_WIKI__ENABLED=true no .env do servidor e reinicie a API.'

// Erros conhecidos das rotas de wiki, grafo e envio, nas palavras do usuário.
// Chave: [status HTTP, começo do detalhe em inglês que a API escreve].
const FEATURE_ERRORS: [number, string, string][] = [
  [404, 'This server has no wiki store configured', WIKI_OFF],
  [404, 'This server has no OKF codec configured', WIKI_OFF],
  [422, 'No source chunks were found', 'A pasta não tem trechos sobre este tema. Envie documentos sobre o tema ou escreva o tema com outras palavras.'],
  [
    422,
    'The knowledge graph is not configured on this server',
    'O servidor não tem o grafo de conhecimento. Defina VLADE_GRAPH__DATABASE_URL no .env do servidor, crie a base de dados vlade_graph e reinicie a API.',
  ],
  [
    422,
    'The knowledge graph is not enabled for the base',
    'Esta pasta não usa o grafo de conhecimento. O grafo é ligado ao criar a pasta (opção “Grafo de conhecimento”).',
  ],
]

/** Mensagem de um erro conhecido da wiki, do grafo ou do envio. null: não é conhecido. */
export function featureError(e: unknown): string | null {
  if (!(e instanceof ApiError)) return null
  for (const [status, start, message] of FEATURE_ERRORS) {
    if (e.status === status && e.message.startsWith(start)) return message
  }
  if (e.status === 503 && e.message.includes('empty wiki page')) {
    return 'O modelo devolveu uma página vazia. A página antiga não mudou. Tente de novo ou use outro modelo de geração na pasta.'
  }
  if (e.message.includes('No parser is configured')) {
    return 'O servidor não lê este tipo de arquivo. Sem os extras lite-parsers ou docling, a API lê só Markdown, texto e HTML.'
  }
  return null
}

/** Mensagem de erro em linguagem simples. */
export function friendlyError(e: unknown): string {
  const known = featureError(e)
  if (known) return known
  if (e instanceof ApiError) {
    switch (e.status) {
      case 401: return 'A chave de acesso é inválida ou expirou. Confira se foi copiada por completo.'
      case 403: return 'Sua chave de acesso não tem permissão para esta ação.'
      case 404: return 'Não encontrado. O item pode ter sido excluído.'
      case 409: return 'Já existe um item com esse nome. Escolha outro.'
      case 413: return 'O arquivo é grande demais (limite de 50 MB).'
      case 422: return `Algum dado não foi aceito: ${e.message}`
      case 429: return 'Muitas solicitações seguidas. Aguarde um instante e tente de novo.'
    }
    if (e.status >= 500) return 'O servidor não respondeu como esperado. Tente novamente em instantes.'
    return e.message
  }
  if (e instanceof TypeError) return 'Não foi possível falar com o servidor. Verifique a conexão e tente novamente.'
  return (e as Error)?.message || 'Algo deu errado.'
}
