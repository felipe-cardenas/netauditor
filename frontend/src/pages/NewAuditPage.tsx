import { useEffect, useRef, useState, type DragEvent, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { ApiError, api } from '../api/client'
import { isTerminal, useCreateAudit, useJob } from '../api/hooks'
import type { Dict } from '../i18n/en'
import { useT } from '../i18n/LanguageProvider'
import { ClientCombobox, type ClientValue } from '../ui/ClientCombobox'

const inputCls = 'field w-full'

/** Umbrales de progreso que emite el runner del backend al terminar cada etapa. */
export const STAGE_THRESHOLDS = [5, 15, 40, 55, 70, 85, 100] as const

/** Índice de la última etapa alcanzada (-1 si aún no se alcanzó ninguna). */
export function stageIndex(progress: number): number {
  let idx = -1
  STAGE_THRESHOLDS.forEach((th, i) => {
    if (progress >= th) idx = i
  })
  return idx
}

type StageState = 'done' | 'current' | 'pending' | 'stopped'
const STATE_ICON: Record<StageState, string> = { done: '✓', current: '●', pending: '○', stopped: '✗' }

function submitErrorMessage(err: unknown, t: Dict['newAudit']): string {
  if (err instanceof ApiError) {
    if (err.status === 413) return t.errors.tooLarge
    if (err.status === 422) return t.errors.invalid
  }
  return t.errors.generic
}

export function NewAuditPage() {
  const dict = useT()
  const t = dict.newAudit
  const navigate = useNavigate()
  const create = useCreateAudit()
  const [nombre, setNombre] = useState('')
  const [cliente, setCliente] = useState<ClientValue>(null)
  const [clientePending, setClientePending] = useState(false)
  const [clienteSeen, setClienteSeen] = useState(false)
  const [descripcion, setDescripcion] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [dragging, setDragging] = useState(false)
  const [errors, setErrors] = useState<{ nombre?: string; zip?: string }>({})
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [jobId, setJobId] = useState<string | null>(null)
  const job = useJob(jobId)
  const fileInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (job?.status === 'done' && job.audit_id != null) navigate(`/audits/${job.audit_id}/summary`, { replace: true })
  }, [job, navigate])

  const busy = create.isPending || (jobId !== null && !(job && isTerminal(job.status)))

  function validate() {
    const next: { nombre?: string; zip?: string } = {}
    const name = nombre.trim()
    if (name.length < 1) next.nombre = t.errors.nombreRequired
    else if (name.length > 120) next.nombre = t.errors.nombreTooLong
    if (!file) next.zip = t.errors.zipRequired
    else if (!file.name.toLowerCase().endsWith('.zip')) next.zip = t.errors.zipInvalid
    setErrors(next)
    return Object.keys(next).length === 0
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setSubmitError(null)
    setJobId(null)
    const valid = validate()
    if (clientePending) setClienteSeen(true)
    if (!valid || !file || clientePending) return
    const form = new FormData()
    form.append('nombre', nombre.trim())
    if (cliente && 'client_id' in cliente) form.append('client_id', String(cliente.client_id))
    else if (cliente) form.append('cliente', cliente.nuevo)
    form.append('descripcion', descripcion)
    form.append('file', file)
    try {
      const { job_id } = await create.mutateAsync(form)
      setJobId(job_id)
    } catch (err) {
      setSubmitError(submitErrorMessage(err, t))
    }
  }

  function onDrop(e: DragEvent) {
    e.preventDefault()
    setDragging(false)
    const dropped = e.dataTransfer.files[0]
    if (dropped) pickFile(dropped)
  }

  // Solo se aceptan .zip (igual que el widget de escritorio); otro archivo se rechaza sin reemplazar el actual.
  function pickFile(f: File | null) {
    if (f && !f.name.toLowerCase().endsWith('.zip')) {
      setErrors((prev) => ({ ...prev, zip: t.errors.zipInvalid }))
      return
    }
    setErrors((prev) => ({ ...prev, zip: undefined }))
    setFile(f)
  }

  async function cancelJob() {
    if (jobId) await api.POST('/api/jobs/{job_id}/cancel', { params: { path: { job_id: jobId } } })
  }

  const failure =
    submitError ??
    (job?.status === 'error' ? job.error || t.errors.jobFailed : null)

  const cancelled =
    job?.status === 'cancelled'
      ? t.errors.cancelled
      : job?.status === 'done' && job.audit_id == null
        ? t.doneNoAudit
        : null

  // Etapa en curso = la siguiente a la última alcanzada; si el job se detuvo, esa es donde paró.
  const reached = job ? stageIndex(job.progress) : -1
  const stopped = job?.status === 'error' || job?.status === 'cancelled'
  const finished = job?.status === 'done'
  function stageState(i: number): StageState {
    if (finished || i <= reached) return 'done'
    if (i === reached + 1) return stopped ? 'stopped' : 'current'
    return 'pending'
  }
  const currentLabel = job && !finished && !stopped && reached + 1 < t.stages.length ? t.stages[reached + 1] : null

  return (
    <section className="mx-auto max-w-2xl">
      <h1 className="mb-4 text-xl font-semibold">{t.title}</h1>
      <h2 className="mb-2 text-[15px] font-semibold">{t.group}</h2>
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        <div>
          <label htmlFor="na-nombre" className="mb-1 block text-sm font-medium">
            {t.nombre}
          </label>
          <input id="na-nombre" className={inputCls} placeholder={t.nombrePlaceholder} value={nombre} onChange={(e) => setNombre(e.target.value)} disabled={busy} />
          {errors.nombre && <p className="mt-1 text-sm text-crit-alta">{errors.nombre}</p>}
        </div>
        <div>
          <label htmlFor="na-cliente" className="mb-1 block text-sm font-medium">
            {t.cliente}
          </label>
          <ClientCombobox
            id="na-cliente"
            value={cliente}
            onChange={setCliente}
            disabled={busy}
            invalid={clientePending && clienteSeen}
            describedBy={clientePending && clienteSeen ? 'na-cliente-err' : undefined}
            onPendingChange={setClientePending}
            onBlur={() => setClienteSeen(true)}
          />
          {clientePending && clienteSeen && (
            <p id="na-cliente-err" className="mt-1 text-sm text-crit-alta">
              {dict.clients.pick}
            </p>
          )}
        </div>
        <div>
          <label htmlFor="na-descripcion" className="mb-1 block text-sm font-medium">
            {t.descripcion}
          </label>
          <textarea id="na-descripcion" className={inputCls} rows={3} placeholder={t.descripcionPlaceholder} value={descripcion} onChange={(e) => setDescripcion(e.target.value)} disabled={busy} />
        </div>
        <div
          onDragOver={(e) => {
            e.preventDefault()
            setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          className={`rounded-xl border-2 border-dashed p-4 text-center transition-colors duration-200 ${dragging ? 'border-accent bg-accent/10' : 'border-border'}`}
        >
          <p className="text-sm font-medium">{t.dropTitle}</p>
          <p className="my-2 whitespace-pre-line text-sm text-text-muted">{t.dropHint}</p>
          <button
            type="button"
            onClick={() => fileInput.current?.click()}
            disabled={busy}
            className="btn-secondary"
          >
            {t.selectZip}
          </button>
          <p className="mt-2 text-sm">{file ? t.fileLabel(file.name) : t.noFile}</p>
          <input
            id="na-zip"
            ref={fileInput}
            type="file"
            accept=".zip,application/zip"
            aria-label={t.zip}
            onChange={(e) => pickFile(e.target.files?.[0] ?? null)}
            disabled={busy}
            className="hidden"
          />
          {errors.zip && <p className="mt-1 text-sm text-crit-alta">{errors.zip}</p>}
        </div>
        <button
          type="submit"
          disabled={busy}
          className="btn-primary"
        >
          {create.isPending ? t.submitting : t.submit}
        </button>
      </form>

      <Link to="/settings" className="focus-ring mt-3 inline-block text-sm text-accent hover:underline">
        {t.configLink}
      </Link>

      {(failure || cancelled) && (
        <p role="alert" className="glass-panel mt-4 p-3 text-crit-alta">
          {failure ?? cancelled}
        </p>
      )}

      {/* Siempre montada (vacía sin job) para que el primer anuncio no se pierda */}
      <p data-testid="stage-live" aria-live="polite" className="sr-only">
        {currentLabel}
      </p>

      {job && (
        <div className="mt-6">
          <div className="mb-1 flex justify-between text-sm">
            <span>{currentLabel ?? t.progress}</span>
            <span className="tabular-nums">{job.progress}%</span>
          </div>
          <div
            role="progressbar"
            aria-label={t.progress}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={job.progress}
            className="h-3 w-full overflow-hidden rounded bg-border"
          >
            <div className="h-full bg-accent transition-all" style={{ width: `${job.progress}%` }} />
          </div>
          <ol aria-label={t.stagesLabel} className="mt-3 space-y-1">
            {t.stages.map((label, i) => {
              const state = stageState(i)
              return (
                <li
                  key={label}
                  aria-current={state === 'current' ? 'step' : undefined}
                  className={`flex items-center gap-2 text-sm ${state === 'pending' ? 'text-text-muted' : ''} ${state === 'stopped' ? 'text-crit-alta' : ''}`}
                >
                  <span aria-hidden="true" className="w-4 text-center">
                    {STATE_ICON[state]}
                  </span>
                  <span className="font-medium">{label}</span>
                  <span className="text-xs text-text-muted">{t.stageState[state]}</span>
                </li>
              )
            })}
          </ol>
          {(job.status === 'running' || job.status === 'queued') && (
            <button type="button" onClick={cancelJob} className="btn-secondary mt-3">
              {t.cancel}
            </button>
          )}
          {job.log && job.log.length > 0 && (
            <details className="mt-3">
              <summary className="focus-ring min-h-6 cursor-pointer py-1 text-sm">{t.logSummary}</summary>
              <ul aria-label={t.log} className="mt-2 max-h-48 overflow-auto glass-panel p-2 font-mono text-xs">
                {job.log.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
    </section>
  )
}
