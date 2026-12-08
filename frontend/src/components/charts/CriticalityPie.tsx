import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts'
import { useLang, useT } from '../../i18n/LanguageProvider'
import { valueLabel } from '../../i18n/labels'
import { CRIT, TOKENS } from '../../ui/colors'
import { TOOLTIP_STYLE } from './chartStyle'

export const CRITICIDAD_COLORS: Record<string, string> = { Alta: CRIT.Alta, Media: CRIT.Media, Baja: CRIT.Baja }
/** Borde entre porciones: el fondo oscuro, no blanco. */
export const PIE_STROKE = TOKENS.bg
export const CRITICIDADES = ['Alta', 'Media', 'Baja'] as const

export interface CriticalityPieProps {
  counts: Record<string, number>
  onSelect: (criticidad: string) => void
}

export function CriticalityPie({ counts, onSelect }: CriticalityPieProps) {
  const t = useT()
  const { lang } = useLang()
  const rows = CRITICIDADES.map((c) => ({ name: c, value: counts[c] ?? 0 })).filter((r) => r.value > 0)
  if (rows.length === 0) return <p className="py-10 text-center text-text-muted">{t.summary.noData}</p>
  const total = rows.reduce((a, r) => a + r.value, 0)
  return (
    <div>
      <ResponsiveContainer width="100%" height={200} initialDimension={{ width: 480, height: 200 }}>
        <PieChart>
          <Pie
            data={rows}
            dataKey="value"
            nameKey="name"
            startAngle={90}
            endAngle={-270}
            innerRadius="55%"
            outerRadius="90%"
            stroke={PIE_STROKE}
            cursor="pointer"
            onClick={(d) => onSelect(String((d as { name?: string }).name ?? ''))}
          >
            {rows.map((r) => (
              <Cell key={r.name} fill={CRITICIDAD_COLORS[r.name]} />
            ))}
          </Pie>
          <Tooltip
            contentStyle={TOOLTIP_STYLE}
            formatter={(v, n) => [v, valueLabel('criticidad', String(n), lang)]}
            itemStyle={{ color: TOKENS.text }}
          />
        </PieChart>
      </ResponsiveContainer>
      <ul className="mt-2 flex flex-wrap justify-center gap-x-5 gap-y-1 text-sm text-text">
        {rows.map((r) => (
          <li key={r.name} className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: CRITICIDAD_COLORS[r.name] }} />
            {/* Botón: equivalente de teclado del clic en la porción. */}
            <button type="button" onClick={() => onSelect(r.name)} className="focus-ring min-h-6 rounded px-1 hover:underline">
              {`${valueLabel('criticidad', r.name, lang)} ${Math.round((r.value / total) * 100)} %`}
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
