import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { useAudits, useDashboard } from '../api/hooks'
import { formatDate } from '../i18n/labels'
import { useLang, useT } from '../i18n/LanguageProvider'
import { EmptyState } from '../ui/EmptyState'
import { SeverityBadge } from '../ui/SeverityBadge'
import { StatusBadge } from '../ui/StatusBadge'
import { findingsHref } from './findings/useFindingsParams'

const row =
  'focus-ring flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg px-3 py-2 text-sm hover:bg-white/5'
const newAuditLink = 'glass-panel-interactive btn-primary focus-ring inline-block px-5 py-3 text-sm font-medium'

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="rounded-xl border border-white/10 bg-surface p-4">
      <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-text-muted">{title}</h2>
      {children}
    </section>
  )
}

export function HomePage() {
  const dict = useT()
  const t = dict.home
  const { lang } = useLang()
  const audits = useAudits()
  const dash = useDashboard()

  const empty = audits.data?.length === 0
  const recent = (audits.data ?? []).slice(0, 5)
  const trend = (prev: number, cur: number) =>
    cur > prev ? { icon: '▲', text: t.trendUp } : cur < prev ? { icon: '▼', text: t.trendDown } : { icon: '=', text: t.trendSame }

  return (
    <section className="noc-frame mx-auto max-w-4xl space-y-4 rounded-2xl border border-white/10 px-6 py-8">
      <header>
        <h1 className="mb-1 text-3xl font-semibold">{dict.app.name}</h1>
        <p className="text-text-muted">{t.subtitle}</p>
      </header>

      {audits.isError && <p role="alert">{dict.audits.loadError}</p>}
      {audits.isLoading && <p role="status">{dict.app.loading}</p>}
      {empty ? (
        <EmptyState
          title={t.welcomeTitle}
          description={t.welcomeBody}
          action={
            <Link to="/audits/new" className={newAuditLink}>
              {t.newAudit}
            </Link>
          }
        />
      ) : (
        audits.data && (
          <>
            <Block title={t.quickLoad}>
              <div className="flex flex-wrap items-center gap-4">
                <Link to="/audits/new" className={newAuditLink}>
                  {t.newAudit}
                </Link>
                <p className="text-sm text-text-muted">{t.quickLoadHint}</p>
              </div>
            </Block>

            <Block title={t.recent}>
              <ul>
                {recent.map((a) => (
                  <li key={a.id}>
                    <Link to={`/audits/${a.id}/summary`} className={row}>
                      <span className="min-w-0 max-w-full truncate font-medium" title={a.nombre}>{a.nombre}</span>
                      <span className="min-w-0 max-w-full truncate text-text-muted" title={a.cliente || dict.layout.noClient}>{a.cliente || dict.layout.noClient}</span>
                      <span className="text-text-muted">{formatDate(a.fecha, lang)}</span>
                      <StatusBadge estado={a.estado} />
                      <span className="ml-auto text-text-muted">{t.findingsCount(a.finding_count)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Block>

            {dash.isError && <p role="alert">{t.dashboardError}</p>}
            {dash.isLoading && <p role="status">{dict.app.loading}</p>}
            {dash.data && (
              <>
                <Block title={t.attention}>
                  {dash.data.atencion.length === 0 ? (
                    <EmptyState title={t.nothingUrgent} description={t.nothingUrgentHint} />
                  ) : (
                    <ul>
                      {dash.data.atencion.map(({ audit, altas }) => (
                        <li key={audit.id}>
                          <Link to={findingsHref(audit.id, { criticidad: 'Alta', estado: 'pendientes' })} className={row}>
                            <span className="min-w-0 max-w-full truncate font-medium" title={audit.nombre}>{audit.nombre}</span>
                            <span className="min-w-0 max-w-full truncate text-text-muted" title={audit.cliente || dict.layout.noClient}>{audit.cliente || dict.layout.noClient}</span>
                            <span className="ml-auto inline-flex items-center gap-2">
                              <span>{altas}</span>{" "}
                              <SeverityBadge value="Alta" />
                            </span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </Block>

                <Block title={t.progress}>
                  <ul>
                    {dash.data.progreso_clientes.map((c) => {
                      const prev = c.abiertos_anterior
                      const tr = c.anterior && prev != null ? trend(prev, c.abiertos_actual) : null
                      return (
                        <li key={c.client_id}>
                          <Link
                            to={c.anterior ? `/progress?a=${c.anterior.id}&b=${c.actual.id}` : `/progress?b=${c.actual.id}`}
                            className={row}
                          >
                            <span className="min-w-0 max-w-full truncate font-medium" title={c.nombre}>{c.nombre}</span>
                            {tr && prev != null ? (
                              <span className="ml-auto">
                                {t.openCount(prev, c.abiertos_actual)}{' '}
                                <span aria-hidden="true">{tr.icon}</span> {tr.text}
                              </span>
                            ) : (
                              <span className="ml-auto text-text-muted">
                                <span>{t.firstAudit}</span> · {t.openNow(c.abiertos_actual)}
                              </span>
                            )}
                          </Link>
                        </li>
                      )
                    })}
                  </ul>
                </Block>
              </>
            )}
          </>
        )
      )}
    </section>
  )
}
