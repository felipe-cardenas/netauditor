import { useEffect } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router'
import { useT } from './i18n/LanguageProvider'
import { AuditLayout } from './components/layout/AuditLayout'
import { Sidebar } from './components/layout/Sidebar'
import { DemoBanner, DemoUploadNotice } from './demo/DemoBanner'
import { IS_DEMO } from './demo/demo'
import { AuditsPage } from './pages/AuditsPage'
import { ComparePage } from './pages/ComparePage'
import { CoveragePage } from './pages/CoveragePage'
import { DevicesPage } from './pages/DevicesPage'
import { ExportPage } from './pages/ExportPage'
import { FindingsPage } from './pages/FindingsPage'
import { HomePage } from './pages/HomePage'
import { NewAuditPage } from './pages/NewAuditPage'
import { RulesPage } from './pages/RulesPage'
import { SettingsPage } from './pages/SettingsPage'
import { SummaryPage } from './pages/SummaryPage'
import { TopologyPage } from './pages/TopologyPage'
import { flushAll, installPageHideFlush } from './pages/audits/pendingDeletes'
import { PageTransition } from './ui/PageTransition'

/** Rutas antiguas: redirigen conservando la query. */
function LegacyRedirect({ to }: { to: string }) {
  const { search } = useLocation()
  return <Navigate to={`${to}${search}`} replace />
}

export default function App() {
  const t = useT()
  const { pathname } = useLocation()
  // Al cambiar de ruta, los borrados deshacibles pendientes se ejecutan al instante.
  useEffect(() => () => flushAll(), [pathname])
  // Al cerrar la pestaña se envían con keepalive (misma base que el cliente de la API).
  useEffect(() => installPageHideFlush(window.location.origin), [])
  return (
    <div className="flex min-h-screen">
      <a
        href="#main"
        onClick={(e) => {
          e.preventDefault()
          document.getElementById('main')?.focus()
        }}
        className="focus-ring sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded-lg focus:bg-surface-raised focus:px-4 focus:py-2 focus:text-sm focus:text-text"
      >
        {t.app.skipToContent}
      </a>
      <Sidebar />
      <main id="main" tabIndex={-1} className="min-w-0 flex-1 p-6 focus:outline-none">
        <DemoBanner />
        <PageTransition>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/audits" element={<AuditsPage />} />
            <Route path="/audits/new" element={IS_DEMO ? <DemoUploadNotice /> : <NewAuditPage />} />
            <Route path="/audits/:id" element={<AuditLayout />}>
              <Route index element={<Navigate to="summary" replace />} />
              <Route path="coverage" element={<CoveragePage />} />
              <Route path="devices" element={<DevicesPage />} />
              <Route path="export" element={<ExportPage />} />
              <Route path="findings" element={<FindingsPage />} />
              <Route path="summary" element={<SummaryPage />} />
              <Route path="topology" element={<TopologyPage />} />
            </Route>
            <Route path="/progress" element={<ComparePage />} />
            <Route path="/rules" element={<RulesPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/compare" element={<LegacyRedirect to="/progress" />} />
            <Route path="/config" element={<LegacyRedirect to="/settings" />} />
          </Routes>
        </PageTransition>
      </main>
    </div>
  )
}
