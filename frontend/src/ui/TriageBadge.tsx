import { useT } from '../i18n/LanguageProvider'
import { TOKENS } from './colors'

type Marcado = 'aceptado' | 'falso_positivo' | 'corregido'

// Ícono + texto en tonos neutros: el color queda reservado para la severidad.
const ICONS: Record<Marcado, string> = {
  aceptado: '✓',
  falso_positivo: '⊘',
  corregido: '●',
}

const STYLE = {
  color: TOKENS.textMuted,
  border: `1px solid ${TOKENS.borderStrong}`,
  backgroundColor: TOKENS.surfaceRaised,
} as const

const CLS = 'inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs whitespace-nowrap'

function isMarcado(v: string): v is Marcado {
  return Object.hasOwn(ICONS, v)
}

export interface TriageBadgeProps {
  estado: string
  heredado?: boolean
  /** Nombre de la auditoría de la que se heredó; puede faltar si se eliminó. */
  origen?: string | null
}

/** Insignia de triage: `abierto` no muestra nada; "Heredado" es una insignia adicional. */
export function TriageBadge({ estado, heredado = false, origen }: TriageBadgeProps) {
  const t = useT().findings.triage
  if (!isMarcado(estado) && !heredado) return null
  return (
    <span className="inline-flex items-center gap-1">
      {isMarcado(estado) && (
        <span className={CLS} style={STYLE}>
          <span aria-hidden="true">{ICONS[estado]}</span>
          {t.states[estado]}
        </span>
      )}
      {heredado && (
        <span className={CLS} style={STYLE} title={t.inheritedFrom(origen || t.unknownAudit)}>
          <span aria-hidden="true">↳</span>
          {t.inherited}
        </span>
      )}
    </span>
  )
}
