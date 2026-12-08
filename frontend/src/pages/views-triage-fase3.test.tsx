import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LANG_KEY } from '../i18n/labels'
import { LanguageProvider } from '../i18n/LanguageProvider'
import { mockFetch, renderApp } from '../test/helpers'
import { ComparePage } from './ComparePage'
import { ExportPage } from './ExportPage'
import { parseFindingsParams } from './findings/useFindingsParams'
import { SummaryPage } from './SummaryPage'

const audit = {
  id: 3, nombre: 'Aud', cliente: 'Demo Corp', fecha: '2026-12-01T10:00:00',
  descripcion: '', estado: 'completada', device_count: 3, finding_count: 9,
}
const summary = (descartados: number) => ({
  audit,
  total_equipos: 3,
  total_hallazgos: 2,
  por_criticidad: { Alta: 2, Media: 0, Baja: 0 },
  por_categoria: [{ categoria: 'Seguridad', cantidad: 2 }],
  top_equipos: [],
  top_reglas: [],
  completitud: 80,
  limitaciones: [],
  descartados,
})
const coverage = { global: { porcentaje: 80, encontrados: 8, total: 10 }, equipos: [{ hostname: 'SW1' }], faltantes: [] }
const sumOpts = { route: '/audits/3/summary', path: '/audits/:id/summary' }
const sumRoutes = (descartados: number) => [
  { path: '/api/audits/3/summary', body: summary(descartados) },
  { path: '/api/audits/3/coverage', body: coverage },
]

describe('Resumen con triage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('summary shows descartados link only when >0', async () => {
    mockFetch(sumRoutes(3))
    const first = renderApp(<SummaryPage />, sumOpts)
    const link = await screen.findByRole('link', { name: '3 descartados' })
    expect(link).toHaveAttribute('href', '/audits/3/findings?estado=falso_positivo')
    await userEvent.click(link)
    expect(await screen.findByTestId('findings-page')).toHaveTextContent('/audits/3/findings?estado=falso_positivo')
    first.unmount()

    mockFetch(sumRoutes(0))
    renderApp(<SummaryPage />, sumOpts)
    await screen.findByText('Resumen Ejecutivo')
    expect(screen.queryByText(/descartado/)).not.toBeInTheDocument()
  })

  it('summary drill-down count equals list count', async () => {
    const m = mockFetch([
      ...sumRoutes(1),
      {
        path: '/api/audits/3/findings',
        body: [{ id: 1 }, { id: 2 }],
      },
    ])
    renderApp(<SummaryPage />, sumOpts)
    const kpi = await screen.findByRole('button', { name: /Criticidad Alta/ })
    expect(kpi).toHaveTextContent('2')
    await userEvent.click(kpi)
    const probe = await screen.findByTestId('findings-page')
    const url = new URL(probe.textContent ?? '', 'http://localhost')
    // Sin parámetro `estado`: la lista usa el valor por defecto (vigentes), igual que el Resumen.
    expect(url.searchParams.has('estado')).toBe(false)
    expect(parseFindingsParams(url.searchParams).estado).toBe('vigentes')
    const res = await fetch(`/api/audits/3/findings?criticidad=${url.searchParams.get('criticidad')}`)
    expect(((await res.json()) as unknown[]).length).toBe(2)
    expect(m).toHaveBeenCalled()
  })
})

const audits = [
  { id: 2, nombre: 'Actual', cliente: 'Demo Corp', fecha: '2026-12-02T10:00:00', descripcion: '', estado: 'completada', device_count: 4, finding_count: 5 },
  { id: 1, nombre: 'Base', cliente: 'Demo Corp', fecha: '2026-11-01T10:00:00', descripcion: '', estado: 'completada', device_count: 3, finding_count: 3 },
]
const f = (id: number, hostname: string, regla: string, extra: Record<string, unknown> = {}) => ({
  id, audit_id: 2, device_id: 1, hostname, regla_id: regla, categoria: 'Seguridad', subcategoria: '',
  criticidad: 'Alta', hallazgo: `Hallazgo ${regla}`, impacto: '', evidencia: '', comando_origen: 'show run', recomendacion: '',
  confianza: 'Alta', requiere_validacion_manual: false, motivo_validacion: '', regla_origen: '',
  objeto: '', estado: 'abierto', nota: '', heredado: false, ...extra,
})
const comparison = (fpExcluidos: number) => ({
  audit_a: audits[1],
  audit_b: audits[0],
  summary: {
    findings_new_count: 1, findings_resolved_count: 0, findings_persistent_count: 1,
    devices_new_count: 0, devices_removed_count: 0,
    audit_a_severity: {}, audit_b_severity: {}, audit_a_category: {}, audit_b_category: {},
    devices_a: 3, devices_b: 4,
    severity_breakdown: [
      { criticidad: 'Alta', audit_a_count: 1, audit_b_count: 2 },
      { criticidad: 'Media', audit_a_count: 0, audit_b_count: 0 },
      { criticidad: 'Baja', audit_a_count: 0, audit_b_count: 0 },
    ],
    category_breakdown: [],
    total_a: 1, total_b: 2,
    estado_b: { abierto: 3, aceptado: 2, falso_positivo: 1, corregido: 0 },
    falsos_positivos_excluidos: fpExcluidos,
  },
  devices_new: [], devices_removed: [], devices_common: [],
  findings_new: [f(10, 'SW3', 'SEC-1', { estado: 'aceptado' })],
  findings_resolved: [],
  findings_persistent: [f(11, 'SW4', 'SNMP-1', { heredado: true, origen_audit_nombre: 'Base' })],
})
const cmpRoutes = (fp: number) => [
  { path: '/api/audits', body: audits },
  { path: '/api/clients', body: [] },
  { path: '/api/compare', body: comparison(fp) },
]

