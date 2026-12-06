import { useState } from 'react'
import type { Api } from '../../shared/api/client'
import { friendlyError } from '../../shared/lib/errors'
import type { WikiPage } from '../../shared/api/types'
import { Alert, Button, Field, Modal } from '../../shared/ui'

/** Pede ao modelo da pasta uma página da wiki sobre um tema, com citações dos documentos. */
export default function GenerateWikiModal({
  api, slug, initialSubject = '', showPath = true, onClose, onDone,
}: {
  api: Api
  slug: string
  initialSubject?: string
  showPath?: boolean
  onClose: () => void
  onDone: (page: WikiPage) => void
}) {
  const [subject, setSubject] = useState(initialSubject)
  const [path, setPath] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!subject.trim()) return
    setError(null)
    setSaving(true)
    try {
      onDone(await api.wikiSynthesize(slug, subject.trim(), path.trim() || undefined))
    } catch (err) {
      setError(friendlyError(err))
      setSaving(false)
    }
  }

  return (
    <Modal
      title="Gerar página da wiki"
      icon="quill-pen-line"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancelar</Button>
          <Button variant="primary" icon="sparkling-2-line" loading={saving} disabled={!subject.trim()} type="submit" form="wiki-generate">
            {saving ? 'Gerando…' : 'Gerar página'}
          </Button>
        </>
      }
    >
      <form id="wiki-generate" className="col" onSubmit={submit}>
        <p className="small muted">
          O modelo da pasta lê os trechos sobre o tema e escreve uma página com citações. Uma página com o mesmo nome de arquivo é substituída.
          Cada página faz uma chamada ao modelo e gasta créditos do provedor.
        </p>
        <Field label="Tema da página" htmlFor="wiki-subject">
          <textarea id="wiki-subject" className="textarea" rows={2} value={subject} autoFocus onChange={(e) => setSubject(e.target.value)} />
        </Field>
        {showPath && (
          <Field label="Nome do arquivo (opcional)" htmlFor="wiki-path">
            <input id="wiki-path" className="input" value={path} maxLength={256} placeholder="tema.md (sem valor, o nome vem do tema)" onChange={(e) => setPath(e.target.value)} />
          </Field>
        )}
        {error && <Alert>{error}</Alert>}
      </form>
    </Modal>
  )
}
