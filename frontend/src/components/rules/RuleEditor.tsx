import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { fetchNextRuleId, useSaveRule, validatePattern, type Rule, type RuleCondition } from '../../api/hooks'
import { CRIT, OK } from '../../ui/colors'
import { useFocusTrap } from '../../ui/useFocusTrap'
import { valueLabel } from '../../i18n/labels'
import { useLang, useRuleText } from '../../i18n/LanguageProvider'
import { CATEGORIES, COMMANDS_BY_CATEGORY, LEVELS, type CondType } from '../../i18n/rules'

const INPUT = 'field w-full text-sm'
const DEBOUNCE_MS = 300

interface Form {
  id: string
  enabled: boolean
  categoria: string
  subcategoria: string
  criticidad: string
  confianza: string
  descripcion: string
  impacto: string
  recomendacion: string
  manual: boolean
  motivo: string
  tipo: CondType
  comando: string
  patron: string
  section: string
  field: string
  field_a: string
  field_b: string
  operator: string
  value: string
  threshold: string
}

function initialForm(rule: Rule | null): Form {
  const c = rule?.condicion ?? {}
  return {
    id: rule?.id ?? '',
    enabled: rule?.enabled ?? true,
    categoria: rule?.categoria ?? 'Seguridad',
    subcategoria: rule?.subcategoria ?? '',
    criticidad: rule?.criticidad ?? 'Media',
    confianza: rule?.confianza ?? 'Media',
    descripcion: rule?.descripcion ?? '',
    impacto: rule?.impacto ?? '',
    recomendacion: rule?.recomendacion ?? '',
    manual: rule?.requiere_validacion_manual ?? false,
    motivo: rule?.motivo_validacion ?? '',
    tipo: (c.tipo as CondType | undefined) ?? 'regex',
    comando: c.comando ?? 'show running-config',
    patron: c.patron ?? '',
    section: c.section ?? '',
    field: c.field ?? '',
    field_a: c.field_a ?? '',
    field_b: c.field_b ?? '',
    operator: c.operator ?? 'eq',
    value: c.value ?? '',
    threshold: String(c.threshold ?? 0),
  }
}

/** Solo las claves relevantes para el tipo de condición elegido. */
function buildCondition(f: Form): RuleCondition {
  switch (f.tipo) {
    case 'regex':
    case 'absence':
      return { tipo: f.tipo, comando: f.comando, patron: f.patron }
    case 'parsed_field':
      return { tipo: f.tipo, section: f.section, field: f.field, operator: f.operator, value: f.value }
    case 'threshold':
      return { tipo: f.tipo, section: f.section, field: f.field, operator: f.operator, threshold: Number(f.threshold) }
    case 'comparison':
      return { tipo: f.tipo, section: f.section, field_a: f.field_a, field_b: f.field_b, operator: f.operator }
  }
}

function Field({ label, tip, children }: { label: string; tip?: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-sm" title={tip}>
      <span className="font-medium">{label}</span>
      {children}
    </label>
  )
}

interface Props {
  rule: Rule | null
  onClose: () => void
  onSaved: () => void
}

type PatternStatus = { forPattern: string; valid: boolean; error: string | null } | null

