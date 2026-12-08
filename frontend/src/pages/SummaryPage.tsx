import { Link, useNavigate, useParams } from 'react-router'
import { useCoverage, useSummary } from '../api/hooks'
import { CategoryBar } from '../components/charts/CategoryBar'
import { CriticalityPie } from '../components/charts/CriticalityPie'
import { useT } from '../i18n/LanguageProvider'
import { TOKENS } from '../ui/colors'
import { EmptyState } from '../ui/EmptyState'
import { KpiCard, SeverityBar } from '../ui/KpiCard'
import { SeverityBadge } from '../ui/SeverityBadge'
import { findingsHref } from './findings/useFindingsParams'

const MAX_RULES = 5

export function SummaryPage() {
  const { id } = useParams()
  const auditId = Number(id)
  const navigate = useNavigate()
  const { data, isLoading, isError } = useSummary(auditId)
  const coverage = useCoverage(auditId)
  const dict = useT()
  const t = dict.summary

  if (isLoading) return <p>{dict.app.loading}</p>
  if (isError || !data) return <p role="alert">{t.loadError}</p>

  const crit = (c: 'Alta' | 'Media' | 'Baja') => data.por_criticidad[c] ?? 0
  const toFindings = (filters: Parameters<typeof findingsHref>[1]) => navigate(findingsHref(auditId, filters))
  /** Un KPI sin hallazgos no es interactivo: no hay nada que filtrar. */
  const critClick = (c: 'Alta' | 'Media' | 'Baja') => (crit(c) > 0 ? () => toFindings({ criticidad: c }) : undefined)
  const pct = data.completitud === null || data.completitud === undefined ? t.na : `${data.completitud}%`
  const reglas = (data.top_reglas ?? []).slice(0, MAX_RULES)
  const equipos = data.top_equipos ?? []

  // Faltantes de cobertura: comandos y equipos distintos (un mismo comando/equipo puede repetirse entre plataformas).
  const faltantes = coverage.data?.faltantes ?? []
  const missingCommands = new Set(faltantes.flatMap((f) => f.comandos)).size
  const missingDevices = new Set(faltantes.flatMap((f) => f.equipos)).size
  // Sin datos de cobertura no se afirma que «no falta nada»: se muestra un estado vacío.
  const noCoverage = coverage.data !== undefined && (coverage.data.global.total === 0 || coverage.data.equipos.length === 0)

  return (
    <section className="space-y-6">
      <h2 className="text-xl font-semibold">{t.title}</h2>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-6">
        <KpiCard label={t.cards.equipos} value={String(data.total_equipos)} onClick={() => navigate(`/audits/${auditId}/devices`)} />
        <div className="flex flex-col gap-1">
          <KpiCard
            label={t.cards.hallazgos}
            value={String(data.total_hallazgos)}
            onClick={data.total_hallazgos > 0 ? () => toFindings({}) : undefined}
          />
          {data.descartados > 0 && (
            <Link
              to={findingsHref(auditId, { estado: 'falso_positivo' })}
              className="focus-ring inline-flex min-h-6 items-center self-start rounded px-1 text-xs underline"
              style={{ color: TOKENS.textMuted }}
            >
              {t.discarded(data.descartados)}
            </Link>
          )}
        </div>
        <KpiCard label={t.cards.alta} value={String(crit('Alta'))} tone="Alta" onClick={critClick('Alta')} />
        <KpiCard label={t.cards.media} value={String(crit('Media'))} tone="Media" onClick={critClick('Media')} />
        <KpiCard label={t.cards.baja} value={String(crit('Baja'))} tone="Baja" onClick={critClick('Baja')} />
        <KpiCard label={t.cards.completitud} value={pct} onClick={() => navigate(`/audits/${auditId}/coverage`)} />
      </div>
      <SeverityBar counts={{ Alta: crit('Alta'), Media: crit('Media'), Baja: crit('Baja') }} />
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="glass-panel p-4">
          <h3 className="mb-2 text-[15px] font-semibold">{t.topRules}</h3>
          {reglas.length === 0 ? (
            <EmptyState title={t.topRulesEmpty.title} description={t.topRulesEmpty.description} />
          ) : (
            <ul className="space-y-1">
              {reglas.map((r) => (
                <li key={r.regla_id}>
                  <Link
                    to={findingsHref(auditId, { regla: r.regla_id })}
                    className="focus-ring flex min-h-6 items-center gap-3 rounded px-1 py-1 hover:bg-white/5"
                  >
                    <SeverityBadge value={r.criticidad} />
                    <span className="min-w-0 flex-1 truncate">{r.hallazgo}</span>
                    <span className="text-sm tabular-nums" style={{ color: TOKENS.textMuted }}>{t.rulesDevices(r.equipos)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="glass-panel p-4">
          <h3 className="mb-2 text-[15px] font-semibold">{t.byDevice}</h3>
          {equipos.length === 0 ? (
            <EmptyState title={t.byDeviceEmpty.title} description={t.byDeviceEmpty.description} />
          ) : (
            <ul className="space-y-1">
              {equipos.map((e) => (
                <li key={e.device_id}>
                  <Link
                    to={findingsHref(auditId, { device: e.device_id })}
                    className="focus-ring grid min-h-6 grid-cols-[8rem_1fr_auto] items-center gap-3 rounded px-1 py-1 hover:bg-white/5"
                  >
                    <span className="truncate">{e.hostname}</span>
                    <SeverityBar
                      counts={{ Alta: e.por_criticidad.Alta ?? 0, Media: e.por_criticidad.Media ?? 0, Baja: e.por_criticidad.Baja ?? 0 }}
                    />
                    <span className="text-sm tabular-nums" style={{ color: TOKENS.textMuted }}>{e.cantidad}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="glass-panel p-4">
          <h3 className="mb-2 text-[15px] font-semibold">{t.charts.categoria}</h3>
          <CategoryBar data={data.por_categoria} onSelect={(categoria) => toFindings({ categoria })} />
        </section>
        <section className="glass-panel p-4">
          <h3 className="mb-2 text-[15px] font-semibold">{t.charts.criticidad}</h3>
          <CriticalityPie counts={data.por_criticidad} onSelect={(c) => toFindings({ criticidad: c as 'Alta' | 'Media' | 'Baja' })} />
        </section>
        <section className="glass-panel p-4 lg:col-span-2">
          <h3 className="mb-2 text-[15px] font-semibold">{t.coverage}</h3>
          {noCoverage ? (
            <EmptyState title={t.coverageEmpty.title} description={t.coverageEmpty.description} />
          ) : (
            <>
              <p className="text-2xl font-semibold tabular-nums">{pct}</p>
              {coverage.data &&
                (missingCommands > 0 ? (
                  <Link to={`/audits/${auditId}/coverage`} className="focus-ring mt-1 inline-block rounded text-sm underline">
                    {t.coverageMissing(missingCommands, missingDevices)}
                  </Link>
                ) : (
                  <p className="mt-1 text-sm" style={{ color: TOKENS.textMuted }}>{t.coverageComplete}</p>
                ))}
            </>
          )}
        </section>
      </div>
    </section>
  )
}
