import type { GraphEntity, GraphRelation } from '../../shared/api/types'

// Disposição dos nós do grafo, sem React: o mesmo resultado da busca desenha sempre o mesmo grafo.
//
// 1. Grupos com 3 ou mais nós ficam na área principal, dispostos por forças (Fruchterman–Reingold)
//    com gravidade, e depois são esticados para ocupar a área.
// 2. Nós sem relações e pares soltos vão para uma faixa embaixo. Antes, a repulsão os jogava para
//    as bordas e o ajuste ao quadro encolhia o grupo principal num bolo ilegível.
// 3. Por fim, as caixas que se cruzam (círculo + rótulo) são afastadas, para os rótulos não se cobrirem.

/** Largura do desenho, em unidades do viewBox. A altura depende da faixa de baixo. */
export const W = 860
const MAIN_H = 520 // altura da área principal
const PAD = 14 // margem das bordas
export const LABEL_H = 15 // altura do rótulo, abaixo do círculo
const CHAR_W = 6.4 // largura média de um caractere do rótulo (11 px, seminegrito)
const GAP = 6 // folga mínima entre duas caixas
const STRIP_MAX = 2 // tamanho máximo de um grupo que vai para a faixa de baixo
const ROW_H = 54 // altura de uma linha da faixa

export interface LayoutNode {
  id: string
  type: string
  description: string
  degree: number
  r: number
  /** Meia largura da caixa do nó: o maior entre o círculo e o rótulo. */
  hw: number
  x: number
  y: number
}

export interface Layout {
  nodes: LayoutNode[]
  width: number
  height: number
}

export function hash(s: string) {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0
  return Math.abs(h)
}

export const short = (s: string, n = 22) => (s.length > n ? `${s.slice(0, n - 1)}…` : s)

/** Grupos de nós ligados entre si, do maior para o menor. */
function components(nodes: LayoutNode[], edges: [number, number][]): number[][] {
  const adj = nodes.map(() => [] as number[])
  edges.forEach(([i, j]) => {
    adj[i].push(j)
    adj[j].push(i)
  })
  const seen = new Set<number>()
  const out: number[][] = []
  nodes.forEach((_, s) => {
    if (seen.has(s)) return
    const comp: number[] = []
    const stack = [s]
    seen.add(s)
    while (stack.length) {
      const u = stack.pop()!
      comp.push(u)
      adj[u].forEach((w) => !seen.has(w) && (seen.add(w), stack.push(w)))
    }
    out.push(comp)
  })
  return out.sort((a, b) => b.length - a.length || nodes[a[0]].id.localeCompare(nodes[b[0]].id))
}

/** Forças na área principal; as posições saem centradas em 0, em unidades arbitrárias.
 *  Os laços usam Math.sqrt(x * x + y * y), e não Math.hypot: no V8 o desenho fica 3 vezes mais rápido. */
function forces(nodes: LayoutNode[], edges: [number, number][], w: number, h: number) {
  const n = nodes.length
  nodes.forEach((v, i) => {
    const a = (2 * Math.PI * i) / n
    v.x = Math.cos(a) * w * 0.3 + (hash(v.id) % 17)
    v.y = Math.sin(a) * h * 0.3 + (hash(v.id) % 13)
  })
  const k = Math.sqrt((w * h) / n) * 0.6
  const gravity = 0.06 // puxa para o centro na proporção da distância: segura os grupos menores
  let t = w / 6
  for (let iter = 0; iter < 400; iter++) {
    const dx = new Float64Array(n)
    const dy = new Float64Array(n)
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        let x = nodes[i].x - nodes[j].x
        let y = nodes[i].y - nodes[j].y
        let d = Math.sqrt(x * x + y * y)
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
    for (const [i, j] of edges) {
      const x = nodes[i].x - nodes[j].x
      const y = nodes[i].y - nodes[j].y
      const d = Math.max(Math.sqrt(x * x + y * y), 0.01)
      const f = (d * d) / k
      dx[i] -= (x / d) * f
      dy[i] -= (y / d) * f
      dx[j] += (x / d) * f
      dy[j] += (y / d) * f
    }
    for (let i = 0; i < n; i++) {
      dx[i] -= nodes[i].x * gravity * k * 0.1
      dy[i] -= nodes[i].y * gravity * k * 0.1
      const d = Math.max(Math.sqrt(dx[i] * dx[i] + dy[i] * dy[i]), 0.01)
      nodes[i].x += (dx[i] / d) * Math.min(d, t)
      nodes[i].y += (dy[i] / d) * Math.min(d, t)
    }
    t = Math.max(t * 0.985, 0.5)
  }
}

/** Estica as posições para preencher o retângulo, cada eixo por si, deixando espaço para os rótulos. */
function fit(nodes: LayoutNode[], x0: number, y0: number, x1: number, y1: number) {
  if (nodes.length === 1) {
    nodes[0].x = (x0 + x1) / 2
    nodes[0].y = (y0 + y1) / 2
    return
  }
  const xs = nodes.map((v) => v.x)
  const ys = nodes.map((v) => v.y)
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  const sx = (x1 - x0) / Math.max(maxX - minX, 1)
  const sy = (y1 - y0) / Math.max(maxY - minY, 1)
  // Sem distorcer demais: um eixo estica no máximo 1,8 vez o outro.
  const ax = Math.min(sx, sy * 1.8)
  const ay = Math.min(sy, sx * 1.8)
  const ox = (x0 + x1 - (maxX - minX) * ax) / 2
  const oy = (y0 + y1 - (maxY - minY) * ay) / 2
  nodes.forEach((v) => {
    v.x = ox + (v.x - minX) * ax
    v.y = oy + (v.y - minY) * ay
  })
}

