import { useMemo, useState } from 'react'
import type { GraphEntity, GraphRelation } from '../../shared/api/types'
import { Description } from './Description'
import { layout, short } from './layout'

// Cor de cada tipo de entidade: uma das 8 cores da paleta categórica (tokens --graph-1 a --graph-8,
// com tons próprios nos temas claro e escuro). A cor segue o tipo, nunca a ordem no resultado.
// As cores mais parecidas entre si ficaram com tipos que raramente aparecem juntos. Os tipos
// raros (objeto natural, método, dado) e "outro" ficam em cinza. Nomes em português e em inglês.
const TYPE_SLOT: Record<string, number> = {
  pessoa: 1, person: 1,
  criatura: 2, creature: 2,
  organizacao: 3, organization: 3,
  local: 4, location: 4,
  conceito: 5, concept: 5,
  artefato: 6, artifact: 6,
  conteudo: 7, content: 7,
  evento: 8, event: 8,
}

/** Posição do tipo na paleta (1 a 8), sem acentos nem maiúsculas; 0 = cinza. */
const slotOf = (type: string) => TYPE_SLOT[type.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()] ?? 0

export const colorOf = (type: string) => {
  const slot = slotOf(type)
  return slot ? `var(--graph-${slot})` : 'var(--graph-other)'
}

/** Desenho das entidades (nós) e relações (arestas) devolvidas pela busca no grafo. */
export default function GraphView({ entities, relations }: { entities: GraphEntity[]; relations: GraphRelation[] }) {
  const { nodes, width, height } = useMemo(() => layout(entities, relations), [entities, relations])
  const pos = useMemo(() => new Map(nodes.map((v) => [v.id, v])), [nodes])
  const [active, setActive] = useState<string | null>(null)
  const [hover, setHover] = useState<string | null>(null)
  const focus = hover ?? active
  const linked = useMemo(() => {
    const set = new Set<string>()
    if (focus) {
      set.add(focus)
      relations.forEach((r) => {
        if (r.source === focus) set.add(r.target)
        if (r.target === focus) set.add(r.source)
      })
    }
    return set
  }, [focus, relations])
  const maxW = Math.max(1, ...relations.map((r) => r.weight || 1))
  const types = [...new Set(nodes.map((v) => v.type).filter(Boolean))]
  // Legenda na ordem da paleta; os tipos em cinza dividem um único item.
  const colored = types.filter(slotOf).sort((a, b) => slotOf(a) - slotOf(b))
  const gray = types.filter((t) => !slotOf(t))
  const sel = active ? pos.get(active) : null
  const selRelations = active ? relations.filter((r) => r.source === active || r.target === active) : []

  if (!nodes.length) return null
  return (
    <div className="graph-view">
      {/* Em tela estreita o desenho mantém uma largura mínima e rola para o lado. */}
      <div className="graph-canvas">
        <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Grafo com ${nodes.length} entidades e ${relations.length} relações`} onClick={() => setActive(null)}>
          <g className="graph-edges">
            {relations.map((r, i) => {
              const a = pos.get(r.source)!
              const b = pos.get(r.target)!
              const on = focus ? linked.has(r.source) && linked.has(r.target) && (r.source === focus || r.target === focus) : true
              return (
                <line
                  key={i}
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  strokeWidth={1 + 2.5 * ((r.weight || 1) / maxW)}
                  className={on ? '' : 'dim'}
                >
                  <title>{`${r.source} → ${r.target}${r.keywords ? `: ${r.keywords}` : ''}`}</title>
                </line>
              )
            })}
          </g>
          <g className="graph-nodes">
            {nodes.map((v) => {
              const r = v.r
              const dim = focus && !linked.has(v.id)
              return (
                <g
                  key={v.id}
                  transform={`translate(${v.x},${v.y})`}
                  className={['graph-node', dim && 'dim', active === v.id && 'active'].filter(Boolean).join(' ')}
                  tabIndex={0}
                  role="button"
                  aria-label={`${v.id}${v.type ? `, ${v.type}` : ''}`}
                  onMouseEnter={() => setHover(v.id)}
                  onMouseLeave={() => setHover(null)}
                  onFocus={() => setHover(v.id)}
                  onBlur={() => setHover(null)}
                  onClick={(e) => {
                    e.stopPropagation()
                    setActive(active === v.id ? null : v.id)
                  }}
                  onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), setActive(active === v.id ? null : v.id))}
                >
                  <circle r={r} style={{ fill: colorOf(v.type) }} />
                  <text y={r + 13}>{short(v.id)}</text>
                  <title>{v.id}</title>
                </g>
              )
            })}
          </g>
        </svg>
      </div>
      {types.length > 0 && (
        <div className="graph-legend" aria-label="Tipos de entidade">
          {colored.map((t) => (
            <span key={t}><i style={{ background: colorOf(t) }} />{t}</span>
          ))}
          {gray.length > 0 && <span><i style={{ background: colorOf('') }} />{gray.join(', ')}</span>}
        </div>
      )}
      {sel && (
        <aside className="graph-detail">
          <div className="row" style={{ gap: '0.5rem' }}>
            <i className="dot" style={{ background: colorOf(sel.type) }} />
            <b className="grow">{sel.id}</b>
            <button type="button" className="icon-btn sm" aria-label="Fechar detalhes" onClick={() => setActive(null)}><i className="ri-close-line" /></button>
          </div>
          {sel.type && <div className="small muted">{sel.type}</div>}
          <Description text={sel.description} className="graph-desc-text" />
          {selRelations.length > 0 && (
            <ul>
              {selRelations.map((r, i) => (
                <li key={i}>
                  <b>{r.source === sel.id ? `→ ${r.target}` : `← ${r.source}`}</b>
                  {r.keywords && <span className="muted"> · {r.keywords}</span>}
                  <Description text={r.description} className="small" />
                </li>
              ))}
            </ul>
          )}
        </aside>
      )}
    </div>
  )
}
