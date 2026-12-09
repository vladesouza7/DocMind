import { useRef, type ReactNode } from 'react'

/**
 * Renderiza Markdown simples: títulos, listas, **negrito**, *itálico* e citações. Monta elementos
 * React — nunca injeta HTML. Uma citação vira um botão: [1] (respostas do chat) ou [^1] (notas das
 * páginas da wiki). As linhas de nota "[^1]: título" saem do texto e formam a lista "Fontes" no fim.
 * Sem onCite, o clique numa citação rola até a nota dela.
 */
export default function RichText({ text, onCite }: { text: string; onCite?: (n: number) => void }) {
  const root = useRef<HTMLDivElement>(null)
  const blocks: ReactNode[] = []
  const notes: { id: string; text: string }[] = []
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  let list: { ordered: boolean; items: string[] } | null = null
  let para: string[] = []

  const cite = (id: string) => {
    if (onCite && /^\d+$/.test(id)) return onCite(Number(id))
    const note = root.current?.querySelector<HTMLElement>(`[data-note="${CSS.escape(id)}"]`)
    if (!note) return
    note.scrollIntoView({ behavior: 'smooth', block: 'center' })
    note.classList.remove('flash')
    void note.offsetWidth // reinicia a animação
    note.classList.add('flash')
  }

  const flushPara = () => {
    if (para.length) blocks.push(<p key={blocks.length}>{inline(para.join('\n'), cite)}</p>)
    para = []
  }
  const flushList = () => {
    if (!list) return
    const items = list.items.map((it, i) => <li key={i}>{inline(it, cite)}</li>)
    blocks.push(list.ordered ? <ol key={blocks.length}>{items}</ol> : <ul key={blocks.length}>{items}</ul>)
    list = null
  }

  for (const raw of lines) {
    const line = raw.trimEnd()
    const note = /^\[\^([\w-]+)\]:\s*(.*)$/.exec(line)
    const bullet = /^\s*[-*•]\s+(.*)$/.exec(line)
    const number = /^\s*\d+[.)]\s+(.*)$/.exec(line)
    const heading = /^(#{1,6})\s+(.*)$/.exec(line)
    if (note) {
      flushPara()
      flushList()
      notes.push({ id: note[1], text: note[2] })
    } else if (bullet || number) {
      flushPara()
      const ordered = !!number
      if (list && list.ordered !== ordered) flushList()
      if (!list) list = { ordered, items: [] }
      list.items.push((bullet ?? number)![1])
    } else if (heading) {
      flushPara()
      flushList()
      // # e ## são seções; ### em diante, subseções. O título da página fica fora do texto.
      const H = heading[1].length <= 2 ? 'h3' : 'h4'
      blocks.push(<H key={blocks.length}>{inline(heading[2], cite)}</H>)
    } else if (!line.trim()) {
      flushPara()
      flushList()
    } else if (list && /^\s{2,}/.test(raw)) {
      // continuação do item anterior
      list.items[list.items.length - 1] += ' ' + line.trim()
    } else {
      flushList()
      para.push(line)
    }
  }
  flushPara()
  flushList()
  if (notes.length) {
    blocks.push(
      <section key={blocks.length} className="notes" aria-label="Fontes">
        <h4>Fontes</h4>
        <ul>
          {notes.map((n) => (
            <li key={n.id} data-note={n.id}>
              <span className="cite" aria-hidden="true">{n.id}</span>
              <span>{inline(n.text, cite)}</span>
            </li>
          ))}
        </ul>
      </section>,
    )
  }
  return <div className="md" ref={root}>{blocks}</div>
}

// **negrito** | *itálico* | uma ou mais citações seguidas: [1][2] ou [^1][^2]
const INLINE = /\*\*([^*]+)\*\*|\*(?=\S)([^*\n]+?)(?<=\S)\*|((?:\[(?:\^[\w-]+|\d+)\])+)/g

function inline(text: string, cite: (id: string) => void): ReactNode[] {
  const out: ReactNode[] = []
  let last = 0
  for (const m of text.matchAll(INLINE)) {
    const [whole, bold, italic, cites] = m
    if (m.index > last) out.push(text.slice(last, m.index))
    if (bold) out.push(<strong key={out.length}>{bold}</strong>)
    else if (italic) out.push(<em key={out.length}>{italic}</em>)
    else
      out.push(
        <span key={out.length} className="cites">
          {[...cites.matchAll(/\[\^?([\w-]+)\]/g)].map(([, id], i) => (
            <button key={i} type="button" className="cite" onClick={() => cite(id)} aria-label={`Ver fonte ${id}`} title={`Ver fonte ${id}`}>
              {id}
            </button>
          ))}
        </span>,
      )
    last = m.index + whole.length
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}
