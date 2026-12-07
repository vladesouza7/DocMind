// O LightRAG junta com "<SEP>" as descrições que a mesma entidade ou relação recebe em trechos diferentes.
const SEP = '<SEP>'

/** As descrições separadas, sem espaços nas pontas, sem vazias e sem repetidas. */
export function descriptionParts(text: string): string[] {
  return [...new Set(text.split(SEP).map((s) => s.trim()).filter(Boolean))]
}

/** Descrição de uma entidade ou relação do grafo: cada parte numa linha. */
export function Description({ text, className = '' }: { text: string; className?: string }) {
  const parts = descriptionParts(text)
  if (parts.length === 0) return null
  if (parts.length === 1) return <div className={className}>{parts[0]}</div>
  return (
    <ul className={`graph-desc ${className}`}>
      {parts.map((p) => <li key={p}>{p}</li>)}
    </ul>
  )
}
