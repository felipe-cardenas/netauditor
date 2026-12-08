import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DevicesPage } from '../pages/DevicesPage'
import { FindingsPage } from '../pages/FindingsPage'
import { mockFetch, renderApp } from './helpers'

const opts = { route: '/audits/3/x', path: '/audits/:id/x' }

const devices = [
  { id: 1, hostname: 'SW-Core', hostname_original: 'sw-core', plataforma: 'ios', tipo_equipo: 'switch', confianza_hostname: 'alta', fuente_hostname: 'prompt_pattern', evidencia_hostname: 'sw-core# show version' },
  { id: 2, hostname: 'rtr-edge', hostname_original: 'rtr-edge', plataforma: 'ios', tipo_equipo: 'router', confianza_hostname: 'media', fuente_hostname: 'filename', evidencia_hostname: 'archivo.txt' },
]

const CATS = ['Seguridad', 'Interfaces', 'STP', 'Routing', 'Hardware', 'Inventario', 'Monitoreo']
const CRITS = ['Alta', 'Media', 'Baja']
const findings = Array.from({ length: 2000 }, (_, i) => ({
  id: i + 1,
  audit_id: 3,
  device_id: 1,
  hostname: `host-${i % 10}`,
  regla_id: `R-${i}`,
  categoria: CATS[i % CATS.length],
  subcategoria: 'sub',
  criticidad: CRITS[i % CRITS.length],
  hallazgo: `Hallazgo número ${i}`,
  impacto: '',
  evidencia: '',
  comando_origen: 'show run',
  recomendacion: '',
  confianza: 'Alta',
  requiere_validacion_manual: i % 2 === 0,
  motivo_validacion: '',
  regla_origen: '',
}))
findings.push({ ...findings[0], id: 5000, categoria: 'Wireless', criticidad: 'Alta', hallazgo: 'Wifi abierto', regla_id: 'W-1', hostname: 'wlc-1' })

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:x')
  URL.revokeObjectURL = vi.fn()
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
})

async function xlsxBody(fn: ReturnType<typeof mockFetch>) {
  const call = fn.mock.calls.find(([input]) => input instanceof Request && new URL(input.url).pathname === '/api/xlsx')
  expect(call).toBeDefined()
  return (await (call![0] as Request).clone().json()) as { filename: string; columns: { key: string; label: string }[]; rows: Record<string, unknown>[] }
}

