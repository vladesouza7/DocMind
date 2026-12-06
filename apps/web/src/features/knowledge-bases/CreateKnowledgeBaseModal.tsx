import { useState } from 'react'
import type { Api } from '../../shared/api/client'
import { friendlyError } from '../../shared/lib/errors'
import { useStored } from '../../shared/hooks/useStored'
import type { KnowledgeBase } from '../../shared/api/types'
import { Alert, Button, Field, Modal, Switch } from '../../shared/ui'

const toSlug = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 63)

/**
 * Configuração parcial que liga o grafo de conhecimento (ADR-0032). O modelo de extração lê cada
 * trecho de cada documento; o retriever "graph" põe o grafo em cada resposta do chat, ao lado dos
 * retrievers padrão. Um modelo com raciocínio gasta tokens de saída antes da resposta.
 */
export function graphKbConfig(provider: string, model: string, maxOutputTokens?: number) {
  const graph: Record<string, unknown> = { enabled: true, provider: provider.trim(), model: model.trim() }
  if (maxOutputTokens) graph.max_output_tokens = maxOutputTokens
  return { graph, retrieval: { retrievers: ['dense', 'lexical', 'graph'] } }
}

export function CreateFolderForm({ api, onCreated, onCancel }: { api: Api; onCreated: (kb: KnowledgeBase) => void; onCancel?: () => void }) {
  const [name, setName] = useState('')
  const [graph, setGraph] = useState(false)
  const [provider, setProvider] = useStored('vrag.graphProvider', 'openrouter')
  const [model, setModel] = useStored('vrag.graphModel', '')
  const [tokens, setTokens] = useStored('vrag.graphTokens', 4096)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const finalSlug = toSlug(name)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    if (!finalSlug) return setError('Use pelo menos uma letra ou número no nome.')
    if (graph && (!provider.trim() || !model.trim())) return setError('Informe o provedor e o modelo de extração do grafo.')
    setSaving(true)
    try {
      onCreated(await api.createKb(finalSlug, name.trim(), graph ? graphKbConfig(provider, model, tokens) : undefined))
    } catch (err) {
      setError(friendlyError(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className="col" onSubmit={submit}>
      <Field label="Nome da pasta" htmlFor="kb-name">
        <input id="kb-name" className="input input-lg" value={name} maxLength={200} required autoFocus onChange={(e) => setName(e.target.value)} placeholder="Dê um nome para a pasta" />
      </Field>

      <div className="graph-option">
        <Switch checked={graph} onChange={setGraph} label={<span><b>Grafo de conhecimento</b> (LightRAG)</span>} />
        <p className="small muted">
          Liga as relações entre pessoas, lugares e assuntos dos documentos. O modelo de extração lê cada trecho e gasta créditos do provedor.
          Não dá para ligar depois: o servidor não muda a configuração de uma pasta que já existe.
        </p>
        {graph && (
          <div className="graph-fields">
            <Field label="Provedor" htmlFor="kb-graph-provider">
              <input id="kb-graph-provider" className="input" value={provider} onChange={(e) => setProvider(e.target.value)} placeholder="openrouter" />
            </Field>
            <Field label="Modelo de extração" htmlFor="kb-graph-model">
              <input id="kb-graph-model" className="input" value={model} onChange={(e) => setModel(e.target.value)} placeholder="provedor/modelo" />
            </Field>
            <Field label="Tokens de saída" htmlFor="kb-graph-tokens">
              <input
                id="kb-graph-tokens"
                className="input"
                type="number"
                min={256}
                max={32768}
                step={1024}
                value={tokens}
                onChange={(e) => setTokens(Number(e.target.value) || 4096)}
              />
            </Field>
            <p className="small muted span-all">
              Use um modelo grande (32B ou mais), com contexto de 32k e sem raciocínio. Para um modelo com raciocínio, aumente os tokens de saída
              (por exemplo, 16384): com um limite baixo a extração pode vir vazia.
            </p>
          </div>
        )}
      </div>

      {error && <Alert>{error}</Alert>}
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        {onCancel && <Button variant="ghost" onClick={onCancel}>Cancelar</Button>}
        <Button variant="primary" type="submit" icon="folder-add-line" loading={saving} size={onCancel ? 'md' : 'lg'} block={!onCancel}>
          Criar pasta
        </Button>
      </div>
    </form>
  )
}

export default function CreateKnowledgeBaseModal({ api, onClose, onCreated }: { api: Api; onClose: () => void; onCreated: (kb: KnowledgeBase) => void }) {
  return (
    <Modal title="Nova pasta" icon="folder-add-line" onClose={onClose}>
      <CreateFolderForm api={api} onCreated={onCreated} onCancel={onClose} />
    </Modal>
  )
}
