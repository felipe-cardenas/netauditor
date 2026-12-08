import { useLang } from '../i18n/LanguageProvider'
import { valueLabel } from '../i18n/labels'
import { critColor } from './colors'

/** Alfa (hex) del fondo de la insignia sobre el fondo de la fila. */
export const SEVERITY_BG_ALPHA = '1f'

/** `label` sustituye al texto traducido por defecto (p. ej. «Crítica», que no está en la tabla de etiquetas). */
export function SeverityBadge({ value, label }: { value: string; label?: string }) {
  const { lang } = useLang()
  const color = critColor(value)
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold"
      style={{ color, backgroundColor: `${color}${SEVERITY_BG_ALPHA}` }}
    >
      <span aria-hidden="true">●</span>
      {label ?? valueLabel('criticidad', value, lang)}
    </span>
  )
}