describe('DevicesPage', () => {
  it('shows columns in order, filters by hostname substring ignoring case and exports Equipos.xlsx', async () => {
    const fn = mockFetch([
      { path: '/api/audits/3/devices', body: devices },
      { method: 'POST', path: '/api/xlsx', body: {} },
    ])
    const user = userEvent.setup()
    renderApp(<DevicesPage />, opts)
    expect(await screen.findByRole('heading', { name: 'Equipos Detectados' })).toBeInTheDocument()
    const heads = screen.getAllByRole('columnheader').map((h) => h.textContent?.trim())
    expect(heads).toEqual(['Hostname', 'Hostname Original', 'Plataforma', 'Tipo', 'Confianza', 'Fuente', 'Evidencia'])
    expect(screen.getAllByText('rtr-edge', { selector: 'td' })).toHaveLength(2)
    expect(screen.getByTitle('sw-core# show version')).toBeInTheDocument()
    await user.type(screen.getByPlaceholderText('Filtrar por hostname...'), 'CORE')
    expect(screen.queryAllByText('rtr-edge', { selector: 'td' })).toHaveLength(0)
    expect(screen.getByText('SW-Core', { selector: 'td' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Exportar a Excel' }))
    await waitFor(() => expect(fn.mock.calls.some(([i]) => i instanceof Request && i.url.endsWith('/api/xlsx'))).toBe(true))
    const body = await xlsxBody(fn)
    expect(body.filename).toBe('Equipos.xlsx')
    expect(body.rows).toHaveLength(1)
  })

  it('shows an alert when the request fails', async () => {
    mockFetch([{ path: '/api/audits/3/devices', status: 500, body: {} }])
    renderApp(<DevicesPage />, opts)
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudieron cargar los equipos.')
  })
})

const fopts = { route: '/audits/3/x?vista=lista', path: '/audits/:id/x' }

describe('FindingsPage', () => {
  const routes = () => [
    { path: '/api/audits/3/findings', body: findings },
    { method: 'POST', path: '/api/xlsx', body: {} },
  ]

  it('combines criticidad, categoria and text filters (AND) with no extra API calls, Wireless included', async () => {
    const fn = mockFetch(routes())
    const user = userEvent.setup()
    renderApp(<FindingsPage />, fopts)
    expect(await screen.findByRole('heading', { name: 'Hallazgos' })).toBeInTheDocument()
    await screen.findByText('Hallazgo número 0')
    const heads = screen.getAllByRole('columnheader').map((h) => h.textContent?.trim())
    // Fase 3: casilla de selección al inicio (fuera de la exportación) y columna Estado (triage) al final.
    expect(heads).toEqual(['Selección', 'Regla', 'Hallazgo', 'Criticidad', 'Equipo', 'Categoría', 'Subcategoría', 'Confianza', 'Requiere Validación', 'Estado'])
    const callsBefore = fn.mock.calls.length
    const crit = screen.getByLabelText('Criticidad')
    const cat = screen.getByLabelText('Categoría')
    expect(within(cat).getAllByRole('option').map((o) => o.textContent)).toEqual(['Todas', 'Seguridad', 'Interfaces', 'STP', 'Routing', 'Hardware', 'Inventario', 'Monitoreo', 'Wireless'])
    await user.selectOptions(cat, 'Wireless')
    expect(screen.getByText('Wifi abierto')).toBeInTheDocument()
    expect(screen.queryByText('Hallazgo número 0')).not.toBeInTheDocument()
    await user.selectOptions(cat, 'Seguridad')
    await user.selectOptions(crit, 'Alta')
    // i % 7 == 0 y i % 3 == 0 -> múltiplos de 21; el primero es el 0
    expect(screen.getByText('Hallazgo número 0')).toBeInTheDocument()
    expect(screen.queryByText('Hallazgo número 7')).not.toBeInTheDocument()
    await user.type(screen.getByLabelText('Buscar'), 'número 21')
    expect(screen.getByText('Hallazgo número 21')).toBeInTheDocument()
    expect(screen.queryByText('Hallazgo número 0')).not.toBeInTheDocument()
    expect(fn.mock.calls.length).toBe(callsBefore)
  })

  it('colors criticidad and shows Sí/No', async () => {
    mockFetch(routes())
    renderApp(<FindingsPage />, fopts)
    const cell = await screen.findAllByText('Alta', { selector: 'td span' })
    expect(cell[0]).toHaveStyle({ color: '#f87171' })
    const baja = screen.getAllByText('Baja', { selector: 'td span' })[0]
    expect(baja).toHaveStyle({ color: '#60a5fa' })
    expect(screen.getAllByText('Sí').length).toBeGreaterThan(0)
    expect(screen.getAllByText('No').length).toBeGreaterThan(0)
  })

  it('exports only the filtered rows as Hallazgos.xlsx', async () => {
    const fn = mockFetch(routes())
    const user = userEvent.setup()
    renderApp(<FindingsPage />, fopts)
    await screen.findByText('Hallazgo número 0')
    await user.selectOptions(screen.getByLabelText('Categoría'), 'Wireless')
    await user.click(screen.getByRole('button', { name: 'Exportar a Excel' }))
    await waitFor(() => expect(fn.mock.calls.some(([i]) => i instanceof Request && i.url.endsWith('/api/xlsx'))).toBe(true))
    const body = await xlsxBody(fn)
    expect(body.filename).toBe('Hallazgos.xlsx')
    expect(body.rows).toHaveLength(1)
    expect(body.rows[0].hallazgo).toBe('Wifi abierto')
    expect(body.rows[0].requiere_validacion_manual).toBe('Sí')
  })

  it('Enter on a row opens the detail panel with evidence; no hover tooltip nor double click any more', async () => {
    const fn = mockFetch([
      ...routes(),
      {
        path: '/api/audits/3/findings/5000/evidence',
        body: { hostname: 'wlc-1', comando: 'show run', encontrado_salida: true, mensaje: null, lineas: [{ texto: 'ssid open', coincide: true }, { texto: 'otra', coincide: false }] },
      },
    ])
    const user = userEvent.setup()
    renderApp(<FindingsPage />, fopts)
    await screen.findByText('Hallazgo número 0')
    await user.selectOptions(screen.getByLabelText('Categoría'), 'Wireless')
    const row = screen.getByText('Wifi abierto').closest('tr')!
    await user.hover(row)
    expect(row.getAttribute('title')).toBeNull()
    const evidenceCalls = () => fn.mock.calls.filter(([i]) => i instanceof Request && i.url.includes('/evidence')).length
    expect(evidenceCalls()).toBe(0)
    await user.dblClick(row)
    expect(screen.queryByRole('dialog', { name: 'wlc-1 - show run' })).not.toBeInTheDocument()
    row.focus()
    await user.keyboard('{Enter}')
    const panel = await screen.findByRole('dialog', { name: 'Wifi abierto' })
    expect(await within(panel).findByText(/ssid open/)).toHaveTextContent('>> ssid open')
    await user.click(within(panel).getByRole('button', { name: 'Ver salida completa' }))
    expect(await screen.findByRole('dialog', { name: 'wlc-1 - show run' })).toBeInTheDocument()
  })

  it('shows an alert when the request fails', async () => {
    mockFetch([{ path: '/api/audits/3/findings', status: 500, body: {} }])
    renderApp(<FindingsPage />, fopts)
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudieron cargar los hallazgos.')
  })
})

describe('FindingsPage evidence failure', () => {
  it('shows an alert inside the panel when the evidence request fails', async () => {
    mockFetch([
      { path: '/api/audits/3/findings', body: findings },
      { path: '/api/audits/3/findings/5000/evidence', status: 500, body: {} },
    ])
    const user = userEvent.setup()
    renderApp(<FindingsPage />, fopts)
    await screen.findByText('Hallazgo número 0')
    await user.selectOptions(screen.getByLabelText('Categoría'), 'Wireless')
    screen.getByText('Wifi abierto').closest('tr')!.focus()
    await user.keyboard('{Enter}')
    const panel = await screen.findByRole('dialog', { name: 'Wifi abierto' })
    expect(await within(panel).findByRole('alert')).toHaveTextContent('No se pudo cargar la evidencia.')
  })
})
