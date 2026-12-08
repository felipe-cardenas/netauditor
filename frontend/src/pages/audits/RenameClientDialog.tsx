import { useId, useRef, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { ApiError } from '../../api/client'
import { useRenameClient } from '../../api/hooks'
import { useT } from '../../i18n/LanguageProvider'
import { Button } from '../../ui/Button'
import { useEscape } from '../../ui/useEscape'
import { useFocusTrap } from '../../ui/useFocusTrap'

export function RenameClientDialog({ client, onClose }: { client: { id: number; nombre: string }; onClose: () => void }) {
  const dict = useT()
  const t = dict.clients
  const rename = useRenameClient()
  const ref = useRef<HTMLDivElement>(null)
  const uid = useId()
  const [nombre, setNombre] = useState(client.nombre)
  const [error, setError] = useState<string | null>(null)
  useFocusTrap(ref, true)
  useEscape(onClose, true)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const next = nombre.trim()
    if (next === '') return
    if (next === client.nombre) return onClose()
    setError(null)
    try {
      await rename.mutateAsync({ id: client.id, nombre: next })
      onClose()
    } catch (err) {
      setError(err instanceof ApiError && err.status === 409 ? t.exists : t.renameError)
    }
  }

  const title = t.renameTitle
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className="flex w-full max-w-md flex-col gap-3 rounded-xl p-5 glass-strong na-dialog-in">
        <h2 className="text-[15px] font-semibold">{title}</h2>
        <form onSubmit={submit} noValidate className="flex flex-col gap-3">
          <div>
            <label htmlFor={`${uid}-n`} className="mb-1 block text-sm font-medium">
              {t.renameLabel}
            </label>
            <input
              id={`${uid}-n`}
              className="field w-full"
              value={nombre}
              onChange={(e) => {
                setNombre(e.target.value)
                setError(null)
              }}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? `${uid}-e` : undefined}
            />
            {error && (
              <p id={`${uid}-e`} className="mt-1 text-sm text-crit-alta">
                {error}
              </p>
            )}
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={onClose}>
              {dict.ui.cancel}
            </Button>
            <Button type="submit" variant="primary" disabled={rename.isPending || nombre.trim() === ''}>
              {t.renameSave}
            </Button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  )
}
