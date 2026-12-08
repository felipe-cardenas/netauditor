import { useT } from '../../i18n/LanguageProvider'
import { CRIT, OK } from '../../ui/colors'
import type { ViewMode } from './viewStyles'

// Color del símbolo inicial de cada elemento de la leyenda (undefined = sin color propio).
const COLORS: Record<ViewMode, (string | undefined)[]> = {
  classic: [OK, CRIT.Alta, undefined],
  layers: ['var(--topo-edge-fiber)', 'var(--topo-edge)', undefined, 'var(--topo-edge-down)', undefined],
  audit: [CRIT.Alta, CRIT.Media, undefined, 'var(--topo-edge-issue)'],
}
// Símbolo que precede al texto (si el texto no lo trae ya).
const SYMBOLS: Record<ViewMode, (string | undefined)[]> = {
  classic: [undefined, undefined, undefined],
  layers: ['━', '━', undefined, undefined, undefined],
  audit: ['●', '●', undefined, '━'],
}

export function Legend({ view }: { view: ViewMode }) {
  const t = useT().topology
  const items = t.legend[view] as readonly string[]
  return (
    <ul
      aria-label={t.legendLabel}
      className="flex flex-wrap gap-x-4 gap-y-1 glass-panel px-3 py-1.5 text-xs text-text"
    >
      {items.map((text, i) => {
        const color = COLORS[view][i]
        const symbol = SYMBOLS[view][i]
        return (
          <li key={text} className="inline-flex items-center gap-1">
            {symbol && (
              <b aria-hidden="true" style={{ color }}>
                {symbol}
              </b>
            )}
            <span style={!symbol && color ? { color } : undefined}>{text}</span>
          </li>
        )
      })}
    </ul>
  )
}
