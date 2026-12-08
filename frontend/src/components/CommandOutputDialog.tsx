import { useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useEvidence, type EvidenceMode } from '../api/hooks'
import { useT } from '../i18n/LanguageProvider'
import { useEscape } from '../ui/useEscape'
import { useFocusTrap } from '../ui/useFocusTrap'

export interface CommandOutputDialogProps {
  auditId: number
  findingId: number
  onClose: () => void
}

export function CommandOutputDialog({ auditId, findingId, onClose }: CommandOutputDialogProps) {
  const dict = useT()
  const t = dict.commandOutput
  const [modo, setModo] = useState<EvidenceMode>('contexto')
  const { data: fresh, isLoading, isError } = useEvidence(auditId, findingId, modo)
  // Último resultado válido: si falla otra modalidad, el título y el botón de alternar siguen disponibles.
  const key = `${auditId}:${findingId}`
  const [last, setLast] = useState({ key, value: fresh })
  if (fresh && fresh !== last.value) setLast({ key, value: fresh })
  const data = fresh ?? (last.key === key ? last.value : undefined)
  useEscape(onClose)
  const dialogRef = useRef<HTMLDivElement>(null)
  useFocusTrap(dialogRef, true)
  const title = data ? t.title(data.hostname, data.comando) : t.loading

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className="flex max-h-full w-full max-w-4xl flex-col gap-3 rounded-xl p-4 glass-strong na-dialog-in">
        <h2 className="text-[15px] font-semibold">{title}</h2>
        {isLoading && <p>{dict.app.loading}</p>}
        {isError && <p role="alert">{t.loadError}</p>}
        {data && (
          <>
            <p className="text-sm">{t.header(data.hostname, data.comando)}</p>
            {data.mensaje && <p role="status" className="text-sm text-crit-media">{data.mensaje}</p>}
            {data.lineas.length > 0 ? (
              <pre data-testid="command-output" className="overflow-auto rounded-lg border border-border bg-bg p-3 font-mono text-xs text-text" style={{ maxHeight: '60vh' }}>
                {data.lineas.map((l, i) => (
                  <div key={i} data-match={l.coincide ? 'true' : undefined} className={l.coincide ? 'text-crit-alta' : undefined}>
                    {(l.coincide ? '>> ' : '') + l.texto}
                  </div>
                ))}
              </pre>
            ) : (
              !data.mensaje && <p>{t.noEvidence}</p>
            )}
          </>
        )}
        <div className="flex justify-end gap-2">
          {data?.encontrado_salida && (
            <button
              type="button"
              onClick={() => setModo((m) => (m === 'contexto' ? 'completo' : 'contexto'))}
              className="btn-secondary focus-ring px-3 py-1 text-sm"
            >
              {modo === 'contexto' ? t.showFull : t.showContext}
            </button>
          )}
          <button type="button" onClick={onClose} className="btn-secondary focus-ring px-3 py-1 text-sm">
            {t.close}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
