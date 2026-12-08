import { useT } from '../i18n/LanguageProvider'

export function Logo({ compact = false }: { compact?: boolean }) {
  const t = useT()
  return (
    <span className="inline-flex items-center gap-2.5">
      <svg width="28" height="28" viewBox="0 0 32 32" aria-hidden="true" style={{ filter: 'drop-shadow(0 0 6px color-mix(in srgb, var(--color-accent) 55%, transparent))' }}>
        <defs>
          <linearGradient id="na-logo-grad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="var(--color-accent)" />
            <stop offset="1" stopColor="var(--color-accent)" stopOpacity="0.6" />
          </linearGradient>
        </defs>
        <rect width="32" height="32" rx="8" fill="url(#na-logo-grad)" />
        <g stroke="#020617" strokeWidth="1.6" strokeLinecap="round" fill="none">
          <path d="M9 21 L16 9 L23 21 M9 21 H23" />
        </g>
        <g fill="#020617">
          <circle cx="9" cy="21" r="2.6" />
          <circle cx="16" cy="9" r="2.6" />
          <circle cx="23" cy="21" r="2.6" />
        </g>
      </svg>
      {!compact && <span className="text-base font-semibold tracking-tight text-text">{t.app.name}</span>}
    </span>
  )
}
