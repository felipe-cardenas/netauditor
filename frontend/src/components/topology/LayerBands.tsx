import { ViewportPortal } from '@xyflow/react'
import type { CSSProperties } from 'react'
import { useLang, useT } from '../../i18n/LanguageProvider'
import type { components } from '../../api/schema'

type Layer = components['schemas']['TopoNode']['layer']

/** Alto aproximado de un equipo: ícono (40 px) + nombre y modelo. */
export const NODE_HEIGHT = 80
const PADDING = 40
const X_MARGIN = 2000

/** Orden de arriba hacia abajo. El color de cada franja es `--band-<capa>` (index.css; claro en `.na-exporting`). */
const ORDER: { layer: Layer }[] = [
  { layer: 'perimeter' },
  { layer: 'wan' },
  { layer: 'core' },
  { layer: 'distribution' },
  { layer: 'access' },
]

export interface LayerBandNode {
  layer: Layer
  y: number
  x?: number
}

export function LayerBands({ nodes }: { nodes: LayerBandNode[] }) {
  const t = useT()
  const { lang } = useLang()
  const xs = nodes.length > 0 ? nodes.map((n) => n.x ?? 0) : [0]
  const left = Math.min(...xs) - X_MARGIN
  const width = Math.max(...xs) + X_MARGIN - left
  const bands = ORDER.flatMap(({ layer }) => {
    const ys = nodes.filter((n) => n.layer === layer).map((n) => n.y)
    if (ys.length === 0) return []
    const top = Math.min(...ys) - PADDING
    const bottom = Math.max(...ys) + NODE_HEIGHT + PADDING
    return [{ layer, top, height: bottom - top }]
  })
  return (
    <ViewportPortal>
      {bands.map((b) => (
        <div
          key={b.layer}
          data-testid={`band-${b.layer}`}
          className="na-band pointer-events-none absolute"
          style={
            {
              left,
              top: b.top,
              width,
              height: b.height,
              zIndex: -1,
              background: `var(--band-${b.layer})`,
            } as CSSProperties
          }
        >
          <span
            className="absolute top-1 text-[10px] font-bold tracking-[0.15em] text-text-muted"
            style={{ left: X_MARGIN - 130 }}
          >
            {t.topology.layers[b.layer].toLocaleUpperCase(lang)}
          </span>
        </div>
      ))}
    </ViewportPortal>
  )
}
