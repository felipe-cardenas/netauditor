import { createPortal } from 'react-dom'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useT } from '../../i18n/LanguageProvider'
import type { Layer } from '../../api/hooks'

type LayerName = NonNullable<Layer>
const LAYERS: LayerName[] = ['perimeter', 'wan', 'core', 'distribution', 'access']

interface Props {
  x: number
  y: number
  current: LayerName
  disabled?: boolean
  onPick: (layer: Layer) => void
  onClose: () => void
}

/** Menú contextual de un equipo: elegir capa o volver a la automática. */
export function LayerMenu({ x, y, current, disabled = false, onPick, onClose }: Props) {
  const t = useT().topology
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState({ left: x, top: y })

  // Se mide el menú y se ajusta para que quede dentro de la ventana.
  useLayoutEffect(() => {
    const r = ref.current?.getBoundingClientRect()
    if (!r) return
    setPos({
      left: Math.max(0, Math.min(x, window.innerWidth - r.width)),
      top: Math.max(0, Math.min(y, window.innerHeight - r.height)),
    })
  }, [x, y])

  useEffect(() => {
    ref.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus()
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [onClose])

  const move = (e: React.KeyboardEvent, delta: number) => {
    e.preventDefault()
    const items = Array.from(ref.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])
    const i = items.indexOf(document.activeElement as HTMLElement)
    items[(i + delta + items.length) % items.length]?.focus()
  }

  const itemCls =
    'block w-full px-3 py-1 text-left text-sm hover:bg-white/10 focus:bg-white/10 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent'
  return createPortal(
    <div
      ref={ref}
      role="menu"
      aria-label={t.layerMenu.title}
      className="fixed z-50 min-w-44 glass-strong rounded-lg py-1 text-text shadow-lg"
      style={pos}
      onKeyDown={(e) => {
        if (e.key === 'ArrowDown') move(e, 1)
        else if (e.key === 'ArrowUp') move(e, -1)
      }}
    >
      <div className="px-3 py-1 text-xs font-bold text-text-muted">{t.layerMenu.title}</div>
      {LAYERS.map((l) => (
        <button
          key={l}
          type="button"
          role="menuitem"
          disabled={disabled}
          aria-current={l === current ? 'true' : undefined}
          className={itemCls}
          onClick={() => onPick(l)}
        >
          <span className="inline-block w-4">{l === current ? '✓' : ''}</span>
          {t.layers[l]}
        </button>
      ))}
      <hr className="my-1 border-border" />
      <button type="button" role="menuitem" disabled={disabled} className={itemCls} onClick={() => onPick(null)}>
        <span className="inline-block w-4" />
        {t.layerMenu.auto}
      </button>
    </div>,
    document.body,
  )
}