/** Afasta as caixas que se cruzam, sem sair do retângulo. */
function separate(nodes: LayoutNode[], x0: number, y0: number, x1: number, y1: number) {
  const clamp = (v: LayoutNode) => {
    v.x = Math.min(Math.max(v.x, x0 + v.hw), x1 - v.hw)
    v.y = Math.min(Math.max(v.y, y0 + v.r), y1 - v.r - LABEL_H)
  }
  nodes.forEach(clamp)
  for (let iter = 0; iter < 200; iter++) {
    let moved = false
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i]
        const b = nodes[j]
        const ox = a.hw + b.hw + GAP - Math.abs(a.x - b.x)
        if (ox <= 0) continue
        // Caixa vertical: do topo do círculo até a base do rótulo.
        const [top, low] = a.y <= b.y ? [a, b] : [b, a]
        const oy = top.r + LABEL_H + low.r + GAP - (low.y - top.y)
        if (oy <= 0) continue
        moved = true
        // Empurra pelo eixo que precisa de menos deslocamento; o empate é desfeito pela ordem.
        if (ox < oy) {
          const s = a.x < b.x || (a.x === b.x && i < j) ? -1 : 1
          a.x += (s * ox) / 2
          b.x -= (s * ox) / 2
        } else {
          top.y -= oy / 2
          low.y += oy / 2
        }
        clamp(a)
        clamp(b)
      }
    }
    if (!moved) break
  }
}

/** Faixa de baixo: grupos pequenos em linha, um ao lado do outro, quebrando como texto. */
function strip(groups: LayoutNode[][], top: number): number {
  const rows: LayoutNode[][][] = [[]]
  const width = (g: LayoutNode[]) => g.reduce((s, v) => s + 2 * v.hw, 0) + (g.length - 1) * 28
  let used = 0
  for (const g of groups) {
    const gw = width(g)
    if (used > 0 && used + 24 + gw > W - 2 * PAD) {
      rows.push([])
      used = 0
    }
    used += (used > 0 ? 24 : 0) + gw
    rows[rows.length - 1].push(g)
  }
  rows.forEach((row, r) => {
    const total = row.reduce((s, g) => s + width(g), 0) + (row.length - 1) * 24
    let x = (W - total) / 2
    const y = top + r * ROW_H + 22
    row.forEach((g) => {
      g.forEach((v, i) => {
        x += v.hw
        v.x = x
        v.y = y
        x += v.hw + (i < g.length - 1 ? 28 : 24)
      })
    })
  })
  return rows.length * ROW_H + 8
}

export function layout(entities: GraphEntity[], relations: GraphRelation[]): Layout {
  const byId = new Map<string, LayoutNode>()
  const add = (id: string, type = '', description = '') => {
    if (!byId.has(id)) byId.set(id, { id, type, description, degree: 0, r: 0, hw: 0, x: 0, y: 0 })
    return byId.get(id)!
  }
  entities.forEach((e) => add(e.name, e.type, e.description))
  relations.forEach((r) => {
    add(r.source).degree++
    add(r.target).degree++
  })
  const nodes = [...byId.values()]
  nodes.forEach((v) => {
    v.r = 7 + Math.min(v.degree, 8)
    v.hw = Math.max(v.r, (short(v.id).length * CHAR_W) / 2)
  })
  if (!nodes.length) return { nodes, width: W, height: MAIN_H }

  const index = new Map(nodes.map((v, i) => [v.id, i]))
  const edges = relations
    .map((r) => [index.get(r.source)!, index.get(r.target)!] as [number, number])
    .filter(([i, j]) => i !== j)
  const groups = components(nodes, edges)
  const main = groups.filter((g) => g.length > STRIP_MAX).flat()
  const small = groups.filter((g) => g.length <= STRIP_MAX).map((g) => g.map((i) => nodes[i]))

  let height = 0
  if (main.length) {
    const mainNodes = main.map((i) => nodes[i])
    const local = new Map(main.map((i, k) => [i, k]))
    const mainEdges = edges.filter(([i, j]) => local.has(i) && local.has(j)).map(([i, j]) => [local.get(i)!, local.get(j)!] as [number, number])
    // Menos nós, área menor: um grupo de 3 não precisa de 520 de altura. Com muitos nós, a área
    // cresce para baixo até as caixas (círculo + rótulo) ocuparem no máximo um terço dela.
    const need = mainNodes.reduce((s, v) => s + (2 * v.hw + GAP) * (2 * v.r + LABEL_H + GAP), 0)
    const mainH = Math.round(Math.max(Math.min(MAIN_H, 200 + 14 * mainNodes.length), need / (W / 3)))
    forces(mainNodes, mainEdges, W, mainH)
    const margin = Math.max(...mainNodes.map((v) => v.hw))
    fit(mainNodes, PAD + Math.min(margin, 80), PAD + 16, W - PAD - Math.min(margin, 80), mainH - PAD - LABEL_H - 8)
    separate(mainNodes, PAD, PAD, W - PAD, mainH - PAD)
    height = mainH
  }
  if (small.length) height += strip(small, height)
  return { nodes, width: W, height: Math.max(height, 120) }
}
