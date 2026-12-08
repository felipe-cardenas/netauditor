import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, renderHook, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TRIAGE_BATCH_MAX, useSetTriage } from '../api/hooks'
import { AuditLayout } from '../components/layout/AuditLayout'
import { en } from '../i18n/en'
import { formatDate, LANG_KEY } from '../i18n/labels'
import { LanguageProvider } from '../i18n/LanguageProvider'
import { mockFetch, renderApp } from '../test/helpers'
import { ToastProvider } from '../ui/Toast'
import { FindingsPage } from './FindingsPage'
import { findingsHref, parseFindingsParams } from './findings/useFindingsParams'
import { HomePage } from './HomePage'
import { SummaryPage } from './SummaryPage'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  localStorage.clear()
})

function Loc() {
  const l = useLocation()
  return <div data-testid="loc">{l.pathname + l.search}</div>
}

function renderFindings(route: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <LanguageProvider>
        <ToastProvider>
          <MemoryRouter initialEntries={[route]}>
            <Loc />
            <Routes>
              <Route path="/audits/:id/findings" element={<FindingsPage />} />
            </Routes>
          </MemoryRouter>
        </ToastProvider>
      </LanguageProvider>
    </QueryClientProvider>,
  )
}

const mk = (id: number, o: Record<string, unknown> = {}) => ({
  id, audit_id: 3, device_id: 1, hostname: 'sw-core', regla_id: 'SEC-001', categoria: 'Seguridad', subcategoria: 'Telnet',
  criticidad: 'Alta', hallazgo: `Hallazgo ${id}`, impacto: '', evidencia: '', comando_origen: 'show run',
  recomendacion: '', confianza: 'Alta', requiere_validacion_manual: false, motivo_validacion: '', regla_origen: '',
  objeto: '', estado: 'abierto', nota: '', heredado: false, origen_audit_id: null, origen_audit_nombre: null, reaparecido_de: null, ...o,
})

const findingsRoutes = (findings: unknown[]) => [
  { path: '/api/audits/3/findings', body: findings },
  { path: '/api/audits/3/devices', body: [] },
  { method: 'POST', path: '/api/xlsx', body: {} },
]

describe('filtro pendientes (punto 1)', () => {
  it('parsea y escribe estado=pendientes', () => {
    expect(parseFindingsParams(new URLSearchParams('estado=pendientes')).estado).toBe('pendientes')
    expect(findingsHref(2, { criticidad: 'Alta', estado: 'pendientes' })).toBe('/audits/2/findings?criticidad=Alta&estado=pendientes')
  })

  it('chip Pendientes pide estado=pendientes a la API (ES/EN)', async () => {
    const fn = mockFetch(findingsRoutes([mk(1)]))
    const user = userEvent.setup()
    const { unmount } = renderFindings('/audits/3/findings')
    await screen.findByText('Hallazgo 1')
    await user.click(within(screen.getByRole('group', { name: 'Estado' })).getByRole('button', { name: 'Pendientes' }))
    expect(screen.getByTestId('loc').textContent).toBe('/audits/3/findings?estado=pendientes')
    await waitFor(() =>
      expect(fn.mock.calls.some(([i]) => i instanceof Request && new URL(i.url).searchParams.get('estado') === 'pendientes')).toBe(true),
    )
    unmount()
    localStorage.setItem(LANG_KEY, 'en')
    renderFindings('/audits/3/findings?estado=pendientes')
    await screen.findByText('Hallazgo 1')
    expect(screen.getByRole('button', { name: en.findings.estado.pendientes })).toHaveAttribute('aria-pressed', 'true')
  })
})

