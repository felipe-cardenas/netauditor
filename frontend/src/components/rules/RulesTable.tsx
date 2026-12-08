import { useRef, useState } from 'react'
import { fetchRulesTemplate, useImportRules, useResetRules, useRules, useSetRulesEnabled, type Rule } from '../../api/hooks'
import { valueLabel } from '../../i18n/labels'
import { useLang, useT } from '../../i18n/LanguageProvider'
import { CATEGORIES, LEVELS } from '../../i18n/rules'
import { ConfirmDialog } from '../../ui/ConfirmDialog'
import { SeverityBadge } from '../../ui/SeverityBadge'
import { RuleEditor } from './RuleEditor'

const INPUT = 'field text-sm'
const BTN = 'btn-secondary focus-ring px-3 py-1 text-sm'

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

export function RulesTable() {
  const dict = useT()
  const { lang } = useLang()
  const t = dict.config.rules
  const { data, isLoading, isError } = useRules()
  const setEnabled = useSetRulesEnabled()
  const reset = useResetRules()
  const importer = useImportRules()
  const [category, setCategory] = useState('')
  const [level, setLevel] = useState('')
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState<Rule | 'new' | null>(null)
  const [importResult, setImportResult] = useState<{ count: number; errors: string[] } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [confirmRestore, setConfirmRestore] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)

  if (isError) return <p role="alert">{t.loadError}</p>
  if (isLoading || !data) return <p role="status">{dict.app.loading}</p>

  const needle = search.trim().toLowerCase()
  const rows = data.filter(
    (r) =>
      (!category || r.categoria === category) &&
      (!level || r.criticidad === level) &&
      (!needle || r.id.toLowerCase().includes(needle) || r.descripcion.toLowerCase().includes(needle)),
  )

  const toggle = (rule: Rule, enabled: boolean) => {
    setError(null)
    setEnabled.mutate({ ids: [rule.id], enabled }, { onError: (e) => setError(`${t.toggleFailed} ${e.message}`) })
  }

  const exportTemplate = async () => {
    setError(null)
    try {
      downloadBlob(await fetchRulesTemplate(), t.templateFile)
    } catch {
      setError(t.exportFailed)
    }
  }

  const importFile = (file: File | undefined) => {
    if (!file) return
    setError(null)
    setImportResult(null)
    importer.mutate(file, {
      onSuccess: (r) => setImportResult(r),
      onError: (e) => setError(`${t.importFailed} ${e.message}`),
    })
    if (fileInput.current) fileInput.current.value = ''
  }

  const restore = () => {
    setConfirmRestore(false)
    setError(null)
    reset.mutate(undefined, { onError: () => setError(t.restoreFailed) })
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-1 text-sm">
          {t.category}
          <select value={category} onChange={(e) => setCategory(e.target.value)} className={INPUT}>
            <option value="">{t.all}</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {valueLabel('categoria', c, lang)}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-1 text-sm">
          {t.criticality}
          <select value={level} onChange={(e) => setLevel(e.target.value)} className={INPUT}>
            <option value="">{t.all}</option>
            {LEVELS.map((c) => (
              <option key={c} value={c}>
                {valueLabel('criticidad', c, lang)}
              </option>
            ))}
          </select>
        </label>
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t.searchPlaceholder}
          aria-label={t.searchPlaceholder}
          className={`${INPUT} w-72`}
        />
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={BTN} onClick={() => setEditing('new')}>
          {t.newRule}
        </button>
        <button type="button" className={BTN} onClick={exportTemplate}>
          {t.exportTemplate}
        </button>
        <button type="button" className={BTN} onClick={() => fileInput.current?.click()}>
          {t.importExcel}
        </button>
        <input
          ref={fileInput}
          type="file"
          accept=".xlsx"
          aria-label={t.importFileLabel}
          className="hidden"
          onChange={(e) => importFile(e.target.files?.[0])}
        />
        <button type="button" className={BTN} onClick={() => setConfirmRestore(true)}>
          {t.restore}
        </button>
        <ConfirmDialog
          open={confirmRestore}
          title={t.restoreTitle}
          body={t.restoreConfirm}
          confirmLabel={dict.ui.restore}
          danger
          onConfirm={restore}
          onCancel={() => setConfirmRestore(false)}
        />
      </div>
      {error && (
        <p role="alert" className="text-sm text-crit-alta">
          {error}
        </p>
      )}
      {importResult && (
        <div role="status" className="text-sm">
          <p>{t.imported(importResult.count)}</p>
          {importResult.errors.length > 0 && (
            <>
              <p>{t.importErrors(importResult.errors.length)}</p>
              <ul className="list-disc pl-5">
                {importResult.errors.slice(0, 5).map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
      <div className="max-h-[520px] overflow-auto glass-panel">
        <table className="w-full border-collapse text-sm">
          <thead className="sticky top-0 bg-bg text-text-muted">
            <tr>
              {(['enabled', 'id', 'categoria', 'criticidad', 'descripcion', 'subcategoria', 'confianza', 'acciones'] as const).map((k) => (
                <th key={k} className="px-3 py-2 text-left font-medium">
                  {t.columns[k]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr
                key={r.id}
                title={t.rowTooltip(r.id)}
                onDoubleClick={() => setEditing(r)}
                className="border-b border-border"
              >
                <td className="px-3">
                  <input
                    type="checkbox"
                    className="focus-ring"
                    checked={r.enabled !== false}
                    title={t.enableTooltip}
                    aria-label={t.enableLabel(r.id)}
                    onChange={(e) => toggle(r, e.target.checked)}
                  />
                </td>
                <td className="px-3 font-mono whitespace-nowrap">
                  {r.id}
                  {r.modified && (
                    <span aria-label={t.modifiedLabel(r.id)} title={t.modified} className="ml-1 text-crit-media">
                      ●
                    </span>
                  )}
                </td>
                <td className="px-3">{valueLabel('categoria', r.categoria, lang)}</td>
                <td className="px-3">
                  <SeverityBadge value={r.criticidad} />
                </td>
                <td className="max-w-[26rem] px-3 py-1">
                  <span className="line-clamp-2">{r.descripcion}</span>
                </td>
                <td className="px-3">{r.subcategoria}</td>
                <td className="px-3">{valueLabel('confianza', r.confianza ?? '', lang)}</td>
                <td className="px-3 whitespace-nowrap">
                  <button type="button" aria-label={t.editLabel(r.id)} className="focus-ring text-accent hover:underline" onClick={() => setEditing(r)}>
                    {t.edit}
                  </button>
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={8} className="px-3 py-4 text-center text-text-muted">
                  {t.empty}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {editing && (
        <RuleEditor
          rule={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => setEditing(null)}
        />
      )}
    </div>
  )
}
