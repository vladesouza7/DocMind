import { useEffect, useState } from 'react'
import type { Api } from '../../shared/api/client'

// Se o servidor responde às rotas da wiki, por pasta. Fica na memória até recarregar a página:
// o botão "Salvar na wiki" do chat aparece só quando a wiki está ligada.
const available = new Map<string, boolean>()

export function markWikiAvailable(slug: string, ok: boolean) {
  available.set(slug, ok)
}

export function useWikiAvailable(api: Api, slug: string): boolean {
  const [ok, setOk] = useState(() => available.get(slug) ?? false)
  useEffect(() => {
    if (available.has(slug)) {
      setOk(available.get(slug)!)
      return
    }
    let alive = true
    api.wikiPages(slug).then(
      () => markWikiAvailable(slug, true),
      () => markWikiAvailable(slug, false),
    ).finally(() => alive && setOk(available.get(slug) ?? false))
    return () => {
      alive = false
    }
  }, [api, slug])
  return ok
}

/** Chave da página aberta na tela Wiki: o chat grava aqui a página que acabou de gerar. */
export const wikiSelectedKey = (slug: string) => `vrag.wikiPage.${slug}`

export function selectWikiPage(slug: string, path: string) {
  localStorage.setItem(wikiSelectedKey(slug), JSON.stringify(path))
}
