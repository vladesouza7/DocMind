import type { Filters } from '../api/types'

// OKF v0.2 (ADR-0033): a API grava o frontmatter de um Markdown nos metadados dos trechos com o
// prefixo okf_. O filtro usa só os campos de um valor (type, status): "tags" é uma lista, e o
// filtro da API compara um valor só.

/** Chave de metadados gravada em cada envio; o filtro de arquivos do chat usa ela.
 *  É a mesma do chat de teste da Vlade-RAG, então os dois clientes enxergam os mesmos arquivos. */
export const FILE_KEY = 'chat_file_id'

/** Exemplo mostrado ao lado do envio, para escrever um documento OKF. */
export const OKF_EXAMPLE = `---
type: concept
title: Política de devolução
description: Prazo e condições para devolver um produto.
tags: [pos-venda, devolucao]
status: stable
---

# Política de devolução

O cliente pode devolver o produto em até sete dias corridos.
`

/** Separa uma página OKF em [frontmatter YAML, corpo Markdown]. Sem frontmatter: ['', content]. */
export function splitFrontmatter(content: string): [string, string] {
  const text = content.replace(/\r\n/g, '\n')
  if (!text.startsWith('---\n')) return ['', text]
  const end = text.indexOf('\n---', 4)
  if (end === -1) return ['', text]
  const after = text.indexOf('\n', end + 4)
  const body = after === -1 ? '' : text.slice(after + 1)
  return [text.slice(4, end), body.replace(/^\n+/, '')]
}

export interface OkfFilter {
  type: string
  status: string
}

/** Igualdade nos campos OKF preenchidos. Campos vazios não filtram nada. */
export function okfFilter({ type, status }: OkfFilter): Filters | null {
  const out: Filters = {}
  if (type.trim()) out.okf_type = type.trim()
  if (status.trim()) out.okf_status = status.trim()
  return Object.keys(out).length ? out : null
}

/** Filtro dos arquivos marcados. null quando todos estão marcados: a pergunta usa a pasta inteira,
 *  inclusive os documentos enviados por outros meios (sem a chave FILE_KEY). */
export function fileFilter(selected: string[], selectable: string[]): Filters | null {
  const chosen = new Set(selected)
  if (selectable.every((id) => chosen.has(id))) return null
  return { [FILE_KEY]: { in: [...chosen].sort() } }
}

/** Junta filtros com E: a API lê várias chaves no topo como E. */
export function mergeFilters(...filters: (Filters | null | undefined)[]): Filters | null {
  const out: Filters = Object.assign({}, ...filters.filter(Boolean))
  return Object.keys(out).length ? out : null
}

/** Novo identificador de arquivo para FILE_KEY. */
export function newFileId(): string {
  return crypto.randomUUID?.().replace(/-/g, '') ?? Date.now().toString(16) + Math.random().toString(16).slice(2)
}
