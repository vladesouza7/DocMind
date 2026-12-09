// Textos da tela Wiki que vêm da API em inglês ou repetidos.

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[\s\-–—]+/g, ' ').trim().toLowerCase()

/** Tira o título "# Título" do começo do corpo quando ele repete o título da página, que já aparece no topo do cartão. */
export function withoutTitle(body: string, title: string | null): string {
  if (!title) return body
  const m = /^\s*#\s+(.+?)\s*#*\s*(?:\n|$)/.exec(body)
  return m && fold(m[1]) === fold(title) ? body.slice(m[0].length).replace(/^\n+/, '') : body
}

// O "type" do OKF é texto livre; a geração grava "Topic". Os tipos comuns ganham nome em português.
const TYPES: Record<string, string> = {
  topic: 'Tema',
  concept: 'Conceito',
  entity: 'Entidade',
  person: 'Pessoa',
  organization: 'Organização',
  place: 'Lugar',
  location: 'Lugar',
  event: 'Evento',
  guide: 'Guia',
  procedure: 'Procedimento',
  policy: 'Política',
  faq: 'Perguntas frequentes',
  glossary: 'Glossário',
  summary: 'Resumo',
  note: 'Nota',
}

/** Nome do tipo OKF em português; um tipo desconhecido fica como veio. */
export const typeLabel = (type: string) => TYPES[type.trim().toLowerCase()] ?? type

// Mensagens do lint da wiki (Vlade-RAG, LintWiki). Uma mensagem nova fica em inglês até entrar aqui.
const LINT: [RegExp, (m: RegExpExecArray) => string][] = [
  [/^Broken link: (.+)\.$/, (m) => `Link quebrado: ${m[1]} não existe.`],
  [/^Orphan page: (.+)\.$/, (m) => `Página órfã: nenhuma outra página aponta para ${m[1]}.`],
  [/^Missing (.+)\.$/, (m) => `Falta o arquivo ${m[1]}.`],
  [/^(.+): stale after (.+)\.$/, (m) => `${m[1]}: venceu em ${m[2]}; a página precisa de revisão.`],
  [/^(.+): invalid 'stale_after'\.$/, (m) => `${m[1]}: a data de vencimento (stale_after) é inválida.`],
]

/** Mensagem do lint em português. */
export function lintMessage(problem: string): string {
  for (const [re, say] of LINT) {
    const m = re.exec(problem)
    if (m) return say(m)
  }
  return problem
}
