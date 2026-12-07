import { useId, useSyncExternalStore } from 'react'

// Mascotes em pixel art (14 × 12). '#' é o corpo, pintado com o degradê; as outras letras têm cor fixa.
interface Preset {
  label: string
  /** Deslocamento horizontal para centralizar o desenho. */
  dx: number
  from: string
  to: string
  colors: Record<string, string>
  map: string[]
}

export const PRESETS = {
  folha: {
    label: 'Folha',
    dx: 0,
    from: '#818cf8',
    to: '#a855f7',
    colors: { f: '#c7d2fe', e: '#1e1b4b', w: '#ffffff', m: '#1e1b4b' },
    map: [
      '...#######f...',
      '...########f..',
      '...#########f.',
      '...##########.',
      '...##########.',
      '...##we##we##.',
      '...##ee##ee##.',
      '..############',
      '...####mm####.',
      '...##########.',
      '...##########.',
      '...#.#....#.#.',
    ],
  },
  robo: {
    label: 'Robô',
    dx: 1,
    from: '#22d3ee',
    to: '#3b82f6',
    colors: { a: '#f43f5e', e: '#0f172a', w: '#ffffff', m: '#0f172a' },
    map: [
      '......aa......',
      '.......#......',
      '..##########..',
      '..##########..',
      '..##we##we##..',
      '..##ee##ee##..',
      '..##########..',
      '..###mmmm###..',
      '..##########..',
      '....######....',
      '..##########..',
      '..##.####.##..',
    ],
  },
  coruja: {
    label: 'Coruja',
    dx: 1,
    from: '#b45309',
    to: '#78350f',
    colors: { o: '#ffffff', e: '#1c1917', b: '#f59e0b', f: '#fde68a' },
    map: [
      '..#........#..',
      '..##......##..',
      '..##########..',
      '.##ooo##ooo##.',
      '.##oeo##oeo##.',
      '.##ooo##ooo##.',
      '.#####bb#####.',
      '.##ffffffff##.',
      '.##ffffffff##.',
      '..##ffffff##..',
      '...########...',
      '....b....b....',
    ],
  },
  gato: {
    label: 'Gato',
    dx: 1,
    from: '#fb923c',
    to: '#ea580c',
    colors: { e: '#1c1917', w: '#ffffff', p: '#f472b6', m: '#1c1917' },
    map: [
      '..#........#..',
      '..##......##..',
      '..###....###..',
      '..##########..',
      '.############.',
      '.###we##we###.',
      '.###ee##ee###.',
      '.#####pp#####.',
      '.####m##m####.',
      '..##########..',
      '...########...',
      '..##......##..',
    ],
  },
  balao: {
    label: 'Balão',
    dx: 1,
    from: '#34d399',
    to: '#059669',
    colors: { e: '#022c22', w: '#ffffff', m: '#022c22' },
    map: [
      '..##########..',
      '.############.',
      '.############.',
      '.###we##we###.',
      '.###ee##ee###.',
      '.############.',
      '.####mmmm####.',
      '.############.',
      '..##########..',
      '...###........',
      '..##..........',
      '..#...........',
    ],
  },
} satisfies Record<string, Preset>

export type PresetId = keyof typeof PRESETS
export const PRESET_IDS = Object.keys(PRESETS) as PresetId[]

// Um path por cor: os pixels vizinhos se unem sem emenda.
function paths(p: Preset) {
  return ['#', ...Object.keys(p.colors)].map((c) => ({
    c,
    fill: c === '#' ? null : p.colors[c],
    d: p.map.flatMap((row, y) => [...row].map((ch, x) => (ch === c ? `M${x} ${y}h1v1h-1z` : ''))).join(''),
  }))
}

const W = 16
const H = 14

/* ---------- Escolha salva (vale para todos os mascotes da tela e para o ícone da aba) ---------- */

const KEY = 'vrag.mascot'
const IMAGE_KEY = 'vrag.mascotImage'
export const MASCOT_KEYS = [KEY, IMAGE_KEY]