export function RuleEditor({ rule, onClose, onSaved }: Props) {
  const { lang } = useLang()
  const { ruleText: t, COND_DESCS, COND_TYPES, OPS_BY_TYPE } = useRuleText()
  const isNew = rule === null
  const [form, setForm] = useState<Form>(() => initialForm(rule))
  const [step, setStep] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [pattern, setPattern] = useState<PatternStatus>(null)
  const save = useSaveRule()
  const dialogRef = useRef<HTMLDivElement>(null)
  useFocusTrap(dialogRef, true)
  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((f) => ({ ...f, [key]: value }))

  const isPattern = form.tipo === 'regex' || form.tipo === 'absence'
  useEffect(() => {
    if (!isPattern || !form.patron) return
    let cancelled = false
    const timer = setTimeout(() => {
      validatePattern(form.patron).then(
        (r) => !cancelled && setPattern({ forPattern: form.patron, ...r }),
        () => !cancelled && setPattern(null),
      )
    }, DEBOUNCE_MS)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [isPattern, form.patron])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  const changeType = (tipo: CondType) =>
    setForm((f) => {
      const valid = OPS_BY_TYPE[tipo]
      const operator = !valid || valid.some((o) => o.value === f.operator) ? f.operator : valid[0].value
      return { ...f, tipo, operator }
    })

  const generateId = async () => {
    try {
      set('id', await fetchNextRuleId(form.categoria))
    } catch {
      setError(t.saveError)
    }
  }

  const fail = (message: string, tab: number) => {
    setError(message)
    setStep(tab)
  }

  const submit = async () => {
    setError(null)
    if (!form.id.trim()) return fail(t.validationIdRequired, 0)
    if (!form.descripcion.trim()) return fail(t.validationDescRequired, 1)
    if (form.tipo === 'threshold' && !/^\d{1,7}$/.test(form.threshold.trim())) return fail(t.invalidThreshold, 2)
    if (isPattern) {
      try {
        const r = await validatePattern(form.patron)
        if (!r.valid) return fail(t.invalidPattern(r.error ?? ''), 2)
      } catch {
        return fail(t.saveError, 2)
      }
    }
    const body: Rule = {
      ...rule,
      id: form.id.trim(),
      enabled: form.enabled,
      categoria: form.categoria,
      subcategoria: form.subcategoria,
      criticidad: form.criticidad,
      descripcion: form.descripcion,
      impacto: form.impacto,
      recomendacion: form.recomendacion,
      confianza: form.confianza,
      requiere_validacion_manual: form.manual,
      motivo_validacion: form.manual ? form.motivo : '',
      condicion: buildCondition(form),
    }
    delete body._origin
    delete body.modified
    save.mutate({ rule: body, isNew }, { onSuccess: onSaved, onError: (e) => setError(e.message || t.saveError) })
  }

  // Solo se muestra el resultado si corresponde al patrón actual.
  const shownPattern = isPattern && form.patron && pattern?.forPattern === form.patron ? pattern : null
  const ops = OPS_BY_TYPE[form.tipo]
  const opDesc = ops?.find((o) => o.value === form.operator)?.desc
  const title = isNew ? t.newTitle : t.editTitle

  return createPortal(
    <div className="fixed inset-0 z-20 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="flex max-h-full w-full max-w-3xl flex-col gap-3 overflow-auto rounded-xl p-5 glass-strong na-dialog-in"
      >
        <h2 className="text-[15px] font-semibold">{title}</h2>
        <div role="tablist" className="flex gap-1 border-b border-border">
          {t.tabs.map((label, i) => (
            <button
              key={label}
              type="button"
              role="tab"
              aria-selected={step === i}
              onClick={() => setStep(i)}
              className={`focus-ring px-3 py-1 text-sm ${step === i ? 'border-b-2 border-accent font-semibold text-accent' : 'text-text-muted'}`}
            >
              {label}
            </button>
          ))}
        </div>

        <div role="tabpanel" className="flex min-h-64 flex-col gap-3">
          {step === 0 && (
            <fieldset className="flex flex-col gap-3">
              <legend className="mb-1 font-medium">{t.idGroup}</legend>
              <div className="flex items-end gap-2">
                <div className="flex-1">
                  <Field label={t.id} tip={t.idTooltip}>
                    <input
                      value={form.id}
                      disabled={!isNew}
                      placeholder={t.idPlaceholder}
                      onChange={(e) => set('id', e.target.value)}
                      className={INPUT}
                    />
                  </Field>
                </div>
                {isNew && (
                  <button
                    type="button"
                    title={t.generateIdTooltip}
                    onClick={generateId}
                    className="btn-primary focus-ring px-3 py-1 text-sm"
                  >
                    {t.generateId}
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2 text-sm">
                <span className="font-medium">{t.state}</span>
                <label className="flex items-center gap-1">
                  <input type="checkbox" className="focus-ring" checked={form.enabled} onChange={(e) => set('enabled', e.target.checked)} />
                  {t.active}
                </label>
              </div>
              <Field label={t.category}>
                <select value={form.categoria} onChange={(e) => set('categoria', e.target.value)} className={INPUT}>
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {valueLabel('categoria', c, lang)}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={t.subcategory}>
                <input
                  value={form.subcategoria}
                  placeholder={t.subcategoryPlaceholder}
                  onChange={(e) => set('subcategoria', e.target.value)}
                  className={INPUT}
                />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label={t.criticality} tip={t.criticalityTooltip}>
                  <select value={form.criticidad} onChange={(e) => set('criticidad', e.target.value)} className={INPUT}>
                    {LEVELS.map((c) => (
                      <option key={c} value={c}>
                        {valueLabel('criticidad', c, lang)}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label={t.confidence} tip={t.confidenceTooltip}>
                  <select value={form.confianza} onChange={(e) => set('confianza', e.target.value)} className={INPUT}>
                    {LEVELS.map((c) => (
                      <option key={c} value={c}>
                        {valueLabel('confianza', c, lang)}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
            </fieldset>
          )}

          {step === 1 && (
            <>
              <fieldset className="flex flex-col gap-3">
                <legend className="mb-1 font-medium">{t.docGroup}</legend>
                <Field label={t.description}>
                  <input value={form.descripcion} placeholder={t.descriptionPlaceholder} onChange={(e) => set('descripcion', e.target.value)} className={INPUT} />
                </Field>
                <Field label={t.impact}>
                  <textarea value={form.impacto} placeholder={t.impactPlaceholder} rows={2} onChange={(e) => set('impacto', e.target.value)} className={INPUT} />
                </Field>
                <Field label={t.recommendation}>
                  <textarea value={form.recomendacion} placeholder={t.recommendationPlaceholder} rows={2} onChange={(e) => set('recomendacion', e.target.value)} className={INPUT} />
                </Field>
              </fieldset>
              <fieldset className="flex flex-col gap-3">
                <legend className="mb-1 font-medium">{t.manualGroup}</legend>
                <label className="flex items-center gap-2 text-sm" title={t.manualTooltip}>
                  <input type="checkbox" className="focus-ring" checked={form.manual} onChange={(e) => set('manual', e.target.checked)} />
                  {t.manual}
                </label>
                {form.manual && (
                  <Field label={t.reason}>
                    <input value={form.motivo} placeholder={t.reasonPlaceholder} onChange={(e) => set('motivo', e.target.value)} className={INPUT} />
                  </Field>
                )}
              </fieldset>
            </>
          )}

          {step === 2 && (
            <fieldset className="flex flex-col gap-3">
              <legend className="mb-1 font-medium">{t.condGroup}</legend>
              <Field label={t.condType}>
                <select
                  value={form.tipo}
                  onChange={(e) => changeType(e.target.value as CondType)}
                  className={INPUT}
                >
                  {COND_TYPES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </Field>
              <p className="rounded-lg border border-border bg-black/30 p-2 text-xs whitespace-pre-line">{COND_DESCS[form.tipo]}</p>

              {isPattern && (
                <>
                  <Field label={t.command}>
                    <input
                      list="rule-commands"
                      value={form.comando}
                      onChange={(e) => set('comando', e.target.value)}
                      className={INPUT}
                    />
                    <datalist id="rule-commands">
                      {(COMMANDS_BY_CATEGORY[form.categoria] ?? []).map((c) => (
                        <option key={c} value={c} />
                      ))}
                    </datalist>
                  </Field>
                  <Field label={t.pattern}>
                    <input
                      value={form.patron}
                      placeholder={t.patternPlaceholder}
                      onChange={(e) => set('patron', e.target.value)}
                      className={`${INPUT} font-mono`}
                    />
                  </Field>
                  {shownPattern && (
                    <p className="text-sm" style={{ color: shownPattern.valid ? OK : CRIT.Alta }}>
                      {shownPattern.valid ? t.patternOk : t.patternBad(shownPattern.error ?? '')}
                    </p>
                  )}
                  <p className="text-xs text-text-muted">{t.patternTip}</p>
                </>
              )}

              {form.tipo === 'parsed_field' && (
                <>
                  <Field label={t.section}>
                    <input value={form.section} placeholder={t.sectionParsedPlaceholder} onChange={(e) => set('section', e.target.value)} className={INPUT} />
                  </Field>
                  <Field label={t.field}>
                    <input value={form.field} placeholder={t.fieldParsedPlaceholder} onChange={(e) => set('field', e.target.value)} className={INPUT} />
                  </Field>
                </>
              )}
              {form.tipo === 'threshold' && (
                <>
                  <Field label={t.section}>
                    <input value={form.section} placeholder={t.sectionThresholdPlaceholder} onChange={(e) => set('section', e.target.value)} className={INPUT} />
                  </Field>
                  <Field label={t.field}>
                    <input value={form.field} placeholder={t.fieldThresholdPlaceholder} onChange={(e) => set('field', e.target.value)} className={INPUT} />
                  </Field>
                </>
              )}
              {form.tipo === 'comparison' && (
                <>
                  <Field label={t.section}>
                    <input value={form.section} placeholder={t.sectionComparisonPlaceholder} onChange={(e) => set('section', e.target.value)} className={INPUT} />
                  </Field>
                  <Field label={t.fieldA}>
                    <input value={form.field_a} placeholder={t.fieldAPlaceholder} onChange={(e) => set('field_a', e.target.value)} className={INPUT} />
                  </Field>
                  <Field label={t.fieldB}>
                    <input value={form.field_b} placeholder={t.fieldBPlaceholder} onChange={(e) => set('field_b', e.target.value)} className={INPUT} />
                  </Field>
                </>
              )}
              {ops && (
                <Field label={t.operator}>
                  <select value={form.operator} onChange={(e) => set('operator', e.target.value)} className={INPUT}>
                    {ops.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </Field>
              )}
              {opDesc && <p className="rounded-lg border border-border bg-black/30 p-2 text-xs whitespace-pre-line">{opDesc}</p>}
              {form.tipo === 'parsed_field' && (
                <Field label={t.value}>
                  <input value={form.value} placeholder={t.valuePlaceholder} onChange={(e) => set('value', e.target.value)} className={INPUT} />
                </Field>
              )}
              {form.tipo === 'threshold' && (
                <Field label={t.threshold}>
                  <input
                    type="number"
                    min={0}
                    max={9999999}
                    value={form.threshold}
                    onChange={(e) => set('threshold', e.target.value)}
                    className={INPUT}
                  />
                </Field>
              )}
            </fieldset>
          )}
        </div>

        {error && (
          <p role="alert" className="text-sm whitespace-pre-line text-crit-alta">
            {error}
          </p>
        )}
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs text-text-muted">{t.hint}</span>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="btn-secondary focus-ring px-3 py-1 text-sm">
              {t.cancel}
            </button>
            <button
              type="button"
              disabled={save.isPending}
              onClick={submit}
              className="btn-primary focus-ring px-3 py-1 text-sm disabled:opacity-60"
            >
              {t.save.trim()}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  )
}
