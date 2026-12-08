import { useId, useRef, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { usePatchAudit, type AuditPatch } from '../../api/hooks'
import { useT } from '../../i18n/LanguageProvider'
import { Button } from '../../ui/Button'
import { ClientCombobox, type ClientValue } from '../../ui/ClientCombobox'
import { useEscape } from '../../ui/useEscape'
import { useFocusTrap } from '../../ui/useFocusTrap'

export interface EditableAudit {
  id: number
  nombre: string
  descripcion: string
  client_id?: number | null
}

/** Cuerpo del PATCH: client_id gana sobre cliente; sin cliente se desvincula (client_id null + cliente ""). */
function clientPatch(v: ClientValue): Pick<AuditPatch, 'client_id' | 'cliente'> {
  if (v === null) return { client_id: null, cliente: '' }
  return 'client_id' in v ? { client_id: v.client_id } : { cliente: v.nuevo }
}

export function EditAuditDialog({ audit, onClose }: { audit: EditableAudit; onClose: () => void }) {
  const dict = useT()
  const t = dict.audits
  const patch = usePatchAudit()
  const ref = useRef<HTMLDivElement>(null)
  const uid = useId()
  const [nombre, setNombre] = useState(audit.nombre)
  const [descripcion, setDescripcion] = useState(audit.descripcion)
  const [cliente, setCliente] = useState<ClientValue>(audit.client_id != null ? { client_id: audit.client_id } : null)
  const [failed, setFailed] = useState(false)
  const [pending, setPending] = useState(false)
  const [seen, setSeen] = useState(false)
  useFocusTrap(ref, true)
  useEscape(onClose, true)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (nombre.trim() === '') return
    if (pending) return setSeen(true)
    setFailed(false)
    try {
      await patch.mutateAsync({ id: audit.id, body: { nombre: nombre.trim(), descripcion, ...clientPatch(cliente) } })
      onClose()
    } catch {
      setFailed(true)
    }
  }

  const title = t.editTitle(audit.nombre)
  const label = 'mb-1 block text-sm font-medium'
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className="flex w-full max-w-md flex-col gap-3 rounded-xl p-5 glass-strong na-dialog-in">
        <h2 className="text-[15px] font-semibold">{title}</h2>
        <form onSubmit={submit} noValidate className="flex flex-col gap-3">
          <div>
            <label htmlFor={`${uid}-n`} className={label}>
              {t.editNombre}
            </label>
            <input id={`${uid}-n`} className="field w-full" value={nombre} onChange={(e) => setNombre(e.target.value)} />
          </div>
          <div>
            <label htmlFor={`${uid}-d`} className={label}>
              {t.editDescripcion}
            </label>
            <textarea id={`${uid}-d`} className="field w-full" rows={3} value={descripcion} onChange={(e) => setDescripcion(e.target.value)} />
          </div>
          <div>
            <label htmlFor={`${uid}-c`} className={label}>
              {t.editCliente}
            </label>
            <ClientCombobox
              id={`${uid}-c`}
              value={cliente}
              onChange={setCliente}
              invalid={pending && seen}
              describedBy={pending && seen ? `${uid}-ce` : undefined}
              onPendingChange={setPending}
              onBlur={() => setSeen(true)}
            />
            {pending && seen && (
              <p id={`${uid}-ce`} className="mt-1 text-sm text-crit-alta">
                {dict.clients.pick}
              </p>
            )}
          </div>
          {failed && (
            <p role="alert" className="text-sm text-crit-alta">
              {t.editError}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={onClose}>
              {dict.ui.cancel}
            </Button>
            <Button type="submit" variant="primary" disabled={patch.isPending || nombre.trim() === ''}>
              {t.editSave}
            </Button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  )
}
