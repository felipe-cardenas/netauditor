import type { IconProps } from './IconDefs'

export function SwitchL3Icon({ width = 58, height = 40 }: IconProps) {
  return (
    <svg data-testid="icon-switch_l3" viewBox="0 0 60 40" width={width} height={height} aria-hidden="true">
      <path d="M8 12 l8 -7 h34 l-8 7 z" fill="url(#nx-gBlueTop)" stroke="#0d3d6b" />
      <path d="M8 12 h34 v24 h-34 z" fill="url(#nx-gBlue)" stroke="#0d3d6b" />
      <path d="M42 12 l8 -7 v24 l-8 7 z" fill="#124f8a" stroke="#0d3d6b" />
      <g stroke="#fff" strokeWidth="2" fill="none" strokeLinecap="round">
        <path d="M17 8.5 h12 M29 8.5 l-3 -2 M29 8.5 l-3 2" />
        <path d="M25 24 v-8 M25 16 l-2.5 3 M25 16 l2.5 3" />
        <path d="M25 24 v8 M25 32 l-2.5 -3 M25 32 l2.5 -3" />
        <path d="M25 24 h-11 M14 24 l3 -2.5 M14 24 l3 2.5" />
        <path d="M25 24 h11 M36 24 l-3 -2.5 M36 24 l-3 2.5" />
      </g>
    </svg>
  )
}
