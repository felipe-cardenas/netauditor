import type { IconProps } from './IconDefs'

export function UnknownIcon({ width = 58, height = 40 }: IconProps) {
  return (
    <svg data-testid="icon-unknown" viewBox="0 0 60 40" width={width} height={height} aria-hidden="true">
      <rect x="10" y="6" width="40" height="28" rx="3" fill="#cbd2da" stroke="#6b7480" />
      <text x="30" y="27" fontSize="20" fontWeight="700" textAnchor="middle" fill="#4b5560">?</text>
    </svg>
  )
}
