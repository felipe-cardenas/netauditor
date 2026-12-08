import type { ReactNode } from 'react'
import { TOKENS } from './colors'

export interface EmptyStateProps {
  title: string
  description?: string
  action?: ReactNode
}

export function EmptyState({ title, description, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center gap-2 p-8 text-center">
      <p className="font-semibold">{title}</p>
      {description && <p className="text-sm" style={{ color: TOKENS.textMuted }}>{description}</p>}
      {action}
    </div>
  )
}