describe('filtro heredado (punto 3)', () => {
  it('heredado=1 se parsea, se escribe y se ignora si es otro valor', () => {
    expect(parseFindingsParams(new URLSearchParams('heredado=1')).heredado).toBe(true)
    expect(parseFindingsParams(new URLSearchParams('heredado=si')).heredado).toBeUndefined()
    expect(findingsHref(3, { estado: 'todos', heredado: true })).toBe('/audits/3/findings?estado=todos&heredado=1')
    expect(findingsHref(3, { heredado: false })).toBe('/audits/3/findings')
  })

  it('la lista muestra solo los heredados y el chip se puede quitar', async () => {
    mockFetch(findingsRoutes([
      mk(1, { heredado: true, estado: 'aceptado', origen_audit_id: 2, origen_audit_nombre: 'Previa' }),
      mk(2),
      mk(3, { heredado: true, estado: 'falso_positivo', origen_audit_id: 2, origen_audit_nombre: 'Previa' }),
    ]))
    const user = userEvent.setup()
    renderFindings('/audits/3/findings?estado=todos&heredado=1&vista=lista')
    expect(await screen.findByText('Hallazgo 1')).toBeInTheDocument()
    expect(screen.getByText('Hallazgo 3')).toBeInTheDocument()
    expect(screen.queryByText('Hallazgo 2')).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '2 hallazgos' })).toBeInTheDocument()
    const chips = screen.getByRole('group', { name: 'Filtros activos' })
    expect(within(chips).getByText('Solo heredados')).toBeInTheDocument()
    await user.click(within(chips).getByRole('button', { name: /Solo heredados|Quitar/ }))
    expect(screen.getByTestId('loc').textContent).toBe('/audits/3/findings?estado=todos&vista=lista')
    expect(await screen.findByText('Hallazgo 2')).toBeInTheDocument()
  })

  it('el contador del encabezado enlaza a la lista de heredados con objetivo táctil >= 24 px', async () => {
    mockFetch([{
      path: '/api/audits/3',
      body: { id: 3, nombre: 'Aud', cliente: 'Demo Corp', fecha: '2026-12-03T10:00:00', descripcion: '', estado: 'completado',
        device_count: 1, finding_count: 2, client_id: 1, previous_audit_id: null, heredados: 2, descartados: 1 },
    }])
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <LanguageProvider>
          <MemoryRouter initialEntries={['/audits/3/summary']}>
            <Routes>
              <Route path="/audits/:id" element={<AuditLayout />}>
                <Route path="summary" element={<div />} />
              </Route>
            </Routes>
          </MemoryRouter>
        </LanguageProvider>
      </QueryClientProvider>,
    )
    const link = await screen.findByRole('link', { name: '2 heredados' })
    expect(link).toHaveAttribute('href', '/audits/3/findings?estado=todos&heredado=1')
    expect(link).toHaveClass('min-h-6')
    // anillo de foco de las pestañas no recortado (punto 14)
    expect(screen.getByRole('navigation', { name: /pestañas|secciones/i })).toHaveClass('pb-1')
  })
})

describe('exportación Excel traducida (punto 4)', () => {
  beforeEach(() => {
    URL.createObjectURL = vi.fn(() => 'blob:x')
    URL.revokeObjectURL = vi.fn()
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  })

  it('en EN el estado sale traducido, no como clave cruda', async () => {
    localStorage.setItem(LANG_KEY, 'en')
    const fn = mockFetch(findingsRoutes([mk(1, { estado: 'falso_positivo' }), mk(2, { estado: 'corregido' }), mk(3)]))
    const user = userEvent.setup()
    renderFindings('/audits/3/findings?estado=todos&vista=lista')
    await screen.findByText('Hallazgo 1')
    await user.click(screen.getByRole('button', { name: en.table.exportExcel }))
    await waitFor(() => expect(fn.mock.calls.some(([i]) => i instanceof Request && i.url.endsWith('/api/xlsx'))).toBe(true))
    const call = fn.mock.calls.find(([i]) => i instanceof Request && i.url.endsWith('/api/xlsx'))!
    const body = (await (call[0] as Request).clone().json()) as { rows: Record<string, unknown>[] }
    expect(body.rows.map((r) => r.estado).sort()).toEqual(['False positive', 'Fixed', 'Open'])
  })
})

describe('triage en lotes de <= 1000 (punto 11)', () => {
  it('trocea 2500 ids en 3 peticiones y suma updated', async () => {
    const sizes: number[] = []
    vi.stubGlobal('fetch', vi.fn(async (input: Request) => {
      const body = (await input.clone().json()) as { finding_ids: number[] }
      sizes.push(body.finding_ids.length)
      return new Response(JSON.stringify({ updated: body.finding_ids.length }), { status: 200, headers: { 'content-type': 'application/json' } })
    }))
    const client = new QueryClient()
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>
    const { result } = renderHook(() => useSetTriage(3), { wrapper })
    const ids = Array.from({ length: 2500 }, (_, i) => i + 1)
    let res: { updated: number } | undefined
    await act(async () => {
      res = await result.current.mutateAsync({ finding_ids: ids, estado: 'aceptado', nota: null })
    })
    expect(TRIAGE_BATCH_MAX).toBe(1000)
    expect(sizes).toEqual([1000, 1000, 500])
    expect(res).toEqual({ updated: 2500 })
  })
})

