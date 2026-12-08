import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { useCoverage } from '../api/hooks'
import { useT } from '../i18n/LanguageProvider'
import { CRIT, OK } from '../ui/colors'
import { EmptyState } from '../ui/EmptyState'
import { useToast } from '../ui/Toast'
import { findingsHref } from './findings/useFindingsParams'

/** Verde ≥80, ámbar ≥50, rojo en otro caso (o sin porcentaje). */
export function coverageColor(pct: number | null | undefined): string {
  if (pct == null) return CRIT.Alta
  if (pct >= 80) return OK
  if (pct >= 50) return CRIT.Media
  return CRIT.Alta
}

export function CoveragePage() {
  const dict = useT()
  const t = dict.coverage
  const auditId = Number(useParams().id)
  const { data, isLoading, isError } = useCoverage(auditId)
  const toast = useToast()
  const [filter, setFilter] = useState('')

  if (isError) return <p role="alert">{t.loadError}</p>
  if (isLoading || !data) return <p role="status">{dict.app.loading}</p>

  const needle = filter.trim().toLowerCase()
  const equipos = needle ? data.equipos.filter((e) => e.hostname.toLowerCase().includes(needle)) : data.equipos
  // Columnas: unión de comandos de todos los equipos, en orden de primera aparición.
  const columnas = [...new Set(data.equipos.flatMap((e) => e.comandos.map((c) => c.comando)))]
  const faltantes = data.faltantes ?? []

  const copiar = async (comandos: string[]) => {
    try {
      await navigator.clipboard.writeText(comandos.join('\n'))
      toast.show(t.copied, { tone: 'info' })
    } catch {
      toast.show(t.copyFailed, { tone: 'error' })
    }
  }

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-xl font-semibold">{t.title}</h2>
      {data.equipos.length === 0 ? (
        <EmptyState title={t.empty} />
      ) : (
        <>
          <p className="text-sm tabular-nums">{t.global(String(data.global.porcentaje ?? 0), data.global.encontrados, data.global.total)}</p>
          <input
            type="search"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder={t.searchPlaceholder}
            aria-label={t.searchPlaceholder}
            className="field w-72 text-sm"
          />
          {equipos.length === 0 && <p>{t.noMatch}</p>}
          {equipos.length > 0 && (
            <div className="glass-panel overflow-x-auto p-3">
              <table className="w-full text-sm" aria-label={t.matrixLabel}>
                <thead>
                  <tr className="text-left">
                    <th scope="col" className="px-2 py-1">{t.deviceCol}</th>
                    <th scope="col" className="px-2 py-1">%</th>
                    {columnas.map((c) => (
                      <th key={c} scope="col" className="px-2 py-1 font-mono font-medium">{c}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {equipos.map((e) => {
                    const porCmd = new Map(e.comandos.map((c) => [c.comando, c.encontrado]))
                    return (
                      <tr key={e.device_id} className="border-t border-border">
                        <th scope="row" className="whitespace-nowrap px-2 py-1 text-left font-medium">
                          <Link to={findingsHref(auditId, { device: e.device_id })} className="focus-ring rounded underline">
                            {e.hostname}
                          </Link>
                        </th>
                        <td className="px-2 py-1 font-semibold tabular-nums" style={{ color: coverageColor(e.porcentaje) }}>
                          {e.porcentaje ?? 0}%
                        </td>
                        {columnas.map((c) => {
                          const v = porCmd.get(c)
                          if (v === undefined) {
                            return (
                              <td key={c} className="px-2 py-1">
                                <span aria-hidden="true">—</span>
                                <span className="sr-only">{t.noData}</span>
                              </td>
                            )
                          }
                          return (
                            <td key={c} className="px-2 py-1">
                              <span style={{ color: v ? OK : CRIT.Alta }}>
                                <span aria-hidden="true">{v ? '✓' : '✗'}</span> {v ? t.present : t.absent}
                              </span>
                            </td>
                          )
                        })}
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
          {faltantes.length === 0 ? (
            <p className="text-sm">{t.complete}</p>
          ) : (
            <div className="grid gap-3 lg:grid-cols-2">
              {faltantes.map((f) => (
                <section key={f.plataforma} aria-label={f.plataforma} className="glass-panel min-w-0 p-3">
                  <header className="flex items-center justify-between gap-2">
                    <h3 className="text-[15px] font-semibold">
                      {t.collectTitle} <span className="font-mono text-sm">({f.plataforma})</span>
                    </h3>
                    <button type="button" className="btn-secondary focus-ring" onClick={() => void copiar(f.comandos)}>
                      {t.copy}
                    </button>
                  </header>
                  <pre className="mt-2 overflow-x-auto font-mono text-sm">{f.comandos.join('\n')}</pre>
                  <p className="mt-2 text-sm">
                    <span className="font-semibold">{t.devicesAffected}:</span> {f.equipos.join(', ')}
                  </p>
                  {f.reglas_sin_evaluar.length > 0 && (
                    <p className="mt-1 text-sm">
                      <span className="font-semibold">{t.rulesDepend}</span>
                      <br />
                      <span className="font-mono">{f.reglas_sin_evaluar.join(', ')}</span>
                    </p>
                  )}
                </section>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  )
}
