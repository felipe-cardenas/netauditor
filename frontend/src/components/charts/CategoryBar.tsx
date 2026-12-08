import { useId } from 'react'
import { Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useLang, useT } from '../../i18n/LanguageProvider'
import { valueLabel } from '../../i18n/labels'
import { TOKENS } from '../../ui/colors'
import { AXIS_TICK, TOOLTIP_STYLE } from './chartStyle'

/** Las categorías no llevan color propio (el color queda para la severidad): un único tono de acento. */
export const CATEGORY_PALETTE = [TOKENS.accent] as const

/** Color por índice; con un único tono siempre devuelve el acento. */
export function categoryColor(index: number): string {
  return CATEGORY_PALETTE[index % CATEGORY_PALETTE.length]
}

export interface CategoryBarProps {
  data: { categoria: string; cantidad: number }[]
  onSelect: (categoria: string) => void
}

export function CategoryBar({ data, onSelect }: CategoryBarProps) {
  const t = useT()
  const { lang } = useLang()
  const uid = useId().replace(/:/g, '')
  const rows = data.filter((d) => d.categoria).sort((a, b) => a.categoria.localeCompare(b.categoria))
  if (rows.length === 0) return <p className="py-10 text-center text-text-muted">{t.summary.noData}</p>
  return (
    <>
    {/* Alternativa accesible al gráfico: categoría y cantidad (solo texto: nada enfocable dentro de lo oculto). */}
    <table className="sr-only">
      <caption>{t.summary.categoryTable.caption}</caption>
      <thead>
        <tr>
          <th scope="col">{t.summary.categoryTable.category}</th>
          <th scope="col">{t.summary.categoryTable.count}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((d) => (
          <tr key={d.categoria}>
            <th scope="row">{valueLabel('categoria', d.categoria, lang)}</th>
            <td>{d.cantidad}</td>
          </tr>
        ))}
      </tbody>
    </table>
    <ResponsiveContainer width="100%" height={Math.max(220, rows.length * 34 + 30)} initialDimension={{ width: 480, height: 260 }}>
      <BarChart data={rows} layout="vertical" margin={{ right: 24 }}>
        <defs>
          <linearGradient id={`${uid}-cat`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor={categoryColor(0)} stopOpacity={1} />
            <stop offset="100%" stopColor={categoryColor(0)} stopOpacity={0.4} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke={TOKENS.border} horizontal={false} />
        <XAxis type="number" allowDecimals={false} tick={AXIS_TICK} stroke={TOKENS.border} />
        <YAxis
          type="category"
          dataKey="categoria"
          width={150}
          interval={0}
          tick={AXIS_TICK}
          stroke={TOKENS.border}
          tickFormatter={(v: string) => valueLabel('categoria', v, lang)}
        />
        <Tooltip
          contentStyle={TOOLTIP_STYLE}
          cursor={{ fill: TOKENS.border }}
          labelFormatter={(v) => valueLabel('categoria', String(v), lang)}
        />
        <Bar dataKey="cantidad" fill={`url(#${uid}-cat)`} cursor="pointer" onClick={(d) => onSelect(String((d as { categoria?: string }).categoria ?? ''))}>
          <LabelList dataKey="cantidad" position="right" fill={TOKENS.text} />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
    {/* Equivalente de teclado de las barras: botones visibles con indicador de foco. */}
    <ul aria-label={t.summary.categoryTable.caption} className="mt-2 flex flex-wrap gap-2">
      {rows.map((d) => (
        <li key={d.categoria}>
          <button
            type="button"
            onClick={() => onSelect(d.categoria)}
            className="btn-ghost focus-ring inline-flex min-h-6 items-center gap-1 text-sm"
          >
            {valueLabel('categoria', d.categoria, lang)}
            <span className="tabular-nums text-text-muted">{d.cantidad}</span>
          </button>
        </li>
      ))}
    </ul>
    </>
  )
}
