import { useState } from 'react'
import {
  useAuditProfile,
  useModuleCommands,
  useResetProfile,
  useSaveProfile,
  type AuditProfile,
  type ModuleCommands,
} from '../api/hooks'
import { ConfirmDialog } from '../ui/ConfirmDialog'
import { useLang, useT } from '../i18n/LanguageProvider'
import type { Lang } from '../i18n/labels'

type RuleKey = keyof AuditProfile['rules']
type AnalysisKey = keyof AuditProfile['analysis']

const ANALYSIS_KEYS: AnalysisKey[] = ['redact_sensitive', 'skip_invalid_files', 'parse_tech_support']
/** Opciones guardadas en el perfil que el análisis todavía no aplica. */
const UNAVAILABLE: AnalysisKey[] = ['skip_invalid_files', 'parse_tech_support']
const GROUP = 'glass-panel p-4'

/** Comandos esperados: unión sin duplicados, módulos en el orden de la configuración. */
function expectedCommands(rules: AuditProfile['rules'], map: ModuleCommands, keys: readonly string[]) {
  const modules = keys.map((k) => k as RuleKey).filter((k) => rules[k])
  const commands: string[] = []
  for (const m of modules) for (const c of map[m] ?? []) if (!commands.includes(c)) commands.push(c)
  return { modules, commands }
}

