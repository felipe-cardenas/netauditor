import type { components } from '../../api/schema'

type TopoLink = components['schemas']['TopoLink']
type PortStatus = TopoLink['source_status']

export type ViewMode = 'classic' | 'layers' | 'audit'

export interface EdgeStyle {
  stroke: string
  width: number
  dash?: string
  double: boolean
}

/** Tono propio de cada tipo de equipo que no es de severidad (el firewall no usa el rojo de Alta). */
export const DEVICE_TYPE_COLOR = { firewall: '#a78bfa' } as const

export function statusColor(s: PortStatus): string {
  if (s === 'up') return '#2ecc40'
  if (s === 'down') return '#e02020'
  return '#9aa3ad'
}

/** Zoom mínimo para mostrar siempre los nombres de puerto (vistas clásica y auditoría). */
export const PORT_LABEL_MIN_ZOOM = 0.6

/** Regla de etiquetas de puerto: visibles según el zoom (no en "layers"), o al pasar el mouse sobre el enlace. */
export function shouldShowPortLabels(view: ViewMode, zoom: number, hovered: boolean): boolean {
  return (view !== 'layers' && zoom >= PORT_LABEL_MIN_ZOOM) || hovered
}

const VIEWS: readonly ViewMode[] = ['classic', 'layers', 'audit']
const VIEW_KEY = 'na-topology-view'

export function loadView(): ViewMode {
  try {
    const v = localStorage.getItem(VIEW_KEY)
    return VIEWS.includes(v as ViewMode) ? (v as ViewMode) : 'classic'
  } catch {
    return 'classic'
  }
}

export function saveView(view: ViewMode): void {
  try {
    localStorage.setItem(VIEW_KEY, view)
  } catch {
    /* almacenamiento no disponible */
  }
}

export type TopologyMode = 'map' | 'table'
const MODE_KEY = 'netauditor.topology.mode'

export function loadMode(): TopologyMode {
  try {
    return localStorage.getItem(MODE_KEY) === 'table' ? 'table' : 'map'
  } catch {
    return 'map'
  }
}

export function saveMode(mode: TopologyMode): void {
  try {
    localStorage.setItem(MODE_KEY, mode)
  } catch {
    /* almacenamiento no disponible */
  }
}

/** Estilo de línea del enlace según la vista. */
export function edgeStyle(link: TopoLink, view: ViewMode): EdgeStyle {
  const double = link.bundle != null
  if (view === 'layers') {
    if (link.source_status === 'down' || link.target_status === 'down') {
      return { stroke: 'var(--topo-edge-down)', width: 1.6, dash: '6 4', double }
    }
    return { stroke: link.medium === 'fiber' ? 'var(--topo-edge-fiber)' : 'var(--topo-edge)', width: 1.6, double }
  }
  if (view === 'audit' && link.issues.length > 0) {
    return { stroke: 'var(--topo-edge-issue)', width: 3, double }
  }
  return { stroke: 'var(--topo-edge)', width: 1.6, double }
}

export type RiskSeverity = 'Alta' | 'Media' | 'Baja'

const RISK_ORDER: readonly RiskSeverity[] = ['Alta', 'Media', 'Baja']

/** Insignia única del nodo: la severidad más alta con hallazgos y su propio conteo (null si no hay). */
export function riskBadge(findings: Record<string, number>): { criticidad: RiskSeverity; count: number } | null {
  for (const criticidad of RISK_ORDER) {
    const count = findings[criticidad] ?? 0
    if (count > 0) return { criticidad, count }
  }
  return null
}