export type MascotChoice = { kind: 'preset'; id: PresetId } | { kind: 'image'; src: string }

function readChoice(): MascotChoice {
  try {
    const id = JSON.parse(localStorage.getItem(KEY) ?? 'null') as string | null
    if (id === 'image') {
      const src = localStorage.getItem(IMAGE_KEY)
      if (src?.startsWith('data:image/')) return { kind: 'image', src }
    }
    if (id && id in PRESETS) return { kind: 'preset', id: id as PresetId }
  } catch {
    /* valor inválido: usa o padrão */
  }
  return { kind: 'preset', id: 'folha' }
}

let current = readChoice()
const listeners = new Set<() => void>()

function subscribe(fn: () => void) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export function useMascotChoice() {
  return useSyncExternalStore(subscribe, () => current)
}

export function setMascotChoice(choice: MascotChoice) {
  if (choice.kind === 'image') {
    localStorage.setItem(IMAGE_KEY, choice.src)
    localStorage.setItem(KEY, JSON.stringify('image'))
  } else {
    localStorage.removeItem(IMAGE_KEY)
    localStorage.setItem(KEY, JSON.stringify(choice.id))
  }
  current = choice
  applyFavicon()
  listeners.forEach((fn) => fn())
}

/** Reduz a imagem enviada a um PNG quadrado de 128 px, para caber no localStorage. */
export function imageToIcon(file: File, size = 128): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(url)
      const canvas = document.createElement('canvas')
      canvas.width = size
      canvas.height = size
      const ctx = canvas.getContext('2d')
      if (!ctx || !img.width || !img.height) return reject(new Error('Não foi possível ler a imagem.'))
      // Recorta o centro, como object-fit: cover.
      const side = Math.min(img.width, img.height)
      ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, size, size)
      resolve(canvas.toDataURL('image/png'))
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('Esse arquivo não é uma imagem válida.'))
    }
    img.src = url
  })
}

function presetSvg(p: Preset) {
  const body = paths(p)
    .map(({ fill, d }) => (d ? `<path d="${d}" fill="${fill ?? 'url(#g)'}"/>` : ''))
    .join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${W}" shape-rendering="crispEdges"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${p.from}"/><stop offset="1" stop-color="${p.to}"/></linearGradient></defs><g transform="translate(${p.dx} 2)">${body}</g></svg>`
}

/** Troca o ícone da aba do navegador pelo mascote escolhido. */
export function applyFavicon() {
  const link = document.querySelector<HTMLLinkElement>('link[rel="icon"]')
  if (!link) return
  if (current.kind === 'image') {
    link.type = 'image/png'
    link.href = current.src
  } else {
    link.type = 'image/svg+xml'
    link.href = `data:image/svg+xml,${encodeURIComponent(presetSvg(PRESETS[current.id]))}`
  }
}

/* ---------- Componente ---------- */

export function PresetMascot({ id, size = 44, className = '' }: { id: PresetId; size?: number; className?: string }) {
  // id único por instância: o degradê não pode depender de outro mascote (que pode estar oculto).
  const gid = `mascot-${useId().replace(/:/g, '')}`
  const p: Preset = PRESETS[id]
  return (
    <svg className={className} width={size} height={size} viewBox={`0 0 ${W} ${H}`} shapeRendering="crispEdges" aria-hidden="true">
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={p.from} />
          <stop offset="1" stopColor={p.to} />
        </linearGradient>
      </defs>
      <g transform={`translate(${p.dx} 2)`}>
        {paths(p).map(({ c, fill, d }) => d && <path key={c} d={d} fill={fill ?? `url(#${gid})`} />)}
      </g>
    </svg>
  )
}

/** O mascote escolhido em Configurações → Aparência. */
export default function Mascot({ size = 44, className = '' }: { size?: number; className?: string }) {
  const choice = useMascotChoice()
  if (choice.kind === 'image') {
    return <img className={`mascot-img ${className}`} src={choice.src} width={size} height={size} alt="" aria-hidden="true" />
  }
  return <PresetMascot id={choice.id} size={size} className={className} />
}
