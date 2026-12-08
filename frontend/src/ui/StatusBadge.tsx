import { useT } from '../i18n/LanguageProvider'
import { CRIT, OK, TOKENS } from './colors'

type Estado = 'pendiente' | 'completado' | 'error' | 'cancelado' | 'interrumpido'

const COLORS: Record<Estado, string> = {
  completado: OK,
  error: CRIT.Alta,
  cancelado: CRIT.Media,
  interrumpido: CRIT.Media,
  pendiente: TOKENS.textMuted,
}

const ICONS: Record<Estado, string> = {
  completado: '✓',
  error: '✕',
  cancelado: '■',
  interrumpido: '!',
  pendiente: '○',
}

function isEstado(v: string): v is Estado {
  return Object.hasOwn(COLORS, v)
}

export function StatusBadge({ estado }: { estado: string }) {
  const t = useT().audits.status
  const known = isEstado(estado)
  const color = known ? COLORS[estado] : TOKENS.textMuted
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold"
      style={{ color, backgroundColor: `${color}1f` }}
    >
      <span aria-hidden="true">{known ? ICONS[estado] : '○'}</span>
      {known ? t[estado] : estado}
    </span>
  )
}
