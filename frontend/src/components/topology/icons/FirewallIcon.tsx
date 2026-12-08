import type { IconProps } from './IconDefs'
import { DEVICE_TYPE_COLOR } from '../viewStyles'

export function FirewallIcon({ width = 58, height = 40 }: IconProps) {
  return (
    <svg data-testid="icon-firewall" viewBox="0 0 60 40" width={width} height={height} aria-hidden="true">
      <path d="M10 10 l8 -6 h34 l-8 6 z" fill="#c4b5fd" stroke="#3b1d8a" />
      <path d="M10 10 h34 v26 h-34 z" fill={DEVICE_TYPE_COLOR.firewall} stroke="#3b1d8a" />
      <path d="M44 10 l8 -6 v26 l-8 6 z" fill="#7c5ccf" stroke="#3b1d8a" />
      <g stroke="#ede9fe" strokeWidth="1.2">
        <path d="M10 18.5 h34 M10 27 h34" />
        <path d="M22 10 v8.5 M33 10 v8.5 M16 18.5 v8.5 M27 18.5 v8.5 M38 18.5 v8.5 M22 27 v9 M33 27 v9" />
      </g>
    </svg>
  )
}
