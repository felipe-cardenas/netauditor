import type { IconProps } from './IconDefs'

export function SwitchL2Icon({ width = 58, height = 40 }: IconProps) {
  return (
    <svg data-testid="icon-switch_l2" viewBox="0 0 60 40" width={width} height={height} aria-hidden="true">
      <path d="M4 16 l10 -8 h42 l-10 8 z" fill="url(#nx-gBlueTop)" stroke="#0d3d6b" />
      <path d="M4 16 h42 v16 h-42 z" fill="url(#nx-gBlue)" stroke="#0d3d6b" />
      <path d="M46 16 l10 -8 v16 l-10 8 z" fill="#124f8a" stroke="#0d3d6b" />
      <g stroke="#fff" strokeWidth="2" fill="none" strokeLinecap="round">
        <path d="M14 10.5 h14 M28 10.5 l-3 -2 M28 10.5 l-3 2" />
        <path d="M44 13.5 h-14 M30 13.5 l3 -2 M30 13.5 l3 2" />
      </g>
    </svg>
  )
}
