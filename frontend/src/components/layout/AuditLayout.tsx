import { Link, NavLink, Outlet, useLocation, useMatch, useParams } from 'react-router'
import { useAudit } from '../../api/hooks'
import { useLang, useT } from '../../i18n/LanguageProvider'
import { formatDate } from '../../i18n/labels'
import { findingsHref } from '../../pages/findings/useFindingsParams'
import { Chip } from '../../ui/Chip'
import { StatusBadge } from '../../ui/StatusBadge'

export function AuditLayout() {
  const { id } = useParams()
  const { data, isLoading, isError } = useAudit(Number(id))
  const dict = useT()
  const { lang } = useLang()
  const t = dict.layout
  const { pathname } = useLocation()
  const onExport = useMatch('/audits/:id/export') !== null

  return (
    <div className="min-w-0">
      {isLoading && <p>{dict.app.loading}</p>}
      {isError && <p role="alert">{t.loadError}</p>}
      {data && (
        <header className="glass-panel mb-4 space-y-3 px-4 py-3">
          <nav aria-label={t.breadcrumb} className="text-xs text-text-muted">
            <ol className="flex flex-wrap items-center gap-1.5">
              <li>
                <Link to="/audits" className="focus-ring rounded hover:text-text">
                  {t.breadcrumbRoot}
                </Link>
              </li>
              {data.cliente.trim() !== '' && (
                <>
                  <li aria-hidden="true">/</li>
                  <li>{data.cliente}</li>
                </>
              )}
              <li aria-hidden="true">/</li>
              <li aria-current="page" title={data.nombre} className="max-w-[24rem] truncate text-text">
                {data.nombre}
              </li>
            </ol>
          </nav>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <h1 className="truncate text-xl font-semibold" title={data.nombre}>
                {data.nombre}
              </h1>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-text-muted">
                <StatusBadge estado={data.estado} />
                <Chip>{t.devicesCount(data.device_count)}</Chip>
                {data.heredados > 0 && (
                  <Link to={findingsHref(data.id, { estado: 'todos', heredado: true })} className="focus-ring inline-flex min-h-6 items-center rounded underline hover:text-text">
                    {t.inheritedCount(data.heredados)}
                  </Link>
                )}
                {data.descartados > 0 && (
                  <Link to={findingsHref(data.id, { estado: 'falso_positivo' })} className="focus-ring inline-flex min-h-6 items-center rounded underline hover:text-text">
                    {t.discardedCount(data.descartados)}
                  </Link>
                )}
                <span>{formatDate(data.fecha, lang)}</span>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {data.previous_audit_id != null ? (
                <Link to={`/progress?a=${data.previous_audit_id}&b=${data.id}`} className="btn-secondary focus-ring">
                  {t.compareWithPrevious}
                </Link>
              ) : (
                <span className="flex flex-col items-start gap-0.5">
                  <span aria-disabled="true" className="btn-secondary cursor-not-allowed opacity-50">
                    {t.compareWithPrevious}
                  </span>
                  <span className="text-xs text-text-muted">
                    {data.client_id == null ? t.noClient : t.noPrevious}
                  </span>
                </span>
              )}
              {!onExport && (
                <Link to={`/audits/${data.id}/export`} className="btn-primary focus-ring">
                  {t.exportReport}
                </Link>
              )}
            </div>
          </div>
          <nav aria-label={t.tabsLabel} className="-mx-4 overflow-x-auto border-t border-white/10 px-4 pb-1 pt-2">
            <ul className="flex gap-1">
              {dict.nav.audit.map((tab) => (
                <li key={tab.to} className="shrink-0">
                  <NavLink
                    to={`/audits/${data.id}/${tab.to}`}
                    end
                    className={({ isActive }) =>
                      `focus-ring block whitespace-nowrap border-b-2 px-3 py-1.5 text-sm ${
                        isActive ? 'border-accent font-semibold text-accent' : 'border-transparent text-text-muted hover:text-text'
                      }`
                    }
                  >
                    {tab.label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
        </header>
      )}
      <div key={pathname} className="na-page-in">
        <Outlet />
      </div>
    </div>
  )
}
