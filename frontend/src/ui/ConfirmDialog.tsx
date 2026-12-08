import { useId, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useT } from '../i18n/LanguageProvider'
import { Button } from './Button'
import { useEscape } from './useEscape'
import { useFocusTrap } from './useFocusTrap'

export interface ConfirmDialogProps {
  open: boolean
  title: string
  body?: ReactNode
  confirmLabel: string
  danger?: boolean
  onConfirm: () => void
  onCancel: () => void
}

export function ConfirmDialog({ open, title, body, confirmLabel, danger = false, onConfirm, onCancel }: ConfirmDialogProps) {
  const t = useT().ui
  const ref = useRef<HTMLDivElement>(null)
  const bodyId = useId()
  useFocusTrap(ref, open)
  useEscape(onCancel, open)
  if (!open) return null
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div
        ref={ref}
        tabIndex={-1}
        role="alertdialog"
        aria-modal="true"
        aria-label={title}
        aria-describedby={body ? bodyId : undefined}
        className="flex w-full max-w-md flex-col gap-3 rounded-xl p-5 glass-strong na-dialog-in"
      >
        <h2 className="text-[15px] font-semibold">{title}</h2>
        {body && <div id={bodyId} className="text-sm">{body}</div>}
        <div className="flex justify-end gap-2">
          {/* Cancelar es el primer foco: useFocusTrap enfoca el primer elemento al abrir. */}
          <Button variant="secondary" onClick={onCancel}>
            {t.cancel}
          </Button>
          <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
