import { useMemo, useRef, useState, type ReactNode } from 'react'
import { fetchXlsx } from '../../api/hooks'
import { IS_DEMO } from '../../demo/demo'
import { valueLabel, type LabelDomain, type Lang } from '../../i18n/labels'
import { useColumns, useLang, useT } from '../../i18n/LanguageProvider'
import { SeverityBadge } from '../../ui/SeverityBadge'

export interface Column<T> {
  key: string
  label?: string
  render?: (row: T) => ReactNode
  align?: 'left' | 'center' | 'right'
  /** Valor exportado a Excel cuando la celda no es texto plano (p. ej. una clave traducida con insignia). */
  exportValue?: (row: T) => string | number
}

export interface DataTableProps<T> {
  rows: T[]
  columns: Column<T>[]
  storageKey: string
  exportName: string
  rowTooltip?: (row: T) => string | undefined
  onRowDoubleClick?: (row: T) => void
  /** Clave React de la fila; por defecto, el índice. */
  rowKey?: (row: T) => string | number
  /** Clic o Enter/Espacio sobre la fila; las filas son enfocables (tabIndex 0) solo si se da. */
  onRowActivate?: (row: T) => void
  /** Se llama al pasar el mouse sobre una fila (p. ej. para cargar un tooltip diferido). */
  onRowHover?: (row: T) => void
  /** Casilla de selección por fila: columna fija al inicio, fuera del menú de columnas y de la exportación. */
  selection?: { isSelected: (row: T) => boolean; onToggle: (row: T) => void; label: (row: T) => string }
}

/** Fondo (rgb con alfa) de la fila al pasar el mouse (clase `row-hover` de index.css, mismo valor); las insignias deben mantener 4.5:1 sobre él. */
export const ROW_HOVER_BG = 'rgb(255 255 255 / 0.04)'

export const ROW_HEIGHT = 32
export const VIRTUAL_THRESHOLD = 500
const VIEWPORT_HEIGHT = 480
const OVERSCAN = 10

// Columnas ocultas por storageKey: sobrevive a la navegación dentro de la sesión (sin localStorage).
const hiddenStore = new Map<string, Set<string>>()

type Cell = string | number | boolean | null

function rawValue<T>(row: T, key: string): unknown {
  return (row as Record<string, unknown>)[key]
}

function toCell(v: unknown): Cell {
  if (v === null || v === undefined) return null
  if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') return v
  return String(v)
}

/** Valor exportado: el dato crudo si es texto/número; si no (p. ej. un booleano), el texto que muestra la celda. */
function exportCell<T>(row: T, col: Column<T>, lang: Lang): Cell {
  if (col.exportValue) return col.exportValue(row)
  const raw = rawValue(row, col.key)
  if (typeof raw === 'string') {
    const domain = col.key === 'criticidad' ? 'criticidad' : VALUE_DOMAIN[col.key]
    return domain ? valueLabel(domain, raw, lang) : raw
  }
  if (typeof raw === 'number') return raw
  if (col.render) {
    const shown = col.render(row)
    if (typeof shown === 'string' || typeof shown === 'number') return shown
  }
  return toCell(raw)
}

/** Columnas cuyo valor es una clave en español que se muestra traducida (la clave no cambia). */
const VALUE_DOMAIN: Record<string, LabelDomain> = {
  categoria: 'categoria',
  confianza: 'confianza',
  confianza_hostname: 'confianza',
  fuente_hostname: 'fuente_hostname',
}