describe('Progreso con triage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('progress shows estado counts and fp excluded', async () => {
    mockFetch(cmpRoutes(2))
    renderApp(<ComparePage />, { route: '/compare?a=1&b=2' })
    const report = await screen.findByTestId('compare-report')
    const row = within(screen.getByRole('group', { name: 'Estado de los hallazgos (Actual)' }))
    expect(row.getByTestId('estado-aceptado')).toHaveTextContent('Aceptado 2')
    expect(row.getByTestId('estado-falso_positivo')).toHaveTextContent('Falso positivo 1')
    expect(row.getByTestId('estado-abierto')).toHaveTextContent('Abierto 3')
    expect(row.getByTestId('estado-corregido')).toHaveTextContent('Corregido 0')
    const line = screen.getByText('2 falsos positivos excluidos de Nuevos y Persistentes')
    // La línea va bajo las pestañas: tablist antes que la línea, y la línea antes del panel.
    expect(screen.getByRole('tablist').compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(line.compareDocumentPosition(screen.getByRole('tabpanel')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    // La fila de hallazgos muestra la insignia de triage.
    expect(within(report).getByText('Aceptado', { selector: 'span.rounded-full' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('tab', { name: /Persistentes/ }))
    expect(screen.getByText('Heredado')).toBeInTheDocument()
  })

  it('progress hides fp excluded line when 0', async () => {
    mockFetch(cmpRoutes(0))
    renderApp(<ComparePage />, { route: '/compare?a=1&b=2' })
    await screen.findByTestId('compare-report')
    expect(screen.queryByText(/excluido/)).not.toBeInTheDocument()
  })
})

describe('Entregables con triage', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('nope', { status: 500 })))
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })
  const renderExport = () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    return render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/audits/7/export']}>
          <LanguageProvider>
            <Routes>
              <Route path="/audits/:id/export" element={<ExportPage />} />
            </Routes>
          </LanguageProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    )
  }

  it('deliverables copy mentions fp and accepted sheet (es)', async () => {
    renderExport()
    await waitFor(() => expect(screen.getByRole('group', { name: 'Informe para el cliente' })).toBeInTheDocument())
    expect(within(screen.getByRole('group', { name: 'Informe para el cliente' })).getByText(/Excluye los falsos positivos e incluye la hoja «Riesgos aceptados»\./)).toBeInTheDocument()
    expect(within(screen.getByRole('group', { name: 'Datos' })).getByText(/Incluye todos los hallazgos con su estado\./)).toBeInTheDocument()
    expect(within(screen.getByRole('group', { name: 'Privacidad' })).getByText('Las notas de triage se exportan tal como se escribieron (no se redactan).')).toBeInTheDocument()
  })

  it('deliverables copy mentions fp and accepted sheet (en)', async () => {
    localStorage.setItem(LANG_KEY, 'en')
    renderExport()
    const client = await screen.findByRole('group', { name: 'Client report' })
    expect(within(client).getByText(/Excludes false positives and includes the "Accepted risks" sheet\./)).toBeInTheDocument()
    expect(within(screen.getByRole('group', { name: 'Data' })).getByText(/Includes all findings with their status\./)).toBeInTheDocument()
    expect(within(screen.getByRole('group', { name: 'Privacy' })).getByText('Triage notes are exported as written (not redacted).')).toBeInTheDocument()
  })
})
