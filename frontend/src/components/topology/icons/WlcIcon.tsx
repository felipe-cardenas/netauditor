import type { IconProps } from './IconDefs'

export function WlcIcon({ width = 58, height = 40 }: IconProps) {
  return (
    <svg data-testid="icon-wlc" viewBox="0 0 60 40" width={width} height={height} aria-hidden="true">
      <path d="M6 16 l9 -7 h40 l-9 7 z" fill="url(#nx-gBlueTop)" stroke="#0d3d6b" />
      <path d="M6 16 h40 v18 h-40 z" fill="url(#nx-gBlue)" stroke="#0d3d6b" />
      <path d="M46 16 l9 -7 v18 l-9 7 z" fill="#124f8a" stroke="#0d3d6b" />
      <g stroke="#fff" strokeWidth="2" fill="none" strokeLinecap="round">
        <path d="M18 27 a8 8 0 0 1 16 0" />
        <path d="M14 27 a12 12 0 0 1 24 0" />
      </g>
      <circle cx="26" cy="28" r="2" fill="#fff" />
    </svg>
  )
}
