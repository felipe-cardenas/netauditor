import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useLocation, useNavigate } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { ComparePage } from '../pages/ComparePage'
import { mockFetch, renderApp } from './helpers'

const audits = [
  { id: 2, nombre: 'Nueva', cliente: 'Cliente Demo', fecha: '2026-12-02T10:00:00', descripcion: '', estado: 'completada', device_count: 4, finding_count: 5 },
  { id: 1, nombre: 'Vieja', cliente: 'Cliente Demo', fecha: '2026-11-01T10:00:00', descripcion: '', estado: 'completada', device_count: 3, finding_count: 3 },
]
const f = (id: number, hostname: string, criticidad: string, hallazgo: string) => ({
  id, audit_id: 2, device_id: 1, hostname, regla_id: 'R1', categoria: 'Seguridad', subcategoria: '',
  criticidad, hallazgo, impacto: '', evidencia: '', comando_origen: 'show run', recomendacion: '',
  confianza: 'Alta', requiere_validacion_manual: false, motivo_validacion: '', regla_origen: '',
})
const comparison = {
  audit_a: audits[1],
  audit_b: audits[0],
  summary: {
    findings_new_count: 3, findings_resolved_count: 1, findings_persistent_count: 1,
    devices_new_count: 1, devices_removed_count: 2,
    audit_a_severity: {}, audit_b_severity: {}, audit_a_category: {}, audit_b_category: {},
    devices_a: 5, devices_b: 4,
    severity_breakdown: [
      { criticidad: 'Alta', audit_a_count: 1, audit_b_count: 3 },
      { criticidad: 'Media', audit_a_count: 2, audit_b_count: 1 },
      { criticidad: 'Baja', audit_a_count: 0, audit_b_count: 0 },
    ],
    category_breakdown: [{ categoria: 'Seguridad', audit_a_count: 3, audit_b_count: 4 }],
    total_a: 3, total_b: 4,
    estado_b: { abierto: 4, aceptado: 0, falso_positivo: 0, corregido: 0 }, falsos_positivos_excluidos: 0,
  },
  devices_new: ['SW9'],
  devices_removed: ['SW1', 'SW2'],
  devices_common: [],
  findings_new: [f(10, 'SW3', 'Alta', 'Telnet'), f(11, 'SW4', 'Alta', 'SNMP'), f(12, 'SW5', 'Media', 'NTP')],
  findings_resolved: [f(13, 'SW6', 'Baja', 'Banner')],
  findings_persistent: [],
}

function Probe() {
  const l = useLocation()
  const nav = useNavigate()
  return (
    <>
      <div data-testid="loc">{l.pathname + l.search}</div>
      <button type="button" onClick={() => void nav(-1)}>volver</button>
    </>
  )
}
const urlsOf = (m: ReturnType<typeof mockFetch>) => m.mock.calls.map((c) => String((c[0] as Request).url ?? c[0]))
const ui = (
  <>
    <ComparePage />
    <Probe />
  </>
)
const routes = [
  { path: '/api/audits', body: audits },
  { path: '/api/compare', body: comparison },
]

