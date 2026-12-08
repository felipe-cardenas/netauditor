import { useId, useState } from 'react'
import type { TriageEstado } from '../../api/hooks'
import { useT } from '../../i18n/LanguageProvider'
import { NOTA_MAX } from './TriageControl'

const ACTIONS: readonly TriageEstado[] = ['aceptado', 'falso_positivo', 'corregido', 'abierto']

export interface BatchBarProps {
  count: number
  pending: boolean
  /** `nota` es null si el campo quedó vacío (se conserva la nota existente). */
  onApply: (estado: TriageEstado, nota: string | null) => void
}

/** Barra de acciones en lote; se muestra con uno o más hallazgos seleccionados. */
export function BatchBar({ count, pending, onApply }: BatchBarProps) {
  const t = useT().findings.triage
  const noteId = useId()
  const [nota, setNota] = useState('')

  return (
    <div role="region" aria-label={t.batchLabel} className="glass-panel flex flex-wrap items-center gap-3 px-3 py-2 text-sm">
      <span className="font-semibold tabular-nums">{t.selected(count)}</span>
      <div className="flex flex-wrap items-center gap-1">
        {ACTIONS.map((a) => (
          <button
            key={a}
            type="button"
            disabled={pending}
            onClick={() => onApply(a, nota.trim() === '' ? null : nota)}
            className="btn-secondary focus-ring px-3 py-1 text-sm"
          >
            {t.actions[a]}
          </button>
        ))}
      </div>
      <label htmlFor={noteId} className="text-text-muted">{t.noteOptional}</label>
      <input id={noteId} type="text" value={nota} maxLength={NOTA_MAX} onChange={(e) => setNota(e.target.value)} className="field w-64 text-sm" />
    </div>
  )
}
