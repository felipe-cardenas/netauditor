import { useT } from '../../i18n/LanguageProvider'
import type { ViewMode } from './viewStyles'

const VIEWS: ViewMode[] = ['classic', 'layers', 'audit']

export function ViewSelector({ value, onChange }: { value: ViewMode; onChange: (v: ViewMode) => void }) {
  const t = useT().topology
  return (
    <div
      role="radiogroup"
      aria-label={t.viewLabel}
      className="inline-flex glass-panel overflow-hidden text-sm"
    >
      {VIEWS.map((v) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={value === v}
          onClick={() => onChange(v)}
          className={
            'focus-ring px-3 py-1 ' +
            (value === v
              ? 'bg-accent text-btn-primary-text'
              : 'text-text hover:bg-white/10')
          }
        >
          {t.views[v]}
        </button>
      ))}
    </div>
  )
}
