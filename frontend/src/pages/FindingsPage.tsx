import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useParams } from 'react-router'
import { useAudit, useDevices, useFindings, useSetTriage, type TriageEstado } from '../api/hooks'
import { DataTable, type Column } from '../components/table/DataTable'
import type { Dict } from '../i18n/en'
import { valueLabel } from '../i18n/labels'
import { useLang, useT } from '../i18n/LanguageProvider'
import { CATEGORIES, LEVELS } from '../i18n/rules'
import { Button } from '../ui/Button'
import { Chip } from '../ui/Chip'
import { EmptyState } from '../ui/EmptyState'
import { useToast } from '../ui/Toast'
import { TriageBadge } from '../ui/TriageBadge'
import { BatchBar } from './findings/BatchBar'
import { FindingDetailPanel } from './findings/FindingDetailPanel'
import { FindingGroups } from './findings/FindingGroups'
import { ESTADO_FILTROS, useFindingsParams } from './findings/useFindingsParams'

type Finding = NonNullable<ReturnType<typeof useFindings>['data']>[number]

function buildColumns(t: Dict['findings']): Column<Finding>[] {
  return [
    { key: 'regla_id', label: t.columns.regla_id },
    { key: 'hallazgo', label: t.columns.hallazgo },
    { key: 'criticidad', label: t.columns.criticidad, align: 'center' },
    {
      key: 'hostname',
      label: t.columns.hostname,
      render: (f) => (
        <span className="flex flex-col leading-tight">
          <span>{f.hostname}</span>
          {f.objeto !== '' && <span className="text-xs text-text-muted">{f.objeto}</span>}
        </span>
      ),
    },
    { key: 'categoria', label: t.columns.categoria },
    { key: 'subcategoria', label: t.columns.subcategoria },
    { key: 'confianza', label: t.columns.confianza, align: 'center' },
    {
      key: 'requiere_validacion_manual',
      label: t.columns.requiere_validacion_manual,
      align: 'center',
      render: (f) => (f.requiere_validacion_manual ? t.yes : t.no),
    },
    {
      key: 'estado',
      label: t.columns.estado,
      render: (f) => <TriageBadge estado={f.estado} heredado={f.heredado} origen={f.origen_audit_nombre} />,
      exportValue: (f) => t.triage.states[f.estado as keyof typeof t.triage.states] ?? f.estado,
    },
  ]
}

const SELECT = 'field text-sm'