function ParamsTab({ initial, moduleCommands }: { initial: AuditProfile; moduleCommands: ModuleCommands }) {
  const dict = useT()
  const t = dict.config
  const ui = dict.ui
  const [draft, setDraft] = useState<AuditProfile>(initial)
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(null)
  const [confirmRestore, setConfirmRestore] = useState(false)
  const save = useSaveProfile()
  const reset = useResetProfile()
  const { modules, commands } = expectedCommands(draft.rules, moduleCommands, t.modules.map((m) => m.key))

  const submit = () => {
    setNotice(null)
    save.mutate(
      { ...draft, coverage: { ...draft.coverage, expected_commands: commands } },
      {
        onSuccess: () => setNotice({ text: t.saved, error: false }),
        onError: (e) => setNotice({ text: `${t.saveError} ${e.message}`, error: true }),
      },
    )
  }

  const restore = () => {
    setConfirmRestore(false)
    setNotice(null)
    reset.mutate(undefined, {
      onSuccess: (p) => setDraft(p),
      onError: () => setNotice({ text: t.resetError, error: true }),
    })
  }

  return (
    <div className="flex flex-col gap-4">
      <fieldset className={GROUP}>
        <legend className="px-1 font-medium">{t.modulesGroup}</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {t.modules.map((m) => (
            <label key={m.key} title={m.tip} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="focus-ring"
                checked={draft.rules[m.key as RuleKey]}
                onChange={(e) => setDraft({ ...draft, rules: { ...draft.rules, [m.key]: e.target.checked } })}
              />
              {m.label}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className={GROUP}>
        <legend className="px-1 font-medium">{t.analysisGroup}</legend>
        <div className="flex flex-col gap-2">
          {ANALYSIS_KEYS.map((k) => {
            const spec: { label: string; tip?: string } = t.analysis[k]
            // Opciones que el análisis aún no aplica: se muestran deshabilitadas.
            const off = UNAVAILABLE.includes(k)
            return (
              <label key={k} title={spec.tip} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="focus-ring"
                  checked={draft.analysis[k]}
                  disabled={off}
                  onChange={(e) => setDraft({ ...draft, analysis: { ...draft.analysis, [k]: e.target.checked } })}
                />
                {off ? `${spec.label} ${t.unavailable}` : spec.label}
              </label>
            )
          })}
        </div>
      </fieldset>
      <fieldset className={GROUP}>
        <legend className="px-1 font-medium">{t.coverageGroup}</legend>
        <p className="mb-2 text-xs text-text-muted">{t.coverageNote}</p>
        <pre data-testid="commands-preview" className="rounded-lg border border-border bg-black/30 p-3 font-mono text-sm whitespace-pre-wrap">
          {modules.length === 0
            ? t.noModules
            : [t.selectedModules(modules.length, modules.join(', ')), '', t.expectedCommands(commands.length), ...commands.map((c) => `- ${c}`)].join('\n')}
        </pre>
      </fieldset>
      {notice && (
        <p role={notice.error ? 'alert' : 'status'} className={notice.error ? 'text-sm text-crit-alta' : 'text-sm text-ok'}>
          {notice.text}
        </p>
      )}
      <div className="flex gap-2">
        <button type="button" onClick={() => setConfirmRestore(true)} className="btn-danger focus-ring mr-auto px-3 py-1 text-sm">
          {t.restoreDefaults}
        </button>
        <ConfirmDialog
          open={confirmRestore}
          title={t.restoreTitle}
          body={t.restoreConfirm}
          confirmLabel={ui.restore}
          danger
          onConfirm={restore}
          onCancel={() => setConfirmRestore(false)}
        />
        <button type="button" onClick={() => { setDraft(initial); setNotice(null) }} className="btn-secondary focus-ring px-3 py-1 text-sm">
          {t.cancel}
        </button>
        <button type="button" onClick={submit} disabled={save.isPending} className="btn-primary focus-ring px-3 py-1 text-sm disabled:opacity-60">
          {t.save}
        </button>
      </div>
    </div>
  )
}

const LANGUAGES: { value: Lang; label: string }[] = [
  { value: 'es', label: 'Español' },
  { value: 'en', label: 'English' },
]

/** Selector de idioma: control segmentado accesible (los nombres de idioma no se traducen). */
function LanguageSelector() {
  const t = useT().config
  const { lang, setLang } = useLang()
  const move = (e: React.KeyboardEvent, delta: number) => {
    e.preventDefault()
    const i = LANGUAGES.findIndex((l) => l.value === lang)
    const next = LANGUAGES[(i + delta + LANGUAGES.length) % LANGUAGES.length]
    setLang(next.value)
    ;(e.currentTarget.parentElement?.querySelector(`[data-lang="${next.value}"]`) as HTMLElement | null)?.focus()
  }
  return (
    <section className="glass-panel flex flex-wrap items-center justify-between gap-3 p-4">
      <h2 id="language-title" className="text-[15px] font-semibold">
        {t.language}
      </h2>
      <div role="radiogroup" aria-labelledby="language-title" className="inline-flex glass-panel overflow-hidden text-sm">
        {LANGUAGES.map((l) => (
          <button
            key={l.value}
            type="button"
            role="radio"
            data-lang={l.value}
            aria-checked={lang === l.value}
            tabIndex={lang === l.value ? 0 : -1}
            onClick={() => setLang(l.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight' || e.key === 'ArrowDown') move(e, 1)
              else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') move(e, -1)
            }}
            className={
              'focus-ring px-3 py-1 ' + (lang === l.value ? 'bg-accent text-btn-primary-text' : 'text-text-muted hover:text-text')
            }
          >
            {l.label}
          </button>
        ))}
      </div>
    </section>
  )
}

export function SettingsPage() {
  const dict = useT()
  const t = dict.config
  const s = dict.settings
  const profile = useAuditProfile()
  const commands = useModuleCommands()

  return (
    <section className="mx-auto flex max-w-4xl flex-col gap-4">
      <h1 className="text-xl font-semibold">{s.title}</h1>
      <h2 className="text-lg font-semibold">{s.preferences}</h2>
      <LanguageSelector />
      <h2 className="text-lg font-semibold">{s.profile}</h2>
      <p className="-mt-2 text-sm text-text-muted">{t.title}</p>
      {profile.isError || commands.isError ? (
        <p role="alert">{t.loadError}</p>
      ) : profile.data && commands.data ? (
        <ParamsTab initial={profile.data} moduleCommands={commands.data} />
      ) : (
        <p role="status">{dict.app.loading}</p>
      )}
    </section>
  )
}
