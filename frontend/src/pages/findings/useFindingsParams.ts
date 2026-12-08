import { useCallback, useMemo } from 'react'
import { useSearchParams } from 'react-router'
import { LEVELS } from '../../i18n/rules'

export type Criticidad = (typeof LEVELS)[number]

/**
 * Valores del filtro `estado` (los mismos que acepta la API); `vigentes` es el valor por defecto.
 * `pendientes` = abierto + corregido (vigentes no aceptados): lo que cuenta "Requieren atención" en Inicio.
 */
export const ESTADO_FILTROS = ['vigentes', 'pendientes', 'todos', 'abierto', 'aceptado', 'falso_positivo', 'corregido'] as const
export type EstadoFiltro = (typeof ESTADO_FILTROS)[number]

export interface FindingsUrlFilters {
  criticidad?: Criticidad
  categoria?: string
  device?: number
  regla?: string
  q?: string
  vista: 'regla' | 'lista'
  /** Id del hallazgo abierto en el panel de detalle. */
  f?: number
  estado: EstadoFiltro
  /** Solo hallazgos con estado heredado (`heredado=1`); se filtra en el cliente sobre `FindingOut.heredado`. */
  heredado?: boolean
}

const POSITIVE_INT = /^[1-9]\d{0,9}$/

function parseInt0(v: string | null): number | undefined {
  return v !== null && POSITIVE_INT.test(v) ? Number(v) : undefined
}

function nonEmpty(v: string | null): string | undefined {
  return v ? v : undefined
}

/** Lee y valida los filtros de la URL; los valores inválidos se ignoran. */
export function parseFindingsParams(p: URLSearchParams): FindingsUrlFilters {
  const crit = p.get('criticidad')
  const estado = p.get('estado')
  return {
    criticidad: (LEVELS as readonly string[]).includes(crit ?? '') ? (crit as Criticidad) : undefined,
    categoria: nonEmpty(p.get('categoria')),
    device: parseInt0(p.get('device')),
    regla: nonEmpty(p.get('regla')),
    q: nonEmpty(p.get('q')),
    vista: p.get('vista') === 'lista' ? 'lista' : 'regla',
    f: parseInt0(p.get('f')),
    estado: (ESTADO_FILTROS as readonly string[]).includes(estado ?? '') ? (estado as EstadoFiltro) : 'vigentes',
    heredado: p.get('heredado') === '1' ? true : undefined,
  }
}

const KEYS = ['criticidad', 'categoria', 'device', 'regla', 'q', 'vista', 'f', 'estado', 'heredado'] as const

function writeKey(p: URLSearchParams, k: (typeof KEYS)[number], v: unknown) {
  // La vista por regla y el estado `vigentes` son los valores por defecto: no se escriben.
  if (v === undefined || v === '' || v === false || (k === 'vista' && v === 'regla') || (k === 'estado' && v === 'vigentes')) p.delete(k)
  else p.set(k, v === true ? '1' : String(v))
}

/** Enlace a la página de Hallazgos con filtros; todas las vistas de drill-down lo usan. */
export function findingsHref(auditId: number, filters: Partial<FindingsUrlFilters>): string {
  const p = new URLSearchParams()
  for (const k of KEYS) writeKey(p, k, filters[k])
  const qs = p.toString()
  return `/audits/${auditId}/findings${qs ? `?${qs}` : ''}`
}

/** Filtros de Hallazgos en la URL. Los filtros reemplazan la entrada del historial; solo abrir el panel (`f`) agrega una. */
export function useFindingsParams() {
  const [params, setParams] = useSearchParams()
  const filters = useMemo(() => parseFindingsParams(params), [params])

  const set = useCallback(
    (patch: Partial<FindingsUrlFilters>) => {
      const opensPanel = patch.f !== undefined
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev)
          for (const k of KEYS) if (k in patch) writeKey(next, k, patch[k])
          return next
        },
        { replace: !opensPanel },
      )
    },
    [setParams],
  )

  const clear = useCallback(() => {
    setParams(
      (prev) => {
        const next = new URLSearchParams()
        if (prev.get('vista') === 'lista') next.set('vista', 'lista')
        return next
      },
      { replace: true },
    )
  }, [setParams])

  return { filters, set, clear }
}
