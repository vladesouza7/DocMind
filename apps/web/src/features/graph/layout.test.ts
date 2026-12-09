import { describe, expect, it } from 'vitest'
import type { GraphEntity, GraphRelation } from '../../shared/api/types'
import { LABEL_H, type Layout, type LayoutNode, layout, short, W } from './layout'

const entity = (name: string, type = 'pessoa'): GraphEntity => ({ name, type, description: '' })
const rel = (source: string, target: string): GraphRelation => ({ source, target, keywords: '', description: '', weight: 1 })

/** Grafo com cara de resultado real: uma árvore com atalhos, alguns pares soltos e nós sem relação. */
function sample(n: number) {
  const entities = Array.from({ length: n }, (_, i) => entity(`Entidade número ${i}`))
  const relations: GraphRelation[] = []
  let seed = 7
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff), seed / 0x7fffffff)
  const linked = Math.floor(n * 0.8)
  for (let i = 1; i < linked; i++) {
    relations.push(rel(entities[i].name, entities[Math.floor(rnd() * i)].name))
    if (rnd() < 0.4) relations.push(rel(entities[i].name, entities[Math.floor(rnd() * linked)].name))
  }
  for (let i = linked; i + 1 < n; i += 3) relations.push(rel(entities[i].name, entities[i + 1].name))
  return { entities, relations }
}

const run = (n: number) => {
  const { entities, relations } = sample(n)
  return layout(entities, relations)
}

/** Sobreposição das caixas (círculo + rótulo) de dois nós; 0 se não se cruzam. */
function overlap(a: LayoutNode, b: LayoutNode) {
  const ox = a.hw + b.hw - Math.abs(a.x - b.x)
  const [top, low] = a.y <= b.y ? [a, b] : [b, a]
  const oy = top.r + LABEL_H + low.r - (low.y - top.y)
  return Math.max(0, Math.min(ox, oy))
}

function expectInside({ nodes, width, height }: Layout) {
  for (const v of nodes) {
    expect(v.x - v.hw, v.id).toBeGreaterThanOrEqual(0)
    expect(v.x + v.hw, v.id).toBeLessThanOrEqual(width)
    expect(v.y - v.r, v.id).toBeGreaterThanOrEqual(0)
    expect(v.y + v.r + LABEL_H, v.id).toBeLessThanOrEqual(height)
  }
}

describe('layout', () => {
  it('sem entidades, devolve um quadro vazio', () => {
    const out = layout([], [])
    expect(out.nodes).toEqual([])
    expect(out.width).toBe(W)
  })

  it('desenha o mesmo grafo para o mesmo resultado', () => {
    const { entities, relations } = sample(40)
    expect(layout(entities, relations)).toEqual(layout(entities, relations))
  })

  it('cria os nós citados só nas relações e mede o raio pelo grau', () => {
    const hub = 'Barba-Azul'
    const others = Array.from({ length: 10 }, (_, i) => `Esposa ${i}`)
    const { nodes } = layout([entity(hub)], others.map((o) => rel(hub, o)))
    const byId = new Map(nodes.map((v) => [v.id, v]))
    expect(nodes).toHaveLength(11)
    expect(byId.get('Esposa 3')).toMatchObject({ type: '', degree: 1, r: 8 })
    expect(byId.get(hub)).toMatchObject({ type: 'pessoa', degree: 10, r: 15 }) // o raio para de crescer no grau 8
  })

  it('ignora a relação de um nó com ele mesmo ao montar os grupos', () => {
    const out = layout([entity('A'), entity('B')], [rel('A', 'A')])
    expect(out.nodes.every((v) => Number.isFinite(v.x) && Number.isFinite(v.y))).toBe(true)
    expectInside(out)
  })

  it('mede a caixa pelo rótulo encurtado', () => {
    const name = 'Um nome de entidade bem mais comprido que o rótulo'
    const [v] = layout([entity(name)], []).nodes
    expect(short(name)).toHaveLength(22)
    expect(v.hw).toBeCloseTo((22 * 6.4) / 2)
  })

  it.each([5, 12, 40, 100])('mantém os %i nós dentro do quadro', (n) => {
    expectInside(run(n))
  })

  it.each([12, 40, 100])('não deixa as caixas de %i nós se cobrirem', (n) => {
    const { nodes } = run(n)
    for (let i = 0; i < nodes.length; i++)
      for (let j = i + 1; j < nodes.length; j++) expect(overlap(nodes[i], nodes[j]), `${nodes[i].id} × ${nodes[j].id}`).toBeLessThan(0.5)
  })

  it('põe os nós sem relação e os pares soltos na faixa de baixo', () => {
    const main = ['A', 'B', 'C', 'D']
    const entities = [...main, 'Solto', 'Par 1', 'Par 2'].map((n) => entity(n))
    const relations = [rel('A', 'B'), rel('B', 'C'), rel('C', 'D'), rel('D', 'A'), rel('Par 1', 'Par 2')]
    const out = layout(entities, relations)
    const y = new Map(out.nodes.map((v) => [v.id, v.y]))
    const lowestMain = Math.max(...main.map((n) => y.get(n)!))
    for (const n of ['Solto', 'Par 1', 'Par 2']) expect(y.get(n)!, n).toBeGreaterThan(lowestMain)
    expect(y.get('Par 1')).toBe(y.get('Par 2')) // o par fica na mesma linha
    expectInside(out)
  })

  it('aumenta a altura quando há muitos nós', () => {
    expect(run(100).height).toBeGreaterThan(run(12).height)
  })
})
