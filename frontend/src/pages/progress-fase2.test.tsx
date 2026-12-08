import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { ComparePage } from './ComparePage'
import { CRIT, OK, TOKENS } from '../ui/colors'
import { mockFetch, renderApp } from '../test/helpers'

const audits = [
  { id: 2, nombre: 'Actual', cliente: 'Cliente Demo', fecha: '2026-12-02T10:00:00', descripcion: '', estado: 'completada', device_count: 4, finding_count: 5 },
  { id: 1, nombre: 'Base', cliente: '', fecha: '2026-11-01T10:00:00', descripcion: '', estado: 'completada', device_count: 3, finding_count: 3 },
]
const f = (id: number, hostname: string, criticidad: string, hallazgo: string, regla: string) => ({
  id, audit_id: 2, device_id: 1, hostname, regla_id: regla, categoria: 'Seguridad', subcategoria: '',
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
      { criticidad: 'Baja', audit_a_count: 2, audit_b_count: 2 },
    ],
    category_breakdown: [{ categoria: 'Seguridad', audit_a_count: 3, audit_b_count: 4 }],
    total_a: 3, total_b: 4,
    estado_b: { abierto: 4, aceptado: 0, falso_positivo: 0, corregido: 0 }, falsos_positivos_excluidos: 0,
  },
  devices_new: ['SW9'],
  devices_removed: ['SW1', 'SW2'],
  devices_common: [],
  findings_new: [f(10, 'SW3', 'Alta', 'Telnet habilitado', 'SEC-1'), f(11, 'SW4', 'Alta', 'Telnet habilitado', 'SEC-1'), f(12, 'SW5', 'Media', 'NTP sin autenticar', 'NTP-1')],
  findings_resolved: [f(13, 'SW6', 'Baja', 'Banner ausente', 'BAN-1')],
  findings_persistent: [f(14, 'SW7', 'Media', 'SNMP v2', 'SNMP-1')],
}
const routes = [
  { path: '/api/audits', body: audits },
  { path: '/api/compare', body: comparison },
]
const withResult = async () => {
  mockFetch(routes)
  renderApp(<ComparePage />, { route: '/compare?a=1&b=2' })
  return screen.findByTestId('compare-report')
}

describe('Progreso', () => {
  it('selectores "Línea base" → "Actual" con opciones "nombre · fecha · cliente"', async () => {
    mockFetch(routes)
    renderApp(<ComparePage />, { route: '/compare' })
    expect(await screen.findByRole('heading', { name: 'Progreso', level: 1 })).toBeInTheDocument()
    const base = await screen.findByLabelText('Línea base')
    expect(screen.getByLabelText('Actual')).toBeInTheDocument()
    const opts = within(base).getAllByRole('option').map((o) => o.textContent ?? '')
    expect(opts.some((o) => /^Actual · .+ · Cliente Demo$/.test(o))).toBe(true)
    // sin cliente: "nombre · fecha"
    expect(opts.some((o) => /^Base · [^·]+$/.test(o))).toBe(true)
  })

  it('A=B sigue bloqueado', async () => {
    const m = mockFetch(routes)
    renderApp(<ComparePage />, { route: '/compare' })
    await userEvent.selectOptions(await screen.findByLabelText('Línea base'), '1')
    await userEvent.selectOptions(screen.getByLabelText('Actual'), '1')
    expect(screen.getByRole('button', { name: 'Comparar' })).toBeDisabled()
    expect(m.mock.calls.some((c) => String((c[0] as Request).url ?? c[0]).includes('/api/compare'))).toBe(false)
  })

  it('KPI de delta por severidad: ▼ verde si baja, ▲ rojo si sube, neutro si 0', async () => {
    await withResult()
    const alta = screen.getByTestId('delta-Alta')
    const media = screen.getByTestId('delta-Media')
    const baja = screen.getByTestId('delta-Baja')
    expect(alta).toHaveTextContent('+2')
    expect(alta).toHaveTextContent('▲')
    expect(within(alta).getByText(/▲/)).toHaveStyle({ color: CRIT.Alta })
    expect(media).toHaveTextContent('-1')
    expect(within(media).getByText(/▼/)).toHaveStyle({ color: OK })
    expect(baja).toHaveTextContent('=')
    expect(within(baja).getByText(/=/)).toHaveStyle({ color: TOKENS.textMuted })
  })

  it('pestañas Nuevos / Resueltos / Persistentes con role=tablist y flechas', async () => {
    await withResult()
    const list = screen.getByRole('tablist')
    const tabs = within(list).getAllByRole('tab')
    expect(tabs.map((t) => t.textContent)).toEqual(['Nuevos (3)', 'Resueltos (1)', 'Persistentes (1)'])
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true')
    expect(tabs[0]).toHaveAttribute('tabindex', '0')
    expect(tabs[1]).toHaveAttribute('tabindex', '-1')
    expect(screen.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', tabs[0].id)
    tabs[0].focus()
    await userEvent.keyboard('{ArrowRight}')
    expect(tabs[1]).toHaveAttribute('aria-selected', 'true')
    expect(tabs[1]).toHaveFocus()
    await userEvent.keyboard('{End}')
    expect(tabs[2]).toHaveAttribute('aria-selected', 'true')
    await userEvent.keyboard('{ArrowRight}')
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true')
    await userEvent.keyboard('{ArrowLeft}')
    expect(tabs[2]).toHaveAttribute('aria-selected', 'true')
    await userEvent.keyboard('{Home}')
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true')
  })

  it('cada pestaña agrupa por regla con nº de equipos', async () => {
    await withResult()
    const panel = screen.getByRole('tabpanel')
    const row = within(panel).getByText('SEC-1').closest('tr') as HTMLElement
    expect(row).toHaveTextContent('Telnet habilitado')
    expect(row).toHaveTextContent('2 equipos')
    expect(within(panel).getAllByRole('row')).toHaveLength(3) // cabecera + 2 reglas
    await userEvent.click(screen.getByRole('tab', { name: /Resueltos/ }))
    const p2 = screen.getByRole('tabpanel')
    expect(within(p2).getByText('BAN-1').closest('tr')).toHaveTextContent('1 equipo')
  })

  it('Exportar solo con resultado', async () => {
    mockFetch(routes)
    renderApp(<ComparePage />, { route: '/compare' })
    await screen.findByLabelText('Línea base')
    expect(screen.queryByRole('button', { name: /Exportar/ })).toBeNull()
  })

  it('Exportar aparece con resultado', async () => {
    await withResult()
    expect(screen.getByRole('button', { name: /Exportar/ })).toBeInTheDocument()
  })

  it('las tarjetas son KpiCard y los equipos van en <details>', async () => {
    await withResult()
    expect(screen.getByTestId('delta-Alta').querySelector('.glass-panel')).not.toBeNull()
    const det = screen.getAllByText(/Equipos (nuevos|eliminados)/).map((e) => e.closest('details'))
    expect(det.filter(Boolean)).toHaveLength(2)
    await waitFor(() => expect(screen.getByText('SW9')).toBeInTheDocument())
  })
})
