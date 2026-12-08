import type { ReactNode } from 'react'
import { useT } from '../i18n/LanguageProvider'
import { TOKENS } from './colors'

export interface ChipProps {
  children: ReactNode
  selected?: boolean
  onRemove?: () => void
}

export function Chip({ children, selected = false, onRemove }: ChipProps) {
  const t = useT().ui
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs"
      style={{
        color: selected ? TOKENS.accent : TOKENS.text,
        border: `1px solid ${selected ? TOKENS.accent : TOKENS.borderStrong}`,
        backgroundColor: TOKENS.surfaceRaised,
      }}
    >
      {children}
      {onRemove && (
        <button type="button" onClick={onRemove} aria-label={t.remove} className="focus-ring inline-flex min-h-6 min-w-6 items-center justify-center rounded-full px-1 leading-none">
          <span aria-hidden="true">×</span>
        </button>
      )}
    </span>
  )
}
