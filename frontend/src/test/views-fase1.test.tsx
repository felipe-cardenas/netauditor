import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import { LanguageProvider } from '../i18n/LanguageProvider'
import { LANG_KEY, valueLabel } from '../i18n/labels'
import { es } from '../i18n/es'
import { ComparePage } from '../pages/ComparePage'
import { DevicesPage } from '../pages/DevicesPage'
import { RulesPage } from '../pages/RulesPage'
import { SummaryPage } from '../pages/SummaryPage'
import { ROW_HOVER_BG } from '../components/table/DataTable'
import { SEVERITY_BG_ALPHA } from '../ui/SeverityBadge'
import { blend, contrastRatio } from '../ui/contrast'
import { CRIT, TOKENS } from '../ui/colors'
import { mockFetch, renderApp, type MockRoute } from './helpers'

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.removeItem(LANG_KEY)
})

const audit = {
  id: 3, nombre: 'Auditoría Sede', cliente: 'Cliente', fecha: '2026-12-01T10:00:00',
  descripcion: '', estado: 'completado', device_count: 2, finding_count: 5,
}
const audit2 = { ...audit, id: 4, nombre: 'Otra' }
const devices = [
  { id: 1, hostname: 'SW-Core', hostname_original: 'sw-core', plataforma: 'ios', tipo_equipo: 'switch', confianza_hostname: 'alta', fuente_hostname: '_from_hostname_command', evidencia_hostname: 'hostname SW-Core' },
]
const summary = {
  audit, total_equipos: 2, total_hallazgos: 5, por_criticidad: { Alta: 2, Media: 3, Baja: 0 },
  por_categoria: [{ categoria: 'Seguridad', cantidad: 3 }], top_equipos: [{ hostname: 'SW1', device_id: 1, cantidad: 4, por_criticidad: { Alta: 2, Media: 2, Baja: 0 } }],
  completitud: 87.5, limitaciones: [],
}
const rule = {
  id: 'SEC-001', enabled: true, categoria: 'Seguridad', subcategoria: 'SNMP', criticidad: 'Alta',
  descripcion: 'Telnet habilitado', impacto: '', recomendacion: '', confianza: 'Alta',
  requiere_validacion_manual: false, motivo_validacion: '',
  condicion: { tipo: 'regex', comando: 'show running-config', patron: 'telnet' },
  _origin: 'package', modified: false,
}
const PROFILE = {
  rules: { security: true, interfaces: true, stp: true, routing: true, hardware: true, inventory: true, logging: true, wireless: true },
  analysis: { redact_sensitive: true, skip_invalid_files: true, parse_tech_support: false },
  coverage: { expected_commands: [] },
}
const MODULE_COMMANDS = { security: ['show running-config'], interfaces: [], stp: [], routing: [], hardware: [], inventory: [], logging: [], wireless: [] }

const routes: MockRoute[] = [
  { path: '/api/audits', body: [audit, audit2] },
  { path: '/api/audits/3', body: audit },
  { path: '/api/audits/3/summary', body: summary },
  { path: '/api/audits/3/devices', body: devices },
  { path: '/api/audits/3/findings', body: [] },
  { path: '/api/audits/3/coverage', body: { global: { porcentaje: 50, encontrados: 1, total: 2 }, equipos: [] } },
  { path: '/api/config/audit-profile', body: PROFILE },
  { path: '/api/config/module-commands', body: MODULE_COMMANDS },
  { path: '/api/rules', body: [rule] },
]

