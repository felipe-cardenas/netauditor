import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router'
import { useAudits, useClients, useDeleteAudit } from '../api/hooks'
import { formatDate } from '../i18n/labels'
import { useLang, useT } from '../i18n/LanguageProvider'
import { CRIT } from '../ui/colors'
import { ConfirmDialog } from '../ui/ConfirmDialog'
import { EmptyState } from '../ui/EmptyState'
import { StatusBadge } from '../ui/StatusBadge'
import { useToast } from '../ui/Toast'
import { EditAuditDialog } from './audits/EditAuditDialog'
import { cancel, isPending, schedule, subscribe } from './audits/pendingDeletes'
import { RenameClientDialog } from './audits/RenameClientDialog'

const UNDO_MS = 5000

type SortKey = 'fecha' | 'nombre' | 'hallazgos'
type Dir = 'asc' | 'desc'
interface AuditRow {
  id: number
  nombre: string
  cliente: string
  descripcion: string
  client_id?: number | null
  fecha: string
  estado: string
  device_count: number
  finding_count: number
}

function compareRows(a: AuditRow, b: AuditRow, key: SortKey, dir: Dir): number {
  const base =
    key === 'nombre'
      ? a.nombre.localeCompare(b.nombre, undefined, { sensitivity: 'base' })
      : key === 'fecha'
        ? a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0
        : a.finding_count - b.finding_count
  let c = base
  if (dir === 'desc') c = -c
  // Desempate estable: id descendente.
  return c !== 0 ? c : b.id - a.id
}

/** Menú ⋯ de acciones de una fila (se pinta en un portal para no quedar recortado por el scroll de la tabla). */
function RowMenu({ audit, onDelete, onEdit }: { audit: AuditRow; onDelete: (a: AuditRow) => void; onEdit: (a: AuditRow) => void }) {
  const t = useT().audits
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const open = pos !== null

  const close = (restoreFocus: boolean) => {
    setPos(null)
    if (restoreFocus) trigger.current?.focus()
  }

  useEffect(() => {
    if (!open) return
    menu.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus()
    const onDown = (e: MouseEvent) => {
      const n = e.target as Node
      if (!menu.current?.contains(n) && !trigger.current?.contains(n)) setPos(null)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  const toggle = () => {
    if (open) return close(false)
    const r = trigger.current!.getBoundingClientRect()
    setPos({ top: r.bottom + 4, left: Math.max(8, r.right - 176) })
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    const items = [...(menu.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])]
    const i = items.indexOf(document.activeElement as HTMLElement)
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      items[(i + 1) % items.length]?.focus()
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      items[(i - 1 + items.length) % items.length]?.focus()
    } else if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      close(true)
    } else if (e.key === 'Tab') {
      setPos(null)
    }
  }

  const itemCls = 'focus-ring block w-full rounded px-3 py-1.5 text-left text-sm hover:bg-white/10'
  return (
    <>
      <button
        ref={trigger}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={t.menuLabel(audit.nombre)}
        onClick={toggle}
        className="btn-ghost focus-ring min-h-6 min-w-6 px-2"
      >
        <span aria-hidden="true">⋯</span>
      </button>
      {open &&
        createPortal(
          <div
            ref={menu}
            role="menu"
            aria-label={t.menuLabel(audit.nombre)}
            onKeyDown={onKeyDown}
            style={{ position: 'fixed', top: pos.top, left: pos.left }}
            className="glass-strong z-50 w-44 rounded-lg p-1"
          >
            <Link role="menuitem" to={`/audits/${audit.id}/summary`} className={itemCls} onClick={() => close(false)}>
              {t.open}
            </Link>
            <Link role="menuitem" to={`/progress?b=${audit.id}`} className={itemCls} onClick={() => close(false)}>
              {t.compareWith}
            </Link>
            <button
              type="button"
              role="menuitem"
              className={itemCls}
              onClick={() => {
                close(true)
                onEdit(audit)
              }}
            >
              {t.edit}
            </button>
            <button
              type="button"
              role="menuitem"
              className={itemCls}
              style={{ color: CRIT.Alta }}
              onClick={() => {
                // El foco vuelve al ⋯ antes de abrir el diálogo: useFocusTrap lo restaurará al cancelar.
                close(true)
                onDelete(audit)
              }}
            >
              {t.delete}
            </button>
          </div>,
          document.body,
        )}
    </>
  )
}

