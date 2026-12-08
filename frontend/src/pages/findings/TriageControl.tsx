import { useId, useState, type FormEvent } from 'react'
import { useSetTriage, type TriageEstado, type TriageUpdate, type useFindings } from '../../api/hooks'
import { useT } from '../../i18n/LanguageProvider'
import { useToast } from '../../ui/Toast'

type Finding = NonNullable<ReturnType<typeof useFindings>['data']>[number]

export const TRIAGE_ESTADOS: readonly TriageEstado[] = ['abierto', 'aceptado', 'falso_positivo', 'corregido']
export const NOTA_MAX = 2000

const asEstado = (v: string): TriageEstado => (TRIAGE_ESTADOS as readonly string[]).includes(v) ? (v as TriageEstado) : 'abierto'

export interface TriageControlProps {
  auditId: number
  finding: Finding
}

/** Estado de triage de un hallazgo (radios + nota) dentro del panel de detalle. */
export function TriageControl({ auditId, finding }: TriageControlProps) {
  const t = useT().findings.triage
  const toast = useToast()
  const name = useId()
  const noteId = useId()
  const [estado, setEstado] = useState<TriageEstado>(asEstado(finding.estado))
  const [nota, setNota] = useState(finding.nota)
  const mutation = useSetTriage(auditId)

  // mutateAsync: el aviso sale aunque el panel se cierre al desaparecer el hallazgo del filtro.
  const apply = async (body: TriageUpdate, done: string) => {
    try {
      await mutation.mutateAsync(body)
      toast.show(done)
    } catch {
      toast.show(t.error, { tone: 'error' })
    }
  }

  const save = (e: FormEvent) => {
    e.preventDefault()
    void apply({ finding_ids: [finding.id], estado, nota }, t.saved)
  }

  const revert = () => void apply({ finding_ids: [finding.id], estado: 'abierto' }, t.reverted)

  return (
    <div className="flex flex-col gap-2">
      {finding.reaparecido_de && (
        <p role="note" className="rounded-lg border border-border-strong px-2 py-1 text-sm">
          {t.reappeared(finding.reaparecido_de.nombre)}
        </p>
      )}
      {finding.heredado && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-text-muted">
          <span>{t.inheritedFrom(finding.origen_audit_nombre || t.unknownAudit)}</span>
          <button type="button" onClick={revert} disabled={mutation.isPending} className="btn-ghost focus-ring px-2 py-0.5 text-sm">
            {t.revert}
          </button>
        </div>
      )}
      <form onSubmit={save} className="flex flex-col gap-2">
        <fieldset className="flex flex-wrap gap-x-3 gap-y-1">
          <legend className="mb-1 text-xs text-text-muted">{t.legend}</legend>
          {TRIAGE_ESTADOS.map((v) => (
            <label key={v} className="flex items-center gap-1.5 text-sm">
              <input type="radio" name={name} value={v} checked={estado === v} onChange={() => setEstado(v)} className="focus-ring" />
              {t.states[v]}
            </label>
          ))}
        </fieldset>
        <label htmlFor={noteId} className="text-xs text-text-muted">{t.note}</label>
        <textarea
          id={noteId}
          value={nota}
          maxLength={NOTA_MAX}
          rows={2}
          onChange={(e) => setNota(e.target.value)}
          className="field text-sm"
        />
        <div>
          <button type="submit" disabled={mutation.isPending} className="btn-secondary focus-ring px-3 py-1 text-sm">
            {t.save}
          </button>
        </div>
      </form>
    </div>
  )
}
