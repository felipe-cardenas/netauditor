import { useId, useRef, useState } from 'react'
import { Link } from 'react-router'
import { useEvidence, type useFindings } from '../../api/hooks'
import { CommandOutputDialog } from '../../components/CommandOutputDialog'
import { valueLabel } from '../../i18n/labels'
import { useLang, useT } from '../../i18n/LanguageProvider'
import { SeverityBadge } from '../../ui/SeverityBadge'
import { TriageBadge } from '../../ui/TriageBadge'
import { useEscape } from '../../ui/useEscape'
import { useFocusTrap } from '../../ui/useFocusTrap'
import { TriageControl } from './TriageControl'
import { findingsHref } from './useFindingsParams'

type Finding = NonNullable<ReturnType<typeof useFindings>['data']>[number]

export interface FindingDetailPanelProps {
  auditId: number
  finding: Finding
  onClose: () => void
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs text-text-muted">{label}</dt>
      <dd className="text-sm break-words">{children}</dd>
    </div>
  )
}

/** Panel lateral derecho no modal; atrapa el foco, Esc lo cierra y el foco vuelve a quien lo abrió. */
export function FindingDetailPanel({ auditId, finding, onClose }: FindingDetailPanelProps) {
  const dict = useT()
  const t = dict.findings.panel
  const { lang } = useLang()
  const titleId = useId()
  const ref = useRef<HTMLDivElement>(null)
  const [showFull, setShowFull] = useState(false)
  const { data: ev, isLoading, isError } = useEvidence(auditId, finding.id, 'contexto')
  // Con la salida completa abierta, Esc cierra solo ese diálogo.
  useEscape(onClose, !showFull)
  useFocusTrap(ref, true)

  return (
    <>
      <div
        ref={ref}
        role="dialog"
        aria-modal="false"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="glass-strong fixed inset-y-0 right-0 z-40 flex w-full max-w-md flex-col gap-3 overflow-y-auto p-4 shadow-panel"
      >
        <div className="flex items-start justify-between gap-2">
          <h2 id={titleId} className="text-[15px] font-semibold">{finding.hallazgo}</h2>
          <button type="button" onClick={onClose} aria-label={t.close} className="btn-ghost focus-ring inline-flex min-h-6 min-w-6 items-center justify-center px-2">
            <span aria-hidden="true">×</span>
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <SeverityBadge value={finding.criticidad} />
          <span className="font-mono text-xs">{finding.regla_id}</span>
          <TriageBadge estado={finding.estado} heredado={finding.heredado} origen={finding.origen_audit_nombre} />
        </div>
        {/* La clave reinicia el formulario cuando cambia el estado guardado (p. ej. tras Revertir). */}
        <TriageControl key={`${finding.estado}|${finding.heredado}|${finding.nota}`} auditId={auditId} finding={finding} />
        <dl className="flex flex-col gap-3">
          <Field label={t.device}>
            <Link to={findingsHref(auditId, { device: finding.device_id })} className="focus-ring font-mono underline">{finding.hostname}</Link>
          </Field>
          {finding.objeto !== '' && (
            <Field label={t.objeto}><span className="font-mono text-xs">{finding.objeto}</span></Field>
          )}
          <Field label={t.impact}>{finding.impacto}</Field>
          <Field label={t.recommendation}>{finding.recomendacion}</Field>
          <Field label={t.source}><span className="font-mono text-xs">{finding.comando_origen}</span></Field>
          <Field label={t.confidence}>{valueLabel('confianza', finding.confianza, lang)}</Field>
          <Field label={t.validation}>
            {finding.requiere_validacion_manual ? dict.findings.yes : dict.findings.no}
          </Field>
          {finding.requiere_validacion_manual && finding.motivo_validacion && <Field label={t.reason}>{finding.motivo_validacion}</Field>}
        </dl>
        <section className="flex flex-col gap-1">
          <h3 className="text-[15px] font-semibold">{t.evidence}</h3>
          {isLoading && <p role="status" className="text-sm">{t.loading}</p>}
          {isError && <p role="alert" className="text-sm">{t.loadError}</p>}
          {ev?.mensaje && <p className="text-sm text-text-muted">{ev.mensaje}</p>}
          {ev && ev.lineas.length === 0 && !ev.mensaje && <p className="text-sm text-text-muted">{t.noEvidence}</p>}
          {ev && ev.lineas.length > 0 && (
            <pre className="overflow-auto rounded-lg border border-border bg-bg p-2 font-mono text-xs">
              {ev.lineas.map((l, i) => (
                <div
                  key={i}
                  data-match={l.coincide ? 'true' : undefined}
                  className={l.coincide ? 'border-l-2 border-accent pl-1 text-text' : 'border-l-2 border-transparent pl-1 text-text-muted'}
                >
                  {l.coincide ? `${t.matchMark} ` : ''}{l.texto}
                </div>
              ))}
            </pre>
          )}
        </section>
        <div>
          <button type="button" onClick={() => setShowFull(true)} className="btn-secondary focus-ring px-3 py-1 text-sm">{t.viewFull}</button>
        </div>
      </div>
      {showFull && <CommandOutputDialog auditId={auditId} findingId={finding.id} onClose={() => setShowFull(false)} />}
    </>
  )
}
