import type { IconProps } from './IconDefs'

export function ApIcon({ width = 58, height = 40 }: IconProps) {
  return (
    <svg data-testid="icon-ap" viewBox="0 0 60 40" width={width} height={height} aria-hidden="true">
      <ellipse cx="30" cy="28" rx="18" ry="6" fill="#124f8a" stroke="#0d3d6b" />
      <ellipse cx="30" cy="25" rx="18" ry="6" fill="url(#nx-gBlueTop)" stroke="#0d3d6b" />
      <g stroke="#145a9c" strokeWidth="2.2" fill="none" strokeLinecap="round">
        <path d="M23 15 a9 9 0 0 1 14 0" />
        <path d="M19 10 a15 15 0 0 1 22 0" />
      </g>
      <circle cx="30" cy="19" r="2" fill="#145a9c" />
    </svg>
  )
}
