import type { IconProps } from './IconDefs'

export function RouterIcon({ width = 58, height = 40 }: IconProps) {
  return (
    <svg data-testid="icon-router" viewBox="0 0 60 40" width={width} height={height} aria-hidden="true">
      <path d="M4 14 v14 a26 9 0 0 0 52 0 v-14" fill="url(#nx-gBlue)" stroke="#0d3d6b" strokeWidth="1" />
      <ellipse cx="30" cy="14" rx="26" ry="9" fill="url(#nx-gBlueTop)" stroke="#0d3d6b" strokeWidth="1" />
      <g stroke="#fff" strokeWidth="2.2" fill="none" strokeLinecap="round">
        <path d="M17 11 l8 4 M25 15 l-1 -4 M25 15 l-4 1" />
        <path d="M43 17 l-8 -4 M35 13 l1 4 M35 13 l4 -1" />
        <path d="M35 17 l8 -4 M43 13 l-4 -1 M43 13 l-1 4" opacity=".85" />
        <path d="M25 11 l-8 4 M17 15 l4 1 M17 15 l1 -4" opacity=".85" />
      </g>
    </svg>
  )
}
