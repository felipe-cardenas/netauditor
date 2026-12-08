import type { ReactNode } from 'react'
import { useT } from '../i18n/LanguageProvider'
import { CRIT, TOKENS } from './colors'

export interface KpiCardProps {
  label: string
  value: number | string
  tone?: 'Alta' | 'Media' | 'Baja'
  children?: ReactNode
  /** Si se da, la tarjeta es un botón (p. ej. abre el detalle). */
  onClick?: () => void
}

export function KpiCard({ label, value, tone, children, onClick }: KpiCardProps) {
  const body = (
    <>
      <span className="text-xs" style={{ color: TOKENS.textMuted }}>{label}</span>
      <span className="text-2xl font-semibold tabular-nums" style={{ color: tone ? CRIT[tone] : TOKENS.text }}>{value}</span>
      {children}
    </>
  )
  if (onClick) {
    return (
      <button type="button" onClick={onClick} className="glass-panel-interactive focus-ring flex flex-col items-start gap-1 p-4 text-left">
        {body}
      </button>
    )
  }
  return <div className="glass-panel flex flex-col gap-1 p-4">{body}</div>
}
export function SeverityBar({ counts }: { counts: { Alta: number; Media: number; Baja: number } }) {
  const t = useT()
  const total = counts.Alta + counts.Media + counts.Baja
  const label = t.ui.severityCounts(counts.Alta, counts.Media, counts.Baja)
  return (
    <div role="img" aria-label={label} className="flex h-2 w-full overflow-hidden rounded-full" style={{ backgroundColor: TOKENS.border }}>
      {(['Alta', 'Media', 'Baja'] as const).map((k) =>
        counts[k] > 0 ? <div key={k} style={{ width: `${(counts[k] / total) * 100}%`, backgroundColor: CRIT[k] }} /> : null,
      )}
    </div>
  )
}
