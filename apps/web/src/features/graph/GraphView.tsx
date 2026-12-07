import { useMemo, useState } from 'react'
import type { GraphEntity, GraphRelation } from '../../shared/api/types'
import { Description } from './Description'

const W = 860
const H = 520
// Cores por tipo de entidade (as mesmas nos temas claro e escuro).
const PALETTE = ['#6366f1', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#14b8a6', '#ec4899']

interface Node {
  id: string
  type: string
  description: string
  degree: number
  x: number
  y: number
}

function hash(s: string) {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0
  return Math.abs(h)
}

export const colorOf = (type: string) => PALETTE[hash(type.toLowerCase() || '?') % PALETTE.length]

/** Disposição por forças (Fruchterman–Reingold), determinística: o mesmo resultado desenha o mesmo grafo. */
function layout(entities: GraphEntity[], relations: GraphRelation[]): Node[] {
  const byId = new Map<string, Node>()
  const add = (id: string, type = '', description = '') => {
    if (!byId.has(id)) byId.set(id, { id, type, description, degree: 0, x: 0, y: 0 })
    return byId.get(id)!
  }
  entities.forEach((e) => add(e.name, e.type, e.description))
  relations.forEach((r) => {
    add(r.source).degree++
    add(r.target).degree++
  })
  const nodes = [...byId.values()]
  const n = nodes.length
  if (!n) return nodes
  nodes.forEach((v, i) => {
    const a = (2 * Math.PI * i) / n
    v.x = Math.cos(a) * W * 0.3 + (hash(v.id) % 17)
    v.y = Math.sin(a) * H * 0.3 + (hash(v.id) % 13)
  })
  const k = Math.sqrt((W * H) / n) * 0.55
  let t = W / 8
  for (let iter = 0; iter < 300; iter++) {
    const dx = new Float64Array(n)
    const dy = new Float64Array(n)
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        let x = nodes[i].x - nodes[j].x
        let y = nodes[i].y - nodes[j].y
        let d = Math.hypot(x, y)
        if (d < 0.01) {
          x = 0.01 * (i - j)
          y = 0.01
          d = 0.02
        }
        const f = (k * k) / d
        dx[i] += (x / d) * f
        dy[i] += (y / d) * f
        dx[j] -= (x / d) * f
        dy[j] -= (y / d) * f
      }
    }
    const index = new Map(nodes.map((v, i) => [v.id, i]))
    for (const r of relations) {
      const i = index.get(r.source)!
      const j = index.get(r.target)!
      if (i === j) continue
      const x = nodes[i].x - nodes[j].x
      const y = nodes[i].y - nodes[j].y
      const d = Math.max(Math.hypot(x, y), 0.01)
      const f = (d * d) / k
      dx[i] -= (x / d) * f
      dy[i] -= (y / d) * f
      dx[j] += (x / d) * f
      dy[j] += (y / d) * f
    }
    for (let i = 0; i < n; i++) {
      // Gravidade leve: mantém componentes soltos perto do centro.
      dx[i] -= nodes[i].x * 0.02 * k * 0.05
      dy[i] -= nodes[i].y * 0.02 * k * 0.05
      const d = Math.max(Math.hypot(dx[i], dy[i]), 0.01)
      nodes[i].x += (dx[i] / d) * Math.min(d, t)
      nodes[i].y += (dy[i] / d) * Math.min(d, t)
    }
    t *= 0.985
  }
  // Ajusta ao quadro, com margem para os rótulos.
  const xs = nodes.map((v) => v.x)
  const ys = nodes.map((v) => v.y)
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  const pad = 60
  const sx = (W - 2 * pad) / Math.max(maxX - minX, 1)
  const sy = (H - 2 * pad) / Math.max(maxY - minY, 1)
  const s = Math.min(sx, sy)
  const ox = (W - (maxX - minX) * s) / 2
  const oy = (H - (maxY - minY) * s) / 2
  nodes.forEach((v) => {
    v.x = ox + (v.x - minX) * s
    v.y = oy + (v.y - minY) * s
  })
  return nodes
}

const short = (s: string, n = 22) => (s.length > n ? `${s.slice(0, n - 1)}…` : s)

/** Desenho das entidades (nós) e relações (arestas) devolvidas pela busca no grafo. */
export default function GraphView({ entities, relations }: { entities: GraphEntity[]; relations: GraphRelation[] }) {
  const nodes = useMemo(() => layout(entities, relations), [entities, relations])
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
  const sel = active ? pos.get(active) : null
  const selRelations = active ? relations.filter((r) => r.source === active || r.target === active) : []

  if (!nodes.length) return null
  return (
    <div className="graph-view">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Grafo com ${nodes.length} entidades e ${relations.length} relações`} onClick={() => setActive(null)}>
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
            const r = 7 + Math.min(v.degree, 8)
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
                <circle r={r} fill={colorOf(v.type)} />
                <text y={r + 13}>{short(v.id)}</text>
                <title>{v.id}</title>
              </g>
            )
          })}
        </g>
      </svg>
      {types.length > 0 && (
        <div className="graph-legend" aria-label="Tipos de entidade">
          {types.map((t) => (
            <span key={t}><i style={{ background: colorOf(t) }} />{t}</span>
          ))}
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
