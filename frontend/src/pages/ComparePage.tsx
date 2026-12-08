import { useId, useRef, useState, type KeyboardEvent } from 'react'
import { useSearchParams } from 'react-router'
import { fetchCompareXlsx, useAudits, useClients, useCompare } from '../api/hooks'
import type { components } from '../api/client'
import { formatDate, valueLabel } from '../i18n/labels'
import { useLang, useT } from '../i18n/LanguageProvider'
import { CRIT, OK, TOKENS } from '../ui/colors'
import { KpiCard } from '../ui/KpiCard'
import { SeverityBadge } from '../ui/SeverityBadge'
import { TriageBadge } from '../ui/TriageBadge'

type Finding = components['schemas']['FindingOut']
type Comparison = components['schemas']['CompareOut']

function parseId(v: string | null): number | null {
  if (v === null || !/^\d+$/.test(v)) return null
  return Number(v)
}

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

function diffCell(d: number) {
  const color = d > 0 ? CRIT.Alta : d < 0 ? OK : TOKENS.textMuted
  return (
    <span style={{ color }} className="font-semibold tabular-nums">
      {d > 0 ? `+${d}` : String(d)}
    </span>
  )
}

const TH = 'border-b border-border px-2 py-1 text-left text-text-muted'
const TD = 'px-2 py-1'
const SEV_ORDER: Record<string, number> = { Alta: 0, Media: 1, Baja: 2 }

interface RuleGroup {
  regla: string
  hallazgo: string
  criticidad: string
  hosts: string[]
  /** Estados marcados presentes en el grupo (y si alguno es heredado). */
  triage: Map<string, { heredado: boolean; origen?: string | null }>
}

/** Agrupa hallazgos por regla: severidad más alta primero, luego más equipos afectados. */
function groupByRule(findings: Finding[]): RuleGroup[] {
  const map = new Map<string, RuleGroup>()
  for (const f of findings) {
    let g = map.get(f.regla_id)
    if (!g) {
      g = { regla: f.regla_id, hallazgo: f.hallazgo, criticidad: f.criticidad, hosts: [f.hostname], triage: new Map() }
      map.set(f.regla_id, g)
    } else if (!g.hosts.includes(f.hostname)) g.hosts.push(f.hostname)
    const key = f.estado ?? 'abierto'
    const prev = g.triage.get(key)
    if (!prev || (f.heredado && !prev.heredado)) g.triage.set(key, { heredado: f.heredado ?? false, origen: f.origen_audit_nombre })
  }
  return [...map.values()].sort(
    (x, y) => (SEV_ORDER[x.criticidad] ?? 9) - (SEV_ORDER[y.criticidad] ?? 9) || y.hosts.length - x.hosts.length || x.regla.localeCompare(y.regla),
  )
}