describe('ComparePage', () => {
  it('rejects the same audit without calling the compare API', async () => {
    const fetchMock = mockFetch(routes)
    renderApp(ui, { route: '/compare' })
    const a = await screen.findByLabelText('Línea base')
    await userEvent.selectOptions(a, '1')
    await userEvent.selectOptions(screen.getByLabelText('Actual'), '1')
    expect(screen.getByRole('button', { name: 'Comparar' })).toBeDisabled()
    expect(screen.getByText('Seleccione dos auditorías diferentes.')).toBeInTheDocument()
    const urls = fetchMock.mock.calls.map((c) => String((c[0] as Request).url ?? c[0]))
    expect(urls.some((u) => u.includes('/api/compare'))).toBe(false)
  })

  it('compares, shows severity deltas, colored category diffs and keeps a and b in the URL', async () => {
    mockFetch(routes)
    renderApp(ui, { route: '/compare' })
    await screen.findByLabelText('Línea base')
    await userEvent.selectOptions(screen.getByLabelText('Línea base'), '1')
    await userEvent.selectOptions(screen.getByLabelText('Actual'), '2')
    await userEvent.click(screen.getByRole('button', { name: 'Comparar' }))
    expect(await screen.findByTestId('delta-Alta')).toHaveTextContent('+2')
    expect(screen.getByTestId('delta-Media')).toHaveTextContent('-1')
    expect(screen.getByText('+1')).toHaveStyle({ color: '#f87171' })
    expect(screen.getByTestId('loc')).toHaveTextContent('/compare?a=1&b=2')
    expect(screen.getByText('Total hallazgos: 3 → 4 | Equipos: 5 → 4')).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Persistentes (0)' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Exportar Comparación a Excel' })).toBeEnabled()
  })

  it('auto-runs from the URL and lists devices inside details', async () => {
    mockFetch(routes)
    renderApp(ui, { route: '/compare?a=1&b=2' })
    const summary = await screen.findByText('Equipos nuevos (1)')
    expect(summary.closest('details')).not.toHaveAttribute('open')
    expect(screen.getByText('SW9')).toBeInTheDocument()
  })

  it('disables export before comparing and shows an alert on error', async () => {
    mockFetch([{ path: '/api/audits', body: audits }, { path: '/api/compare', status: 500, body: {} }])
    renderApp(ui, { route: '/compare' })
    await screen.findByLabelText('Línea base')
    expect(screen.queryByRole('button', { name: 'Exportar Comparación a Excel' })).toBeNull()
    await userEvent.selectOptions(screen.getByLabelText('Línea base'), '1')
    await userEvent.selectOptions(screen.getByLabelText('Actual'), '2')
    await userEvent.click(screen.getByRole('button', { name: 'Comparar' }))
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Error al comparar'))
  })

  it('selects follow the URL after browser Back', async () => {
    mockFetch(routes)
    renderApp(ui, { route: '/compare?a=1&b=2' })
    await screen.findByTestId('delta-Alta')
    await userEvent.selectOptions(screen.getByLabelText('Línea base'), '2')
    await userEvent.selectOptions(screen.getByLabelText('Actual'), '1')
    await userEvent.click(screen.getByRole('button', { name: 'Comparar' }))
    await waitFor(() => expect(screen.getByTestId('loc')).toHaveTextContent('/compare?a=2&b=1'))
    await userEvent.click(screen.getByRole('button', { name: 'volver' }))
    await waitFor(() => expect(screen.getByTestId('loc')).toHaveTextContent('/compare?a=1&b=2'))
    expect(screen.getByLabelText('Línea base')).toHaveValue('1')
    expect(screen.getByLabelText('Actual')).toHaveValue('2')
  })

  it('export calls the xlsx endpoint with a and b', async () => {
    const m = mockFetch([...routes, { path: '/api/compare/export.xlsx', body: {} }])
    const create = vi.fn(() => 'blob:x')
    URL.createObjectURL = create
    URL.revokeObjectURL = vi.fn()
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    renderApp(ui, { route: '/compare?a=1&b=2' })
    await userEvent.click(await screen.findByRole('button', { name: 'Exportar Comparación a Excel' }).then(async (b) => { await waitFor(() => expect(b).toBeEnabled()); return b }))
    await waitFor(() => expect(click).toHaveBeenCalled())
    const hit = urlsOf(m).find((u) => u.includes('/api/compare/export.xlsx')) as string
    expect(hit).toContain('a=1')
    expect(hit).toContain('b=2')
    click.mockRestore()
  })
})

describe('ComparePage - vidrio', () => {
  it('acciones con btn-*, selects con field y KPI de vidrio sin colores claros', async () => {
    mockFetch(routes)
    renderApp(ui, { route: '/compare?a=1&b=2' })
    expect(await screen.findByRole('button', { name: 'Comparar' })).toHaveClass('btn-primary')
    expect(screen.getByRole('button', { name: 'Exportar Comparación a Excel' })).toHaveClass('btn-secondary')
    expect(screen.getByLabelText('Línea base')).toHaveClass('field')
    expect(screen.getByLabelText('Actual')).toHaveClass('field')
    const card = (await screen.findByTestId('delta-Alta')).querySelector('.glass-panel') as HTMLElement
    expect(card).not.toBeNull()
    expect(card.getAttribute('style') ?? '').not.toMatch(/#(c0392b|27ae60|d35400|2980b9|5d6d7e)/i)
    expect(card).not.toHaveClass('text-white')
    expect(document.body.innerHTML).not.toMatch(/dark:|slate-/)
  })
})