export function FindingsPage() {
  const dict = useT()
  const { lang } = useLang()
  const t = dict.findings
  const columns = useMemo(() => buildColumns(t), [t])
  const auditId = Number(useParams().id)
  const { filters, set, clear } = useFindingsParams()
  const { data, isLoading, isError } = useFindings(auditId, { estado: filters.estado })
  const { data: devices } = useDevices(auditId)
  // Misma consulta que el encabezado (AuditLayout): sabe si la auditoría tiene hallazgos fuera del filtro de estado.
  const { data: audit } = useAudit(auditId)
  const toast = useToast()
  const triage = useSetTriage(auditId)
  const resultsRef = useRef<HTMLHeadingElement>(null)
  const [selected, setSelected] = useState<ReadonlySet<number>>(() => new Set())
  // Id del hallazgo que mostraba el panel: si desaparece de la lista tras un cambio de estado, el foco va a los resultados.
  const shownRef = useRef<number | undefined>(undefined)

  const rows = useMemo(() => {
    const needle = (filters.q ?? '').trim().toLowerCase()
    return (data ?? []).filter(
      (f) =>
        (!filters.criticidad || f.criticidad === filters.criticidad) &&
        (!filters.categoria || f.categoria === filters.categoria) &&
        (filters.device === undefined || f.device_id === filters.device) &&
        (!filters.regla || f.regla_id === filters.regla) &&
        (!filters.heredado || f.heredado) &&
        (!needle || [f.hallazgo, f.hostname, f.objeto, f.regla_id, f.subcategoria].some((v) => (v ?? '').toLowerCase().includes(needle))),
    )
  }, [data, filters.criticidad, filters.categoria, filters.device, filters.regla, filters.heredado, filters.q])

  const selectedIds = useMemo(() => rows.filter((f) => selected.has(f.id)).map((f) => f.id), [rows, selected])

  const toggleMany = useCallback((ids: number[], on: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev)
      for (const id of ids) {
        if (on) next.add(id)
        else next.delete(id)
      }
      return next
    })
  }, [])

  const opened = filters.f !== undefined ? data?.find((f) => f.id === filters.f) : undefined
  useEffect(() => {
    if (opened) shownRef.current = opened.id
    else if (data && filters.f !== undefined && shownRef.current === filters.f) {
      shownRef.current = undefined
      set({ f: undefined })
      resultsRef.current?.focus()
    }
  }, [opened, data, filters.f, set])

  const applyBatch = async (estado: TriageEstado, nota: string | null) => {
    const ids = selectedIds
    try {
      const res = await triage.mutateAsync({ finding_ids: ids, estado, nota })
      setSelected(new Set())
      toast.show(t.triage.batchDone(res.updated))
      resultsRef.current?.focus()
    } catch {
      toast.show(t.triage.error, { tone: 'error' })
    }
  }

  const reglas = useMemo(() => [...new Set((data ?? []).map((f) => f.regla_id))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })), [data])

  if (isError) return <p role="alert">{t.loadError}</p>
  if (isLoading || !data) return <p role="status">{dict.app.loading}</p>

  const deviceName = (id: number) => devices?.find((d) => d.id === id)?.hostname ?? data.find((f) => f.device_id === id)?.hostname ?? `#${id}`
  const hasChips = Boolean(filters.criticidad || filters.categoria || filters.device !== undefined || filters.regla || filters.q || filters.heredado)
  const hasFilters = hasChips || filters.estado !== 'vigentes'
  // "Sin hallazgos" solo si la auditoría no tiene ninguno (vigentes + descartados); si no, la lista vacía se debe al filtro.
  const auditEmpty = audit ? audit.finding_count + audit.descartados === 0 : !hasFilters
  const allVisible = rows.length > 0 && selectedIds.length === rows.length
  const open = (f: Finding) => set({ f: f.id })

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-xl font-semibold">{t.title}</h2>
      <div className="flex flex-wrap items-center gap-4">
        <label className="flex items-center gap-2 text-sm">
          {t.criticidad}
          <select value={filters.criticidad ?? ''} onChange={(e) => set({ criticidad: (e.target.value || undefined) as typeof filters.criticidad })} className={SELECT}>
            <option value="">{t.all}</option>
            {LEVELS.map((c) => (
              <option key={c} value={c}>{valueLabel('criticidad', c, lang)}</option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm">
          {t.categoria}
          <select value={filters.categoria ?? ''} onChange={(e) => set({ categoria: e.target.value || undefined })} className={SELECT}>
            <option value="">{t.all}</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>{valueLabel('categoria', c, lang)}</option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm">
          {t.device}
          <select value={filters.device ?? ''} onChange={(e) => set({ device: e.target.value ? Number(e.target.value) : undefined })} className={SELECT}>
            <option value="">{t.all}</option>
            {(devices ?? []).map((d) => (
              <option key={d.id} value={d.id}>{d.hostname}</option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm">
          {t.regla}
          <select value={filters.regla ?? ''} onChange={(e) => set({ regla: e.target.value || undefined })} className={SELECT}>
            <option value="">{t.all}</option>
            {reglas.map((r) => (
              <option key={r} value={r}>{r}</option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm">
          {t.search}
          <input
            type="search"
            value={filters.q ?? ''}
            onChange={(e) => set({ q: e.target.value || undefined })}
            placeholder={t.searchPlaceholder}
            className={`${SELECT} w-64`}
          />
        </label>
        <div role="group" aria-label={t.estado.label} className="flex flex-wrap items-center gap-1">
          {ESTADO_FILTROS.map((v) => (
            <Button key={v} variant="secondary" aria-pressed={filters.estado === v} onClick={() => set({ estado: v })} className="focus-ring px-3 py-1 text-sm">
              {t.estado[v]}
            </Button>
          ))}
        </div>
        <div role="group" aria-label={t.view.label} className="flex items-center gap-1">
          {(['regla', 'lista'] as const).map((v) => (
            <Button key={v} variant="secondary" aria-pressed={filters.vista === v} onClick={() => set({ vista: v })} className="focus-ring px-3 py-1 text-sm">
              {t.view[v]}
            </Button>
          ))}
        </div>
      </div>
      {hasChips && (
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t.filtersLabel}>
          {filters.criticidad && (
            <Chip selected onRemove={() => set({ criticidad: undefined })}>{t.chip(t.criticidad, valueLabel('criticidad', filters.criticidad, lang))}</Chip>
          )}
          {filters.categoria && (
            <Chip selected onRemove={() => set({ categoria: undefined })}>{t.chip(t.categoria, valueLabel('categoria', filters.categoria, lang))}</Chip>
          )}
          {filters.device !== undefined && (
            <Chip selected onRemove={() => set({ device: undefined })}>{t.chip(t.device, deviceName(filters.device))}</Chip>
          )}
          {filters.regla && <Chip selected onRemove={() => set({ regla: undefined })}>{t.chip(t.regla, filters.regla)}</Chip>}
          {filters.q && <Chip selected onRemove={() => set({ q: undefined })}>{t.chip(t.search, filters.q)}</Chip>}
          {filters.heredado && <Chip selected onRemove={() => set({ heredado: undefined })}>{t.inheritedOnly}</Chip>}
          <Button variant="ghost" onClick={clear} className="focus-ring px-2 py-1 text-sm">{t.clearFilters}</Button>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-4">
        <h3 ref={resultsRef} tabIndex={-1} className="focus-ring rounded text-[15px] font-semibold tabular-nums">
          {t.resultsCount(rows.length)}
        </h3>
        {rows.length > 0 && (
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="focus-ring"
              checked={allVisible}
              onChange={() => toggleMany(rows.map((f) => f.id), !allVisible)}
            />
            {t.selectAllVisible}
          </label>
        )}
      </div>
      {selectedIds.length > 0 && <BatchBar count={selectedIds.length} pending={triage.isPending} onApply={(e, n) => void applyBatch(e, n)} />}
      {rows.length === 0 ? (
        <EmptyState
          title={auditEmpty ? t.empty : t.noMatch}
          action={
            auditEmpty ? undefined : (
              <span className="flex flex-wrap justify-center gap-2">
                {filters.estado !== 'todos' && (
                  <Button variant="ghost" onClick={() => set({ estado: 'todos' })} className="focus-ring px-3 py-1 text-sm">{t.viewAll}</Button>
                )}
                {hasFilters && <Button variant="ghost" onClick={clear} className="focus-ring px-3 py-1 text-sm">{t.clearFilters}</Button>}
              </span>
            )
          }
        />
      ) : filters.vista === 'lista' ? (
        <DataTable
          rows={rows}
          columns={columns}
          storageKey="findings"
          exportName={t.exportName}
          rowKey={(f) => f.id}
          onRowActivate={open}
          selection={{ isSelected: (f) => selected.has(f.id), onToggle: (f) => toggleMany([f.id], !selected.has(f.id)), label: (f) => t.selectRow(f.hallazgo) }}
        />
      ) : (
        <FindingGroups findings={rows} forceOpen={filters.regla} onOpen={open} selected={selected} onToggleMany={toggleMany} />
      )}
      {opened && <FindingDetailPanel key={opened.id} auditId={auditId} finding={opened} onClose={() => set({ f: undefined })} />}
    </section>
  )
}
