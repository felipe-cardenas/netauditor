import { useState } from 'react'
import { useParams } from 'react-router'
import { ApiError } from '../api/client'
import { fetchExport, useAuditProfile, type ExportFormat } from '../api/hooks'
import { useT } from '../i18n/LanguageProvider'
import { CRIT, OK } from '../ui/colors'

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

export function ExportPage() {
  const dict = useT()
  const t = dict.exportPage
  const auditId = Number(useParams().id)
  const profile = useAuditProfile()
  // Valor inicial: la preferencia guardada en la configuración (true mientras carga o si falla).
  const [choice, setChoice] = useState<boolean | null>(null)
  const anonymize = choice ?? profile.data?.analysis.redact_sensitive ?? true
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function run(fmt: ExportFormat) {
    setBusy(true)
    setStatus(null)
    setError(null)
    try {
      const { blob, filename } = await fetchExport(auditId, fmt, anonymize)
      const name = filename ?? t.fallbackNames[fmt]
      downloadBlob(blob, name)
      setStatus(`${t.done[fmt]}: ${name}`)
    } catch (e) {
      const msg = e instanceof ApiError ? dict.compare.httpStatus(e.status) : e instanceof Error ? e.message : String(e)
      setError(t.error(t.errorKind[fmt], msg))
    } finally {
      setBusy(false)
    }
  }

  const cards: { key: 'client' | 'data' | 'ai'; formats: ExportFormat[] }[] = [
    { key: 'client', formats: ['xlsx'] },
    { key: 'data', formats: ['json'] },
    { key: 'ai', formats: ['md', 'zip'] },
  ]

  return (
    <section className="flex max-w-3xl flex-col gap-4">
      <h2 className="text-xl font-semibold">{t.title}</h2>
      {cards.map(({ key, formats }) => (
        <div key={key} role="group" aria-labelledby={`deliv-${key}`} className="glass-panel flex flex-col gap-3 p-4">
          <h3 id={`deliv-${key}`} className="text-[15px] font-semibold">
            {t.cards[key].title}
          </h3>
          <p className="text-sm text-text-muted">{t.cards[key].description}</p>
          <div className="flex flex-wrap gap-2">
            {formats.map((fmt) => (
              <button
                key={fmt}
                type="button"
                disabled={busy}
                onClick={() => void run(fmt)}
                className={`${fmt === 'xlsx' ? 'btn-primary' : 'btn-secondary'} focus-ring px-4 py-2 text-left disabled:opacity-50`}
              >
                {t.buttons[fmt]}
              </button>
            ))}
          </div>
        </div>
      ))}
      <div role="group" aria-labelledby="deliv-privacy" className="glass-panel flex flex-col gap-3 p-4">
        <h3 id="deliv-privacy" className="text-[15px] font-semibold">
          {t.privacy.title}
        </h3>
        <label className="flex items-center gap-2">
          <input type="checkbox" className="focus-ring" checked={anonymize} onChange={(e) => setChoice(e.target.checked)} />
          {t.anonymize}
        </label>
        <p className="text-sm text-text-muted">{t.privacy.intro}</p>
        <ul className="list-disc pl-5 text-sm text-text-muted">
          {t.privacy.items.map((it) => (
            <li key={it}>{it}</li>
          ))}
        </ul>
        <p className="text-sm text-text-muted">{t.privacy.notRedacted}</p>
        <p className="text-sm text-text-muted">{t.privacy.triageNotes}</p>
        <p className="text-sm text-text-muted">{t.privacy.scope}</p>
      </div>
      {status && (
        <p role="status" style={{ color: OK }}>
          {status}
        </p>
      )}
      {error && (
        <p role="alert" style={{ color: CRIT.Alta }}>
          {error}
        </p>
      )}
    </section>
  )
}
