import { TOKENS } from '../../ui/colors'

export const TOOLTIP_STYLE = {
  background: TOKENS.surfaceRaised,
  border: `1px solid ${TOKENS.border}`,
  color: TOKENS.text,
} as const

export const AXIS_TICK = { fill: TOKENS.textMuted } as const