describe('vistas fase 1', () => {
  it('Equipos no muestra identificadores internos y capitaliza la confianza', async () => {
    mockFetch(routes)
    renderApp(<DevicesPage />, { route: '/audits/3/devices', path: '/audits/:id/devices' })
    expect(await screen.findByText('Comando hostname')).toBeInTheDocument()
    expect(screen.getByText('Alta')).toBeInTheDocument()
    expect(document.body.textContent).not.toContain('_from_')
  })

  it('valueLabel de fuente_hostname cubre los ids internos y los desconocidos', () => {
    expect(valueLabel('fuente_hostname', '_from_prompt_pattern', 'es')).toBe('Prompt del equipo')
    expect(valueLabel('fuente_hostname', '_from_uptime_line', 'es')).toBe('Línea de uptime')
    expect(valueLabel('fuente_hostname', 'filename_hint', 'es')).toBe('Nombre de archivo')
    expect(valueLabel('fuente_hostname', '_from_hostname_command', 'en')).toBe('Hostname command')
    expect(valueLabel('fuente_hostname', 'filename_fallback', 'en')).toBe('File name')
    expect(valueLabel('fuente_hostname', '_algo_raro', 'es')).toBe('algo_raro')
  })

  it('Reglas: el ID no se parte y la columna Acciones es visible', async () => {
    mockFetch(routes)
    renderApp(<RulesPage />, { route: '/rules', path: '/rules' })
    const idCell = await screen.findByText('SEC-001')
    expect(idCell.closest('td')).toHaveClass('whitespace-nowrap')
    expect(screen.getByRole('columnheader', { name: 'Acciones' })).toBeInTheDocument()
    const edit = screen.getByRole('button', { name: es.config.rules.editLabel('SEC-001') })
    expect(edit.closest('td')).toHaveClass('whitespace-nowrap')
  })

  it('Comparación no preselecciona A = B', async () => {
    mockFetch(routes)
    renderApp(<ComparePage />, { route: '/compare', path: '/compare' })
    const a = (await screen.findByLabelText(es.compare.auditA)) as HTMLSelectElement
    const b = screen.getByLabelText(es.compare.auditB) as HTMLSelectElement
    expect(a.value).toBe('')
    expect(b.value).toBe('')
    expect(screen.getByRole('button', { name: es.compare.run })).toBeDisabled()
    await userEvent.selectOptions(a, '3')
    await userEvent.selectOptions(b, '3')
    expect(screen.getByRole('button', { name: es.compare.run })).toBeDisabled()
    expect(screen.getByText(es.compare.selectDifferent)).toBeInTheDocument()
    await userEvent.selectOptions(b, '4')
    expect(screen.getByRole('button', { name: es.compare.run })).toBeEnabled()
  })

  it('Comparación respeta ?b= de la URL', async () => {
    mockFetch(routes)
    renderApp(<ComparePage />, { route: '/compare?b=3', path: '/compare' })
    const a = (await screen.findByLabelText(es.compare.auditA)) as HTMLSelectElement
    expect(a.value).toBe('')
    expect((screen.getByLabelText(es.compare.auditB) as HTMLSelectElement).value).toBe('3')
  })

  it('Comparación: se puede vaciar A aunque venga en la URL', async () => {
    mockFetch(routes)
    renderApp(<ComparePage />, { route: '/compare?a=3&b=4', path: '/compare' })
    const a = (await screen.findByLabelText(es.compare.auditA)) as HTMLSelectElement
    await waitFor(() => expect(a.value).toBe('3'))
    await userEvent.selectOptions(a, '')
    expect(a.value).toBe('')
    expect(screen.getByRole('button', { name: es.compare.run })).toBeDisabled()
  })

  it('Comparación tiene un solo título y no ofrece Exportar sin resultado', async () => {
    mockFetch(routes)
    renderApp(<ComparePage />, { route: '/compare', path: '/compare' })
    await screen.findByLabelText(es.compare.auditA)
    expect(screen.getAllByRole('heading', { name: es.compare.title })).toHaveLength(1)
    expect(screen.queryByRole('button', { name: es.compare.exportExcel })).toBeNull()
  })

  it('Comparación con resultado: un solo título y Exportar disponible', async () => {
    const cmp = {
      audit_a: audit, audit_b: audit2,
      summary: {
        findings_new_count: 0, findings_resolved_count: 0, findings_persistent_count: 0, devices_new_count: 0, devices_removed_count: 0,
        audit_a_severity: {}, audit_b_severity: {}, audit_a_category: {}, audit_b_category: {}, devices_a: 1, devices_b: 1,
        severity_breakdown: [], category_breakdown: [], total_a: 0, total_b: 0,
        estado_b: { abierto: 0, aceptado: 0, falso_positivo: 0, corregido: 0 }, falsos_positivos_excluidos: 0,
      },
      devices_new: [], devices_removed: [], devices_common: [], findings_new: [], findings_resolved: [], findings_persistent: [],
    }
    mockFetch([...routes, { path: '/api/compare', body: cmp }])
    renderApp(<ComparePage />, { route: '/compare?a=3&b=4', path: '/compare' })
    expect(await screen.findByTestId('compare-report')).toBeInTheDocument()
    expect(screen.getAllByRole('heading', { name: es.compare.title })).toHaveLength(1)
    expect(screen.getByRole('button', { name: es.compare.exportExcel })).toBeInTheDocument()
  })

  const cases: Array<[string, string, (m: HTMLElement) => Promise<unknown>]> = [
    ['Auditorías', '/audits', async (m) => within(m).findByText(audit.nombre)],
    ['Resumen', '/audits/3/summary', async (m) => within(m).findByRole('heading', { name: es.summary.title })],
    ['Hallazgos', '/audits/3/findings', async (m) => within(m).findByRole('heading', { name: es.findings.title })],
    ['Equipos', '/audits/3/devices', async (m) => within(m).findByText('Comando hostname')],
    ['Cobertura', '/audits/3/coverage', async (m) => within(m).findByRole('heading', { name: es.coverage.title })],
    ['Entregables', '/audits/3/export', async (m) => within(m).findByRole('heading', { name: es.exportPage.title })],
    ['Ajustes', '/settings', async (m) => within(m).findByRole('checkbox', { name: 'Seguridad' })],
    ['Nueva auditoría', '/audits/new', async (m) => within(m).findByRole('heading', { name: es.newAudit.title })],
    ['Comparación', '/progress', async (m) => within(m).findByLabelText(es.compare.auditA)],
  ]
  it.each(cases)('%s: como máximo un .btn-primary dentro de <main>', async (_n, route, ready) => {
    mockFetch(routes)
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={client}>
        <LanguageProvider>
          <MemoryRouter initialEntries={[route]}>
            <App />
          </MemoryRouter>
        </LanguageProvider>
      </QueryClientProvider>,
    )
    const main = document.querySelector('main') as HTMLElement
    await ready(main)
    expect(main.querySelectorAll('.btn-primary').length).toBeLessThanOrEqual(1)
    if (route === '/audits/3/export') expect(main.querySelectorAll('.btn-primary')).toHaveLength(1)
    // fuera de la página de exportación el encabezado de la auditoría aporta el único primario
    if (route.startsWith('/audits/3/') && route !== '/audits/3/export') {
      await waitFor(() => expect(main.querySelectorAll('.btn-primary')).toHaveLength(1))
    }
  })

  it('Resumen usa KpiCard con barra de severidad', async () => {
    mockFetch(routes)
    renderApp(<SummaryPage />, { route: '/audits/3/summary', path: '/audits/:id/summary' })
    expect((await screen.findAllByRole('img', { name: /Alta|High/ })).length).toBeGreaterThan(0)
  })

  it('las insignias de severidad mantienen 4.5:1 sobre la fila resaltada de la tabla', () => {
    // fila en hover (constante de DataTable) sobre el panel (--color-surface)
    const row = blend(ROW_HOVER_BG, TOKENS.surface)
    for (const key of ['Alta', 'Media', 'Baja', 'otra'] as const) {
      const color = CRIT[key]
      const pill = blend(`${color}${SEVERITY_BG_ALPHA}`, row)
      expect(contrastRatio(color, pill), key).toBeGreaterThanOrEqual(4.5)
    }
  })
})
