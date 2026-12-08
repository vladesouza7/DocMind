import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import type { Api } from '../../shared/api/client'
import type { Role } from '../../shared/api/types'

const RANK: Record<Role, number> = { reader: 1, writer: 2, admin: 3 }

export interface Access {
  /** Papéis da chave; null enquanto carrega ou quando o servidor não tem GET /v1/me. */
  roles: Role[] | null
  /** Se a chave pode fazer o que pede o papel. Sem os papéis, tudo aparece e o servidor recusa o que não pode. */
  can: (role: Role) => boolean
}

export function accessOf(roles: Role[] | null): Access {
  return { roles, can: (role) => roles === null || roles.some((r) => (RANK[r] ?? 0) >= RANK[role]) }
}

const AccessContext = createContext<Access>(accessOf(null))
export const AccessProvider = AccessContext.Provider

/** O que a chave conectada pode fazer, para esconder botões que o servidor recusaria. */
export const useAccess = () => useContext(AccessContext)

/** Busca os papéis da chave uma vez por conexão. */
export function useMe(api: Api, enabled: boolean): Access {
  const [roles, setRoles] = useState<Role[] | null>(null)
  useEffect(() => {
    setRoles(null)
    if (!enabled) return
    let live = true
    api.me().then(
      (me) => live && setRoles(me.roles),
      () => live && setRoles(null),
    )
    return () => {
      live = false
    }
  }, [api, enabled])
  return useMemo(() => accessOf(roles), [roles])
}

/** Nome do papel mais alto, para a tela de configurações. */
export function roleLabel(roles: Role[]): string {
  const top = [...roles].sort((a, b) => RANK[b] - RANK[a])[0]
  if (top === 'admin') return 'administração: lê, envia, exclui, cria pastas e remonta o grafo'
  if (top === 'writer') return 'escrita: lê, envia arquivos e gera páginas da wiki'
  return 'leitura: pergunta, busca e lê, sem enviar nem excluir'
}
