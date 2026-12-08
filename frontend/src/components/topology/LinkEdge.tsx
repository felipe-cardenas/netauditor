import type { EdgeProps } from '@xyflow/react'
import type { components } from '../../api/schema'
import { edgeStyle, shouldShowPortLabels, statusColor, type ViewMode } from './viewStyles'

type TopoLink = components['schemas']['TopoLink']

export interface LinkEdgeData extends Record<string, unknown> {
  link: TopoLink
  view: ViewMode
  /** Zoom actual del mapa (la página lo entrega cuantizado para no redibujar en cada paso). */
  zoom: number
  hovered: boolean
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t

function triangle(x: number, y: number, ang: number, color: string) {
  const s = 6
  const c = Math.cos(ang)
  const n = Math.sin(ang)
  const pts = [
    [x + c * s, y + n * s],
    [x - c * s * 0.6 - n * s * 0.8, y - n * s * 0.6 + c * s * 0.8],
    [x - c * s * 0.6 + n * s * 0.8, y - n * s * 0.6 - c * s * 0.8],
  ]
  return (
    <polygon points={pts.map((p) => p.join(',')).join(' ')} fill={color} stroke="#222" strokeWidth={0.6} />
  )
}

export function LinkEdge({ sourceX, sourceY, targetX, targetY, data }: EdgeProps) {
  const { link, view, zoom, hovered } = data as LinkEdgeData
  const showPortLabels = shouldShowPortLabels(view, zoom, hovered)
  const issue = view === 'audit' ? link.issues[0] : undefined
  const mx = (sourceX + targetX) / 2
  const my = (sourceY + targetY) / 2
  const st = edgeStyle(link, view)
  const ang = Math.atan2(targetY - sourceY, targetX - sourceX)
  const ax = lerp(sourceX, targetX, 0.2)
  const ay = lerp(sourceY, targetY, 0.2)
  const bx = lerp(sourceX, targetX, 0.8)
  const by = lerp(sourceY, targetY, 0.8)
  const off = 11
  const nx = -Math.sin(ang) * off
  const ny = Math.cos(ang) * off
  // Desplazamiento perpendicular de ±3 px para la línea doble.
  const px = -Math.sin(ang) * 3
  const py = Math.cos(ang) * 3
  const line = (dx: number, dy: number) => (
    <line
      x1={sourceX + dx}
      y1={sourceY + dy}
      x2={targetX + dx}
      y2={targetY + dy}
      style={{ stroke: st.stroke }}
      strokeWidth={st.width}
      strokeDasharray={st.dash}
    />
  )
  const labelProps = {
    fontSize: 9.5,
    textAnchor: 'middle' as const,
    dominantBaseline: 'central' as const,
    paintOrder: 'stroke',
    style: { fill: 'var(--topo-label)', stroke: 'var(--color-bg)' },
    strokeWidth: 3,
  }
  return (
    <g>
      {/* Zona de hover ancha e invisible: el trazo visible es muy fino para apuntarlo con el mouse. */}
      <path
        d={`M${sourceX},${sourceY} L${targetX},${targetY}`}
        fill="none"
        stroke="transparent"
        strokeWidth={14}
        pointerEvents="stroke"
      />
      {st.double ? (
        <>
          {line(px, py)}
          {line(-px, -py)}
          <ellipse
            cx={(sourceX + targetX) / 2}
            cy={(sourceY + targetY) / 2}
            rx={7}
            ry={11}
            transform={`rotate(${(ang * 180) / Math.PI} ${(sourceX + targetX) / 2} ${(sourceY + targetY) / 2})`}
            fill="none"
            style={{ stroke: st.stroke }}
            strokeWidth={1.3}
          />
        </>
      ) : (
        line(0, 0)
      )}
      {triangle(ax, ay, ang + Math.PI, statusColor(link.source_status))}
      {triangle(bx, by, ang, statusColor(link.target_status))}
      {issue && (
        <g>
          <title>{issue.texto}</title>
          <polygon points={`${mx},${my - 9} ${mx + 9},${my + 7} ${mx - 9},${my + 7}`} fill="#e0a100" stroke="#7a5800" strokeWidth={1} />
          <text x={mx} y={my + 2} fontSize={9} fontWeight={700} textAnchor="middle" dominantBaseline="central" fill="#222">
            !
          </text>
        </g>
      )}
      {showPortLabels && (
        <>
          <text x={ax + nx} y={ay + ny} {...labelProps}>
            {link.source_port}
          </text>
          <text x={bx + nx} y={by + ny} {...labelProps}>
            {link.target_port}
          </text>
        </>
      )}
    </g>
  )
}
