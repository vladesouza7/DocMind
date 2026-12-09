import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import RichText from './RichText'

const html = (text: string, onCite?: (n: number) => void) => renderToStaticMarkup(<RichText text={text} onCite={onCite} />)
const buttons = (out: string) => [...out.matchAll(/<button[^>]*class="cite"[^>]*>([^<]+)<\/button>/g)].map((m) => m[1])

describe('RichText', () => {
  it('transforma as citações do chat em botões', () => {
    const out = html('O prazo é de 7 dias [1][2].', () => {})
    expect(buttons(out)).toEqual(['1', '2'])
    expect(out).not.toContain('[1]')
  })

  it('mantém colchetes que não são citação', () => {
    const out = html('Veja [anexo] e [abc][1].')
    expect(out).toContain('[anexo]')
    expect(out).toContain('[abc]')
    expect(buttons(out)).toEqual(['1'])
  })

  it('transforma as notas da wiki em citações e as junta em "Fontes"', () => {
    const out = html('Conto de 1697. [^2][^1]\n\n[^1]: Barba Azul — personagens\n[^2]: *Barba Azul* — resumo')
    expect(out).not.toMatch(/\[\^\d\]/)
    const notes = out.slice(out.indexOf('<section'))
    expect(buttons(out.slice(0, out.indexOf('<section')))).toEqual(['2', '1'])
    expect(notes).toContain('aria-label="Fontes"')
    expect(notes).toContain('data-note="1"')
    expect(notes).toContain('Barba Azul — personagens')
    expect(notes).toContain('<em>Barba Azul</em> — resumo')
  })

  it('mostra itálico e negrito, sem pegar um asterisco solto', () => {
    const out = html('Do livro *Contos da Mamãe Gansa*, **Perrault**. Conta: 2 * 3 * 4.')
    expect(out).toContain('<em>Contos da Mamãe Gansa</em>')
    expect(out).toContain('<strong>Perrault</strong>')
    expect(out).toContain('2 * 3 * 4')
  })

  it('dá hierarquia aos títulos', () => {
    const out = html('# Seção\n## Outra seção\n### Subseção')
    expect(out).toContain('<h3>Seção</h3>')
    expect(out).toContain('<h3>Outra seção</h3>')
    expect(out).toContain('<h4>Subseção</h4>')
  })

  it('mantém as listas', () => {
    const out = html('- um\n- dois\n\n1. primeiro\n2. segundo')
    expect(out).toContain('<ul><li>um</li><li>dois</li></ul>')
    expect(out).toContain('<ol><li>primeiro</li><li>segundo</li></ol>')
  })
})
