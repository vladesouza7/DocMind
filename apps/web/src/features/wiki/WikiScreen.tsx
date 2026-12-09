import { useCallback, useEffect, useState } from 'react'
import type { Api } from '../../shared/api/client'
import { friendlyError } from '../../shared/lib/errors'
import { downloadText } from '../../shared/lib/download'
import { splitFrontmatter } from '../../shared/lib/okf'
import { plural } from '../../shared/lib/format'
import { useStored } from '../../shared/hooks/useStored'
import type { KnowledgeBase, WikiLintOut, WikiPage } from '../../shared/api/types'
import { Alert, Badge, Button, Card, Disclosure, EmptyState, Icon } from '../../shared/ui'
import { useToast } from '../../shared/ui/Toast'
import RichText from '../chat/RichText'
import GenerateWikiModal from './GenerateWikiModal'
import { markWikiAvailable, wikiSelectedKey } from './wikiState'
import { useAccess } from '../auth/access'
import { lintMessage, typeLabel, withoutTitle } from './wikiText'

const fileName = (path: string) => path.split('/').pop() || path

/** LLM-Wiki (ADR-0033): páginas OKF que o modelo da pasta escreve a partir dos documentos, com citações. */
export default function WikiScreen({ api, kb }: { api: Api; kb: KnowledgeBase }) {
  const toast = useToast()
  const canWrite = useAccess().can('writer')
  const [pages, setPages] = useState<WikiPage[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useStored<string | null>(wikiSelectedKey(kb.slug), null)
  const [generating, setGenerating] = useState(false)
  const [lint, setLint] = useState<WikiLintOut | null>(null)
  const [linting, setLinting] = useState(false)
  const [filter, setFilter] = useState('')

  const load = useCallback(async () => {
    try {
      const list = await api.wikiPages(kb.slug)
      list.sort((a, b) => a.path.localeCompare(b.path))
      setPages(list)
      setError(null)
      markWikiAvailable(kb.slug, true)
    } catch (e) {
      setError(friendlyError(e))
      markWikiAvailable(kb.slug, false)
    }
  }, [api, kb.slug])

  useEffect(() => {
    load()
  }, [load])

  async function runLint() {
    setLinting(true)
    try {
      setLint(await api.wikiLint(kb.slug))
    } catch (e) {
      toast('error', friendlyError(e))
    } finally {
      setLinting(false)
    }
  }

  if (error) {
    return (
      <Card>
        <EmptyState icon="book-shelf-line" title="Não foi possível abrir a wiki" actions={<Button icon="refresh-line" onClick={load}>Tentar de novo</Button>}>
          {error}
        </EmptyState>
      </Card>
    )
  }
  if (!pages) return <div className="muted" role="status">Carregando…</div>

  const current = pages.find((p) => p.path === selected) ?? pages[0] ?? null
  const shown = pages.filter((p) => !filter || `${p.title ?? ''} ${p.path}`.toLowerCase().includes(filter.toLowerCase()))
  const [frontmatter, body] = current ? splitFrontmatter(current.content) : ['', '']

  return (
    <div className="wiki-page">
      <header className="docs-head">
        <div>
          <h1>Wiki</h1>
          <p className="docs-count">
            Páginas que o modelo escreve a partir dos documentos, com citações. Os documentos não mudam.
            {pages.length > 0 && ` ${plural(pages.length, 'página', 'páginas')}.`}
          </p>
        </div>
        <div className="docs-actions">
          <Button icon="stethoscope-line" loading={linting} disabled={!pages.length} onClick={runLint}>Verificar a wiki</Button>
          {canWrite && <Button variant="primary" icon="quill-pen-line" onClick={() => setGenerating(true)}>Gerar página</Button>}
        </div>
      </header>

      {lint && (
        <Alert
          tone={lint.problems.length ? 'warning' : 'success'}
          title={`${plural(lint.pages, 'página', 'páginas')}, ${plural(lint.links, 'link', 'links')}.`}
          action={<button type="button" className="icon-btn sm" aria-label="Fechar" onClick={() => setLint(null)}><Icon name="close-line" /></button>}
        >
          {lint.problems.length ? (
            <ul className="lint-list">{lint.problems.map((p) => <li key={p}>{lintMessage(p)}</li>)}</ul>
          ) : (
            'Nenhum problema: links, páginas órfãs, páginas vencidas e arquivos index.md e log.md estão em ordem.'
          )}
        </Alert>
      )}

      {pages.length === 0 ? (
        <Card>
          <EmptyState
            icon="book-shelf-line"
            title="A wiki desta pasta está vazia"
            actions={canWrite && <Button variant="primary" icon="quill-pen-line" onClick={() => setGenerating(true)}>Gerar a primeira página</Button>}
          >
            {canWrite
              ? 'Escolha um tema e o modelo escreve uma página a partir dos documentos. No chat, cada resposta também tem o botão “Salvar na wiki”.'
              : 'Esta chave só lê a wiki. Para gerar páginas, conecte com uma chave que tenha o papel writer ou admin.'}
          </EmptyState>
        </Card>
      ) : (
        <div className="wiki-layout">
          <nav className="wiki-nav" aria-label="Páginas da wiki">
            {pages.length > 6 && (
              <div className="search-pill">
                <Icon name="search-line" />
                <input placeholder="Procurar página" aria-label="Procurar página" value={filter} onChange={(e) => setFilter(e.target.value)} />
              </div>
            )}
            <ul>
              {shown.map((p) => (
                <li key={p.path}>
                  <button type="button" aria-current={p.path === current?.path ? 'page' : undefined} onClick={() => setSelected(p.path)} title={p.path}>
                    <Icon name={p.path.endsWith('index.md') ? 'list-unordered' : p.path.endsWith('log.md') ? 'history-line' : 'article-line'} />
                    <span className="grow" style={{ minWidth: 0 }}>
                      <b className="truncate">{p.title || fileName(p.path)}</b>
                      <small className="truncate">{p.path}</small>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </nav>

          {current && (
            <Card className="wiki-view">
              <header className="wiki-view-head">
                <div className="grow" style={{ minWidth: 0 }}>
                  <h2>{current.title || fileName(current.path)}</h2>
                  {current.description && <p className="muted">{current.description}</p>}
                  <div className="row wrap" style={{ gap: '0.375rem', marginTop: '0.5rem' }}>
                    <Badge tone="brand" icon="price-tag-3-line">{typeLabel(current.type)}</Badge>
                    <Badge icon="file-text-line">{current.path}</Badge>
                  </div>
                </div>
                <Button size="sm" icon="download-2-line" onClick={() => downloadText(fileName(current.path), current.content)}>Baixar .md</Button>
              </header>
              <div className="wiki-body">
                {/* RichText monta elementos React: links e imagens do texto aparecem como texto, nada é carregado.
                    As notas [^1] viram citações; o clique leva à lista de fontes no fim. */}
                <RichText text={withoutTitle(body, current.title) || '(página sem conteúdo)'} />
              </div>
              <div className="card-pad" style={{ borderTop: '1px solid var(--border)' }}>
                <Disclosure title="Cabeçalho OKF: fontes, geração e status" icon="code-s-slash-line">
                  <pre className="code-block">{frontmatter || '(sem cabeçalho)'}</pre>
                </Disclosure>
              </div>
            </Card>
          )}
        </div>
      )}

      {generating && (
        <GenerateWikiModal
          api={api}
          slug={kb.slug}
          onClose={() => setGenerating(false)}
          onDone={async (page) => {
            setGenerating(false)
            setSelected(page.path)
            toast('success', `Página ${page.path} gerada.`)
            await load()
          }}
        />
      )}
    </div>
  )
}