export function AuditsPage() {
  const { data, isLoading, isError } = useAudits()
  const del = useDeleteAudit()
  const toast = useToast()
  const dict = useT()
  const { lang } = useLang()
  const t = dict.audits
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<{ key: SortKey; dir: Dir }>({ key: 'fecha', dir: 'desc' })
  const clients = useClients().data
  const [confirming, setConfirming] = useState<AuditRow | null>(null)
  const [editing, setEditing] = useState<AuditRow | null>(null)
  const [renaming, setRenaming] = useState<{ id: number; nombre: string } | null>(null)
  // Ids ocultos mientras el DELETE real está en vuelo (ya no están "pendientes" pero aún no refrescó la lista).
  const [inFlight, setInFlight] = useState<ReadonlySet<number>>(new Set())
  const [tick, setTick] = useState(0)
  const searchRef = useRef<HTMLInputElement>(null)
  const focusSearchAfterConfirm = useRef(false)

  // Tras confirmar, la fila (y su ⋯) desaparece: el foco pasa al buscador. Corre después de la limpieza del diálogo.
  useEffect(() => {
    if (confirming === null && focusSearchAfterConfirm.current) {
      focusSearchAfterConfirm.current = false
      searchRef.current?.focus()
    }
  }, [confirming])

  useEffect(() => subscribe(() => setTick((n) => n + 1)), [])

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (data ?? [])
      .filter((a) => !isPending(a.id) && !inFlight.has(a.id))
      .filter((a) => !q || a.nombre.toLowerCase().includes(q) || a.cliente.toLowerCase().includes(q))
      .sort((a, b) => compareRows(a, b, sort.key, sort.dir))
    // tick cambia cuando varía el conjunto de pendientes (subscribe).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, query, sort, inFlight, tick])

  // Grupos por cliente ordenados por nombre; «Sin cliente» al final. Dentro de cada grupo se conserva el orden de `rows`.
  const groups = useMemo(() => {
    const names = new Map((clients ?? []).map((c) => [c.id, c.nombre]))
    const byClient = new Map<number | null, AuditRow[]>()
    for (const a of rows) {
      const k = a.client_id ?? null
      byClient.set(k, [...(byClient.get(k) ?? []), a])
    }
    return [...byClient.entries()]
      .map(([id, items]) => ({ id, nombre: id === null ? '' : (names.get(id) ?? items[0].cliente), items }))
      .sort((x, y) => (x.id === null ? 1 : y.id === null ? -1 : x.nombre.localeCompare(y.nombre, undefined, { sensitivity: 'base' })))
  }, [rows, clients])

  const runDelete = (a: AuditRow) => {
    setInFlight((s) => new Set(s).add(a.id))
    del
      .mutateAsync(a.id)
      .catch(() => toast.show(t.deleteError, { tone: 'error' }))
      .finally(() =>
        setInFlight((s) => {
          const n = new Set(s)
          n.delete(a.id)
          return n
        }),
      )
  }

  const confirmDelete = () => {
    const a = confirming
    if (!a) return
    focusSearchAfterConfirm.current = true
    setConfirming(null)
    const toastId = toast.show(t.deletedToast(a.nombre), {
      durationMs: UNDO_MS,
      action: { label: t.undo, onClick: () => cancel(a.id) },
    })
    // Al ejecutarse el DELETE (fin del plazo, cambio de ruta o pagehide) ya no se puede deshacer: se cierra el aviso.
    schedule(a.id, () => {
      toast.dismiss(toastId)
      runDelete(a)
    }, UNDO_MS)
  }

  const toggleSort = (key: SortKey) =>
    setSort((s) => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: key === 'nombre' ? 'asc' : 'desc' }))

  const sortableTh = (key: SortKey) => (
    <th
      key={key}
      scope="col"
      aria-sort={sort.key === key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}
      className="px-3 py-2 font-medium"
    >
      <button type="button" onClick={() => toggleSort(key)} className="focus-ring inline-flex min-h-6 items-center gap-1 hover:underline">
        {t.columns[key]}
        <span aria-hidden="true">{sort.key === key ? (sort.dir === 'asc' ? '↑' : '↓') : ''}</span>
      </button>
    </th>
  )
  const plainTh = (label: string) => (
    <th key={label} scope="col" className="px-3 py-2 font-medium">
      {label}
    </th>
  )

  return (
    <section>
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-xl font-semibold">{t.title}</h1>
        <Link to="/audits/new" className="btn-secondary">
          {t.newAudit}
        </Link>
      </div>
      {isLoading && <p>{dict.app.loading}</p>}
      {isError && <p role="alert">{t.loadError}</p>}
      {data && data.length === 0 && <p>{t.empty}</p>}
      {data && data.length > 0 && (
        <>
          <input
            ref={searchRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label={t.searchLabel}
            placeholder={t.searchPlaceholder}
            className="field mb-3 w-72 text-sm"
          />
          {rows.length === 0 ? (
            <EmptyState title={t.noResults} description={t.noResultsHint} />
          ) : (
            <div className="glass-panel overflow-x-auto p-1">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-border text-text-muted">
                    {sortableTh('nombre')}
                    {plainTh(t.columns.cliente)}
                    {sortableTh('fecha')}
                    {plainTh(t.columns.estado)}
                    {plainTh(t.columns.equipos)}
                    {sortableTh('hallazgos')}
                    {plainTh(t.columns.acciones)}
                  </tr>
                </thead>
                {groups.map((g) => (
                  <tbody key={g.id ?? 'none'}>
                    <tr className="border-b border-border bg-white/5">
                      <th scope="rowgroup" colSpan={7} className="px-3 py-2 text-left font-medium">
                        <div className="flex items-center gap-3">
                          <h2 className="text-sm font-semibold">{g.id === null ? dict.clients.none : g.nombre}</h2>
                          <span className="text-xs font-normal text-text-muted">{t.groupCount(g.items.length)}</span>
                          {g.id !== null && (
                            <button
                              type="button"
                              aria-label={t.renameClient(g.nombre)}
                              onClick={() => setRenaming({ id: g.id as number, nombre: g.nombre })}
                              className="btn-ghost focus-ring min-h-6 px-2 text-xs"
                            >
                              {dict.clients.renameTitle}
                            </button>
                          )}
                        </div>
                      </th>
                    </tr>
                    {g.items.map((a) => (
                      <tr key={a.id} className="border-b border-border">
                        <td className="max-w-[20rem] px-3 py-2">
                          <span className="block truncate" title={a.nombre}>
                            {a.nombre}
                          </span>
                        </td>
                        <td className="px-3 py-2">{a.cliente}</td>
                        <td className="px-3 py-2">{formatDate(a.fecha, lang)}</td>
                        <td className="px-3 py-2"><StatusBadge estado={a.estado} /></td>
                        <td className="px-3 py-2 tabular-nums">{a.device_count}</td>
                        <td className="px-3 py-2 tabular-nums">{a.finding_count}</td>
                        <td className="px-3 py-2">
                          <Link to={`/audits/${a.id}/summary`} className="focus-ring mr-3 text-accent hover:underline">
                            {t.open}
                          </Link>
                          <RowMenu audit={a} onDelete={setConfirming} onEdit={setEditing} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                ))}
              </table>
            </div>
          )}
        </>
      )}
      {editing && <EditAuditDialog audit={editing} onClose={() => setEditing(null)} />}
      {renaming && <RenameClientDialog client={renaming} onClose={() => setRenaming(null)} />}
      <ConfirmDialog
        open={confirming !== null}
        title={confirming ? t.confirmDelete(confirming.nombre) : ''}
        body={t.confirmDeleteBody}
        confirmLabel={t.delete}
        danger
        onConfirm={confirmDelete}
        onCancel={() => setConfirming(null)}
      />
    </section>
  )
}
