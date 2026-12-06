import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Api } from '../../shared/api/client'
import type { DocumentOut, Filters } from '../../shared/api/types'
import { FILE_KEY, fileFilter, mergeFilters, okfFilter, type OkfFilter } from '../../shared/lib/okf'
import { plural } from '../../shared/lib/format'
import { useStored } from '../../shared/hooks/useStored'
import { Icon, useDismiss } from '../../shared/ui'

export interface Scope {
  filters: Filters | null
  /** Texto curto do que a pergunta vai usar. */
  label: string
  /** false quando o usuário desmarcou todos os arquivos. */
  ok: boolean
}

/**
 * Escolhe as fontes da resposta: os arquivos marcados (pela chave FILE_KEY gravada no envio) e o
 * filtro OKF (type e status do cabeçalho do documento). As duas condições valem juntas.
 */
export function useScope(api: Api, slug: string) {
  const [docs, setDocs] = useState<DocumentOut[]>([])
  // Guarda os desmarcados: um arquivo novo já entra marcado.
  const [excluded, setExcluded] = useStored<string[]>(`vrag.chatExcluded.${slug}`, [])
  const [okf, setOkf] = useStored<OkfFilter>(`vrag.okf.${slug}`, { type: '', status: '' })

  const reload = useCallback(async () => {
    try {
      const all: DocumentOut[] = []
      for (let offset = 0; offset < 1000; offset += 200) {
        const page = await api.listDocuments(slug, 200, offset)
        all.push(...page)
        if (page.length < 200) break
      }
      setDocs(all)
    } catch {
      setDocs([])
    }
  }, [api, slug])
  useEffect(() => {
    reload()
  }, [reload])

  const files = useMemo(() => docs.filter((d) => typeof d.metadata[FILE_KEY] === 'string'), [docs])
  const others = docs.length - files.length
  const ids = files.map((d) => d.metadata[FILE_KEY] as string)
  const selected = ids.filter((id) => !excluded.includes(id))
  const okfF = okfFilter(okf)
  const filters = mergeFilters(fileFilter(selected, ids), okfF)

  const parts: string[] = []
  if (selected.length < ids.length) parts.push(`${selected.length} de ${plural(ids.length, 'arquivo', 'arquivos')}`)
  if (okfF) parts.push('filtro OKF')
  const scope: Scope = {
    filters,
    label: parts.length ? parts.join(' · ') : 'Todos os arquivos',
    ok: !ids.length || selected.length > 0,
  }
  return { scope, files, others, excluded, setExcluded, okf, setOkf, reload }
}

type ScopeState = ReturnType<typeof useScope>

export default function ScopeMenu({ state }: { state: ScopeState }) {
  const [open, setOpen] = useState(false)
  const close = useCallback(() => setOpen(false), [])
  const ref = useDismiss(open, close)
  const { scope, files, others, excluded, setExcluded, okf, setOkf, reload } = state
  const toggle = (id: string) => setExcluded((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]))
  const active = !!scope.filters

  return (
    <div className="chip-menu" ref={ref}>
      <button
        type="button"
        className={['chip', open && 'open', active && 'active', !scope.ok && 'warn'].filter(Boolean).join(' ')}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          if (!open) reload()
          setOpen((v) => !v)
        }}
        title="Fontes da resposta"
      >
        <Icon name="filter-3-line" />
        <span>{scope.ok ? scope.label : 'Nenhum arquivo'}</span>
        <Icon name="arrow-down-s-line" className="chev" />
      </button>
      {open && (
        <div className="menu chip-list up scope-menu" role="dialog" aria-label="Fontes da resposta">
          <div className="menu-title">Arquivos usados nas respostas</div>
          {files.length === 0 ? (
            <p className="small muted scope-note">Todos os arquivos da pasta são usados. Arquivos enviados por esta tela podem ser escolhidos aqui.</p>
          ) : (
            <>
              <div className="scope-actions">
                <button type="button" className="link-btn" onClick={() => setExcluded([])}>Marcar todos</button>
                <button type="button" className="link-btn" onClick={() => setExcluded(files.map((d) => d.metadata[FILE_KEY] as string))}>Desmarcar todos</button>
              </div>
              <div className="scope-files">
                {files.map((d) => {
                  const id = d.metadata[FILE_KEY] as string
                  return (
                    <label key={d.id} className="scope-file">
                      <input type="checkbox" checked={!excluded.includes(id)} onChange={() => toggle(id)} />
                      <span className="truncate grow" title={d.title}>{d.title}</span>
                      {d.status !== 'published' && <small className="muted">{d.status ?? 'sem versão'}</small>}
                    </label>
                  )
                })}
              </div>
              {others > 0 && (
                <p className="small muted scope-note">
                  {plural(others, 'arquivo enviado', 'arquivos enviados')} por outros meios entra{others === 1 ? '' : 'm'} só quando todos acima estão marcados.
                </p>
              )}
              {!scope.ok && <p className="small danger-text scope-note">Marque pelo menos um arquivo.</p>}
            </>
          )}
          <div className="menu-sep" />
          <div className="menu-title">Filtro OKF</div>
          <p className="small muted scope-note">Com um valor, a resposta usa só documentos OKF com esse campo. Um documento sem cabeçalho OKF fica fora.</p>
          <div className="scope-okf">
            <label>
              <span>type</span>
              <input className="input" placeholder="concept" value={okf.type} onChange={(e) => setOkf({ ...okf, type: e.target.value })} />
            </label>
            <label>
              <span>status</span>
              <input className="input" placeholder="stable" value={okf.status} onChange={(e) => setOkf({ ...okf, status: e.target.value })} />
            </label>
          </div>
        </div>
      )}
    </div>
  )
}