describe('búsqueda incluye objeto (punto 12)', () => {
  it('q encuentra por interfaz', async () => {
    mockFetch(findingsRoutes([mk(1, { objeto: 'Gi0/24' }), mk(2, { objeto: 'Gi0/1' })]))
    renderFindings('/audits/3/findings?q=gi0%2F24&vista=lista')
    expect(await screen.findByText('Hallazgo 1')).toBeInTheDocument()
    expect(screen.queryByText('Hallazgo 2')).not.toBeInTheDocument()
  })
})

describe('Inicio: carga, errores, fechas y copy (puntos 7 y 13)', () => {
  const audit = { id: 1, nombre: 'Sede 1', cliente: 'Demo Corp', client_id: 1, previous_audit_id: null, fecha: '2026-12-01T10:00:00',
    descripcion: '', estado: 'completado', device_count: 2, finding_count: 3, descartados: 0, heredados: 0 }
  const home = () => renderApp(<LanguageProvider><HomePage /></LanguageProvider>)

  it('un fallo del tablero no parece "Nada urgente"', async () => {
    mockFetch([{ path: '/api/audits', body: [audit] }, { path: '/api/dashboard', status: 500, body: {} }])
    home()
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo cargar el tablero')
    expect(screen.queryByText('Nada urgente')).not.toBeInTheDocument()
  })

  it('un fallo de las auditorías muestra error, no la bienvenida', async () => {
    mockFetch([{ path: '/api/audits', status: 500, body: {} }, { path: '/api/dashboard', body: { atencion: [], progreso_clientes: [] } }])
    home()
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudieron cargar las auditorías.')
    expect(screen.queryByText('Aún no hay auditorías')).not.toBeInTheDocument()
  })

  it('muestra carga mientras tanto y fechas con formatDate', async () => {
    mockFetch([
      { path: '/api/audits', body: [audit] },
      { path: '/api/dashboard', body: { atencion: [], progreso_clientes: [
        { client_id: 1, nombre: 'Demo Corp', actual: audit, anterior: null, abiertos_actual: 2, abiertos_anterior: null },
      ] } },
    ])
    home()
    expect(screen.getAllByRole('status').length).toBeGreaterThan(0)
    expect(await screen.findByText(formatDate(audit.fecha, 'es'))).toBeInTheDocument()
    expect(screen.getByText(/2 pendientes/)).toBeInTheDocument()
  })

  it('copy coherente en EN: pending y dismissed', () => {
    expect(en.home.openNow(2)).toBe('2 pending')
    expect(en.home.openCount(5, 2)).toBe('pending: 5 → 2')
    expect(en.summary.discarded(2)).toBe('2 dismissed')
    expect(en.layout.discardedCount(2)).toContain('dismissed')
  })
})

describe('Resumen: enlace de descartados con objetivo táctil (punto 6)', () => {
  it('tiene min-h-6', async () => {
    mockFetch([
      { path: '/api/audits/3/summary', body: {
        audit: { id: 3, nombre: 'Aud', cliente: 'Demo Corp', fecha: '2026-12-01T10:00:00', descripcion: '', estado: 'completado', device_count: 3, finding_count: 2 },
        total_equipos: 3, total_hallazgos: 2, por_criticidad: { Alta: 2, Media: 0, Baja: 0 }, por_categoria: [],
        top_equipos: [], top_reglas: [], completitud: 80, limitaciones: [], descartados: 3,
      } },
      { path: '/api/audits/3/coverage', body: { global: { porcentaje: 80, encontrados: 8, total: 10 }, equipos: [{ hostname: 'SW1' }], faltantes: [] } },
    ])
    renderApp(<LanguageProvider><SummaryPage /></LanguageProvider>, { route: '/audits/3/summary', path: '/audits/:id/summary' })
    const link = await screen.findByRole('link', { name: '3 descartados' })
    expect(link).toHaveClass('inline-flex', 'min-h-6')
  })
})
