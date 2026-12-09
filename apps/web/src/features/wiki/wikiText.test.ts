import { describe, expect, it } from 'vitest'
import { lintMessage, typeLabel, withoutTitle } from './wikiText'

describe('withoutTitle', () => {
  it('tira o título que repete o da página', () => {
    expect(withoutTitle('# Barba Azul\n\n## Visão geral\nTexto', 'Barba Azul')).toBe('## Visão geral\nTexto')
  })
  it('compara sem acentos, maiúsculas nem hífen', () => {
    expect(withoutTitle('# O conto de Barba-Azul\nTexto', 'o conto de barba azul')).toBe('Texto')
  })
  it('mantém um título diferente e os subtítulos', () => {
    expect(withoutTitle('# Outro assunto\nTexto', 'Barba Azul')).toBe('# Outro assunto\nTexto')
    expect(withoutTitle('## Barba Azul\nTexto', 'Barba Azul')).toBe('## Barba Azul\nTexto')
  })
  it('sem título na página, não muda o corpo', () => {
    expect(withoutTitle('# Barba Azul', null)).toBe('# Barba Azul')
  })
})

describe('typeLabel', () => {
  it('traduz os tipos comuns e mantém os outros', () => {
    expect(typeLabel('Topic')).toBe('Tema')
    expect(typeLabel('concept')).toBe('Conceito')
    expect(typeLabel('Receita')).toBe('Receita')
  })
})

describe('lintMessage', () => {
  it.each([
    ['Broken link: pessoas/ana.md.', 'Link quebrado: pessoas/ana.md não existe.'],
    ['Orphan page: barba-azul.md.', 'Página órfã: nenhuma outra página aponta para barba-azul.md.'],
    ['Missing index.md.', 'Falta o arquivo index.md.'],
    ['a.md: stale after 2026-01-01.', 'a.md: venceu em 2026-01-01; a página precisa de revisão.'],
    ["a.md: invalid 'stale_after'.", 'a.md: a data de vencimento (stale_after) é inválida.'],
  ])('%s', (problem, expected) => {
    expect(lintMessage(problem)).toBe(expected)
  })
  it('mantém uma mensagem que não conhece', () => {
    expect(lintMessage('Something new.')).toBe('Something new.')
  })
})