function RuleTable({ findings }: { findings: Finding[] }) {
  const t = useT().compare
  const groups = groupByRule(findings)
  if (groups.length === 0) return <p className="text-sm text-text-muted">{t.none}</p>
  return (
    <table className="w-full text-sm">
      <thead>
        <tr>
          <th className={TH}>{t.cols.regla}</th>
          <th className={TH}>{t.cols.hallazgo}</th>
          <th className={TH}>{t.cols.criticidad}</th>
          <th className={TH}>{t.cols.equipos}</th>
        </tr>
      </thead>
      <tbody>
        {groups.map((g) => (
          <tr key={g.regla}>
            <td className={`${TD} whitespace-nowrap`}>{g.regla}</td>
            <td className={TD}>
              <span className="flex flex-wrap items-center gap-2">
                {g.hallazgo}
                {[...g.triage].map(([estado, x]) => (
                  <TriageBadge key={estado} estado={estado} heredado={x.heredado} origen={x.origen} />
                ))}
              </span>
            </td>
            <td className={TD}>
              <SeverityBadge value={g.criticidad} />
            </td>
            <td className={`${TD} whitespace-nowrap tabular-nums`} title={g.hosts.join(', ')}>
              {t.hosts(g.hosts.length)}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

type TabKey = 'nuevos' | 'resueltos' | 'persistentes'
const TAB_KEYS: TabKey[] = ['nuevos', 'resueltos', 'persistentes']

/** Pestañas WAI-ARIA: flechas, Inicio y Fin; tabIndex itinerante. */
function FindingTabs({ data }: { data: Comparison }) {
  const t = useT().compare
  const [active, setActive] = useState<TabKey>('nuevos')
  const uid = useId()
  const refs = useRef<Array<HTMLButtonElement | null>>([])
  const lists: Record<TabKey, Finding[]> = { nuevos: data.findings_new, resueltos: data.findings_resolved, persistentes: data.findings_persistent }
  const go = (i: number) => {
    const n = (i + TAB_KEYS.length) % TAB_KEYS.length
    setActive(TAB_KEYS[n])
    refs.current[n]?.focus()
  }
  const onKey = (e: KeyboardEvent, i: number) => {
    if (e.key === 'ArrowRight') go(i + 1)
    else if (e.key === 'ArrowLeft') go(i - 1)
    else if (e.key === 'Home') go(0)
    else if (e.key === 'End') go(TAB_KEYS.length - 1)
    else return
    e.preventDefault()
  }
  return (
    <div>
      <div role="tablist" aria-label={t.tabsLabel} className="mb-3 flex gap-1 border-b border-border">
        {TAB_KEYS.map((k, i) => (
          <button
            key={k}
            ref={(el) => {
              refs.current[i] = el
            }}
            type="button"
            role="tab"
            id={`${uid}-tab-${k}`}
            aria-selected={active === k}
            aria-controls={`${uid}-panel-${k}`}
            tabIndex={active === k ? 0 : -1}
            onClick={() => setActive(k)}
            onKeyDown={(e) => onKey(e, i)}
            className="focus-ring min-h-6 px-3 py-1 text-sm"
            style={{
              color: active === k ? TOKENS.accent : TOKENS.textMuted,
              borderBottom: `2px solid ${active === k ? TOKENS.accent : 'transparent'}`,
            }}
          >
            {t.tabs[k](lists[k].length)}
          </button>
        ))}
      </div>
      {data.summary.falsos_positivos_excluidos > 0 && (
        <p className="mb-3 text-sm text-text-muted">{t.fpExcluded(data.summary.falsos_positivos_excluidos)}</p>
      )}
      <div role="tabpanel" id={`${uid}-panel-${active}`} aria-labelledby={`${uid}-tab-${active}`} tabIndex={0} className="focus-ring">
        <RuleTable findings={lists[active]} />
      </div>
    </div>
  )
}

function DeviceDetails({ title, items }: { title: string; items: string[] }) {
  const t = useT().compare
  return (
    <details className="glass-panel p-3">
      <summary className="focus-ring cursor-pointer text-sm font-semibold">{title}</summary>
      {items.length === 0 ? (
        <p className="mt-2 text-sm text-text-muted">{t.none}</p>
      ) : (
        <ul className="mt-2 list-disc pl-6 text-sm">
          {items.map((h) => (
            <li key={h}>{h}</li>
          ))}
        </ul>
      )}
    </details>
  )
}

/** KPI de delta por severidad: B − A con signo; icono/texto además del color. */
function DeltaCard({ criticidad, a, b }: { criticidad: string; a: number; b: number }) {
  const t = useT().compare
  const { lang } = useLang()
  const d = b - a
  const color = d > 0 ? CRIT.Alta : d < 0 ? OK : TOKENS.textMuted
  const icon = d > 0 ? '▲' : d < 0 ? '▼' : '='
  const word = d > 0 ? t.deltaUp : d < 0 ? t.deltaDown : t.deltaSame
  return (
    <div data-testid={`delta-${criticidad}`}>
      <KpiCard label={valueLabel('criticidad', criticidad, lang)} value={d > 0 ? `+${d}` : String(d)}>
        <span className="text-xs tabular-nums" style={{ color }}>
          <span aria-hidden="true">{icon}</span> {word} · {t.deltaRange(a, b)}
        </span>
      </KpiCard>
    </div>
  )
}

const ESTADOS = ['abierto', 'aceptado', 'falso_positivo', 'corregido'] as const

function Report({ data }: { data: Comparison }) {
  const dict = useT()
  const t = dict.compare
  const { lang } = useLang()
  const s = data.summary
  const categories = [...s.category_breakdown].sort(
    (x, y) => Math.max(y.audit_a_count, y.audit_b_count) - Math.max(x.audit_a_count, x.audit_b_count),
  )
  return (
    <div className="space-y-4" data-testid="compare-report">
      <p className="text-sm">{t.audits(t.auditName(data.audit_a.nombre, data.audit_a.cliente), t.auditName(data.audit_b.nombre, data.audit_b.cliente))}</p>
      <h2 className="text-[15px] font-semibold">{t.changes}</h2>
      <p className="text-sm">{t.totals(s.total_a, s.total_b, s.devices_a, s.devices_b)}</p>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {s.severity_breakdown.map((r) => (
          <DeltaCard key={r.criticidad} criticidad={r.criticidad} a={r.audit_a_count} b={r.audit_b_count} />
        ))}
      </div>
      <div role="group" aria-label={t.estadoRow} className="flex flex-wrap gap-2">
        {ESTADOS.map((e) => (
          <span
            key={e}
            data-testid={`estado-${e}`}
            className="rounded-full px-2 py-0.5 text-xs tabular-nums"
            style={{ color: TOKENS.textMuted, border: `1px solid ${TOKENS.borderStrong}`, backgroundColor: TOKENS.surfaceRaised }}
          >
            {dict.findings.triage.states[e]} {s.estado_b[e] ?? 0}
          </span>
        ))}
      </div>
      <FindingTabs data={data} />
      <div>
        <h2 className="mb-1 text-[15px] font-semibold">{t.byCategory}</h2>
        <table className="text-sm">
          <thead>
            <tr>
              <th className={TH}>{t.cols.categoria}</th>
              <th className={TH}>{t.cols.a}</th>
              <th className={TH}>{t.cols.b}</th>
              <th className={TH}>{t.cols.diffShort}</th>
            </tr>
          </thead>
          <tbody>
            {categories.map((r) => (
              <tr key={r.categoria}>
                <td className={TD}>{valueLabel('categoria', r.categoria, lang)}</td>
                <td className={`${TD} tabular-nums`}>{r.audit_a_count}</td>
                <td className={`${TD} tabular-nums`}>{r.audit_b_count}</td>
                <td className={`${TD} tabular-nums`}>{diffCell(r.audit_b_count - r.audit_a_count)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <DeviceDetails title={t.devicesNewIn(data.devices_new.length)} items={data.devices_new} />
      <DeviceDetails title={t.devicesRemovedIn(data.devices_removed.length)} items={data.devices_removed} />
    </div>
  )
}

export function ComparePage() {
  const dict = useT()
  const t = dict.compare
  const { lang } = useLang()
  const [params, setParams] = useSearchParams()
  const audits = useAudits()
  const clients = useClients().data
  const urlA = parseId(params.get('a'))
  const urlB = parseId(params.get('b'))
  const [selA, setSelA] = useState<number | null | undefined>(undefined)
  const [selB, setSelB] = useState<number | null | undefined>(undefined)
  const [notice, setNotice] = useState<string | null>(null)
  const [exportError, setExportError] = useState(false)
  // La selección local se descarta cuando cambian a/b en la URL (p. ej. Atrás/Adelante).
  const urlKey = `${params.get('a')}|${params.get('b')}`
  const [seenKey, setSeenKey] = useState(urlKey)
  if (seenKey !== urlKey) {
    setSeenKey(urlKey)
    setSelA(undefined)
    setSelB(undefined)
    setNotice(null)
  }

  // A y B arrancan vacíos salvo que vengan en la URL (?a=&b=). Con ?b= sin ?a=, A es la auditoría anterior de B.
  const previousOfB = urlA === null && urlB !== null ? (audits.data?.find((x) => x.id === urlB)?.previous_audit_id ?? null) : null
  const a = selA === undefined ? (urlA ?? previousOfB) : selA
  const b = selB === undefined ? urlB : selB
  const same = a !== null && a === b
  const cmp = useCompare(urlA, urlB)

  const run = () => {
    setNotice(null)
    if (a === null || b === null) return setNotice(t.selectTwo)
    if (a === b) return setNotice(t.selectDifferent)
    if (a === urlA && b === urlB) void cmp.refetch()
    else setParams({ a: String(a), b: String(b) })
  }

  const exportXlsx = async (x: number, y: number) => {
    setExportError(false)
    try {
      downloadBlob(await fetchCompareXlsx(x, y), t.exportName)
    } catch {
      setExportError(true)
    }
  }

  const data = cmp.data
  const alertText = notice ?? (cmp.isError ? t.error(t.httpStatus((cmp.error as { status?: number }).status)) : null)
  // Opciones agrupadas por cliente (por nombre; «Sin cliente» al final).
  const groups = (() => {
    const names = new Map((clients ?? []).map((c) => [c.id, c.nombre]))
    const byClient = new Map<number | null, NonNullable<typeof audits.data>>()
    for (const x of audits.data ?? []) byClient.set(x.client_id ?? null, [...(byClient.get(x.client_id ?? null) ?? []), x])
    return [...byClient.entries()]
      .map(([id, items]) => ({ id, label: id === null ? dict.clients.none : (names.get(id) ?? items[0].cliente), items }))
      .sort((p, q) => (p.id === null ? 1 : q.id === null ? -1 : p.label.localeCompare(q.label, undefined, { sensitivity: 'base' })))
  })()
  const options = groups.map((g) => (
    <optgroup key={g.id ?? 'none'} label={g.label}>
      {g.items.map((x) => (
        <option key={x.id} value={x.id}>
          {[x.nombre, formatDate(x.fecha, lang), x.cliente].filter(Boolean).join(' · ')}
        </option>
      ))}
    </optgroup>
  ))

  if (audits.isLoading) return <p>{dict.app.loading}</p>

  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold">{t.title}</h1>
      {audits.isError && <p role="alert">{t.listError}</p>}
      <div className="flex flex-wrap items-end gap-4">
        <label className="flex flex-col text-sm">
          {t.auditA}
          <select value={a ?? ''} onChange={(e) => setSelA(parseId(e.target.value))} className="field">
            <option value="">{t.choose}</option>
            {options}
          </select>
        </label>
        <label className="flex flex-col text-sm">
          {t.auditB}
          <select value={b ?? ''} onChange={(e) => setSelB(parseId(e.target.value))} className="field">
            <option value="">{t.choose}</option>
            {options}
          </select>
        </label>
        <button type="button" onClick={run} disabled={a === null || b === null || same} className="btn-primary focus-ring px-3 py-1 disabled:opacity-50">
          {t.run}
        </button>
        {data && (
          <button
            type="button"
            onClick={() => void exportXlsx(data.audit_a.id, data.audit_b.id)}
            className="btn-secondary focus-ring px-3 py-1"
          >
            {t.exportExcel}
          </button>
        )}
      </div>
      {same && <p className="text-sm text-text-muted">{t.selectDifferent}</p>}
      {alertText && <p role="alert">{alertText}</p>}
      {exportError && <p role="alert">{t.exportError}</p>}
      {cmp.isFetching && !data && <p>{dict.app.loading}</p>}
      {data && <Report data={data} />}
    </section>
  )
}