function compare(a: unknown, b: unknown, lang: Lang): number {
  if (a === b) return 0
  if (a === null || a === undefined) return 1
  if (b === null || b === undefined) return -1
  if (typeof a === 'number' && typeof b === 'number') return a - b
  return String(a).localeCompare(String(b), lang, { numeric: true, sensitivity: 'base' })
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

/** Columnas (por clave) que se muestran en JetBrains Mono: equipo, IP, MAC, comando y evidencia. */
const MONO_KEYS = new Set(['hostname', 'ip', 'ip_address', 'direccion_ip', 'mac', 'comando', 'comando_origen', 'evidencia', 'evidencia_rep'])

/** Texto de una celda sin render propio: las claves traducibles muestran su etiqueta. */
function shownValue(v: unknown, key: string, lang: Lang): string {
  const text = String(v ?? '')
  const domain = VALUE_DOMAIN[key]
  return domain ? valueLabel(domain, text, lang) : text
}

const ALIGN = { left: 'text-left', center: 'text-center', right: 'text-right' } as const

export function DataTable<T>({ rows, columns, storageKey, exportName, rowTooltip, onRowDoubleClick, rowKey, onRowActivate, onRowHover, selection }: DataTableProps<T>) {
  const t = useT().table
  const { lang } = useLang()
  const { HEADER_TOOLTIPS, headerLabel } = useColumns()
  const [hidden, setHidden] = useState<Set<string>>(() => new Set(hiddenStore.get(storageKey) ?? []))
  const [menuOpen, setMenuOpen] = useState(false)
  const [sort, setSort] = useState<{ key: string; dir: 'asc' | 'desc' } | null>(null)
  const [scrollTop, setScrollTop] = useState(0)
  const [exportError, setExportError] = useState(false)
  const scroller = useRef<HTMLDivElement>(null)

  const updateHidden = (next: Set<string>) => {
    hiddenStore.set(storageKey, next)
    setHidden(next)
  }

  const visible = columns.filter((c) => !hidden.has(c.key))

  const sorted = useMemo(() => {
    if (!sort) return rows
    const sign = sort.dir === 'asc' ? 1 : -1
    return [...rows].sort((a, b) => sign * compare(rawValue(a, sort.key), rawValue(b, sort.key), lang))
  }, [rows, sort, lang])

  const toggleSort = (key: string) =>
    setSort((s) => {
      if (!s || s.key !== key) return { key, dir: 'asc' }
      return s.dir === 'asc' ? { key, dir: 'desc' } : null
    })

  const exportExcel = async () => {
    setExportError(false)
    try {
      const blob = await fetchXlsx({
        filename: `${exportName}.xlsx`,
        sheet: exportName.slice(0, 31),
        columns: columns.map((c) => ({ key: c.key, label: c.label ?? headerLabel(c.key) })),
        rows: sorted.map((r) => Object.fromEntries(columns.map((c) => [c.key, exportCell(r, c, lang)]))),
      })
      downloadBlob(blob, `${exportName}.xlsx`)
    } catch {
      setExportError(true)
    }
  }

  const virtual = sorted.length > VIRTUAL_THRESHOLD
  let start = 0
  let end = sorted.length
  if (virtual) {
    start = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN)
    end = Math.min(sorted.length, Math.ceil((scrollTop + VIEWPORT_HEIGHT) / ROW_HEIGHT) + OVERSCAN)
  }
  const slice = sorted.slice(start, end)
  const colSpan = Math.max(1, visible.length + (selection ? 1 : 0))

  return (
    <div className="flex flex-col gap-2">
      <div className="relative flex items-center gap-2">
        <button
          type="button"
          title={t.columnsTooltip}
          aria-label={t.columnsTooltip}
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((o) => !o)}
          className="btn-secondary focus-ring px-2 py-1 text-sm"
        >
          ⚙
        </button>
        {/* El xlsx de tablas lo genera el servidor; la demo estática no lo tiene. */}
        {!IS_DEMO && (
          <button
            type="button"
            onClick={exportExcel}
            className="btn-secondary focus-ring px-3 py-1 text-sm"
          >
            {t.exportExcel}
          </button>
        )}
        {exportError && <span role="alert" className="text-sm text-crit-alta">{t.exportError}</span>}
        {menuOpen && (
          <div
            role="menu"
            className="absolute top-full left-0 z-10 mt-1 max-h-72 min-w-48 overflow-auto rounded-lg border border-border bg-bg p-2 text-sm text-text shadow-panel"
          >
            <button type="button" className="focus-ring block w-full rounded py-1 text-left" onClick={() => updateHidden(new Set())}>
              {t.selectAll}
            </button>
            <button
              type="button"
              className="focus-ring block w-full rounded py-1 text-left"
              onClick={() => updateHidden(new Set(columns.map((c) => c.key)))}
            >
              {t.selectNone}
            </button>
            <hr className="my-1 border-border" />
            {columns.map((c) => (
              <label key={c.key} className="flex items-center gap-2 py-0.5">
                <input
                  type="checkbox"
                  className="focus-ring"
                  checked={!hidden.has(c.key)}
                  onChange={() => {
                    const next = new Set(hidden)
                    if (next.has(c.key)) next.delete(c.key)
                    else next.add(c.key)
                    updateHidden(next)
                  }}
                />
                {c.label ?? headerLabel(c.key)}
              </label>
            ))}
          </div>
        )}
      </div>
      <div
        ref={scroller}
        data-testid="table-scroll"
        onScroll={virtual ? (e) => setScrollTop(e.currentTarget.scrollTop) : undefined}
        className="glass-panel overflow-auto"
        style={{ maxHeight: VIEWPORT_HEIGHT }}
      >
        <table className="w-full border-collapse text-sm">
          <thead className="sticky top-0 z-[1] bg-bg text-xs text-text-muted">
            <tr>
              {selection && (
                <th className="w-8 px-3 py-2">
                  <span className="sr-only">{t.selectColumn}</span>
                </th>
              )}
              {visible.map((c) => {
                const active = sort?.key === c.key
                return (
                  <th
                    key={c.key}
                    title={HEADER_TOOLTIPS[c.key]}
                    aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
                    className={`min-w-[100px] px-3 py-2 font-medium ${ALIGN[c.align ?? 'left']}`}
                  >
                    <button type="button" onClick={() => toggleSort(c.key)} className="focus-ring cursor-pointer rounded font-medium select-none">
                      {c.label ?? headerLabel(c.key)}
                      {active ? (sort.dir === 'asc' ? ' ▲' : ' ▼') : ''}
                    </button>
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {virtual && start > 0 && (
              <tr aria-hidden="true" style={{ height: start * ROW_HEIGHT }}>
                <td colSpan={colSpan} />
              </tr>
            )}
            {slice.map((row, i) => {
              const idx = start + i
              return (
                <tr
                  key={rowKey ? rowKey(row) : idx}
                  title={rowTooltip?.(row)}
                  onMouseEnter={onRowHover ? () => onRowHover(row) : undefined}
                  onDoubleClick={onRowDoubleClick ? () => onRowDoubleClick(row) : undefined}
                  onClick={onRowActivate ? () => onRowActivate(row) : undefined}
                  onKeyDown={
                    onRowActivate
                      ? (e) => {
                          if (e.target !== e.currentTarget) return
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault()
                            onRowActivate(row)
                          }
                        }
                      : undefined
                  }
                  tabIndex={onRowActivate ? 0 : undefined}
                  style={{ height: ROW_HEIGHT }}
                  className={`row-hover border-b border-border${onRowActivate ? ' focus-ring cursor-pointer' : ''}`}
                >
                  {selection && (
                    <td className="w-8 px-3" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        className="focus-ring"
                        aria-label={selection.label(row)}
                        checked={selection.isSelected(row)}
                        onChange={() => selection.onToggle(row)}
                      />
                    </td>
                  )}
                  {visible.map((c) => (
                    <td key={c.key} className={`px-3 ${ALIGN[c.align ?? 'left']}${MONO_KEYS.has(c.key) ? ' font-mono' : ''}${typeof rawValue(row, c.key) === 'number' ? ' tabular-nums' : ''}`}>
                      {c.render
                        ? c.render(row)
                        : c.key === 'criticidad'
                          ? <SeverityBadge value={String(rawValue(row, c.key) ?? '')} />
                          : shownValue(rawValue(row, c.key), c.key, lang)}
                    </td>
                  ))}
                </tr>
              )
            })}
            {virtual && end < sorted.length && (
              <tr aria-hidden="true" style={{ height: (sorted.length - end) * ROW_HEIGHT }}>
                <td colSpan={colSpan} />
              </tr>
            )}
            {sorted.length === 0 && (
              <tr>
                <td colSpan={colSpan} className="px-3 py-4 text-center text-text-muted">
                  {t.empty}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
