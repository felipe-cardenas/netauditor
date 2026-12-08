import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { RulesPage } from '../pages/RulesPage'
import { SettingsPage } from '../pages/SettingsPage'
import { mockFetch, renderApp, type MockRoute } from './helpers'

const PROFILE = {
  rules: { security: true, interfaces: true, stp: true, routing: true, hardware: true, inventory: true, logging: true, wireless: true },
  analysis: { redact_sensitive: true, skip_invalid_files: true, parse_tech_support: false },
  coverage: { expected_commands: [] },
}
const MODULE_COMMANDS = {
  security: ['show running-config', 'show ip ssh'],
  interfaces: ['show interfaces status', 'show ip ssh'],
  stp: ['show spanning-tree'],
  routing: ['show ip route'],
  hardware: ['show version'],
  inventory: ['show version', 'show inventory'],
  logging: ['show logging'],
  wireless: ['show ap summary'],
}
const rule = (over: Record<string, unknown>) => ({
  id: 'SEC-001', enabled: true, categoria: 'Seguridad', subcategoria: 'SNMP', criticidad: 'Alta',
  descripcion: 'Telnet habilitado', impacto: '', recomendacion: '', confianza: 'Alta',
  requiere_validacion_manual: false, motivo_validacion: '',
  condicion: { tipo: 'regex', comando: 'show running-config', patron: 'telnet' },
  _origin: 'package', modified: false, ...over,
})
const RULES = [
  rule({}),
  rule({ id: 'INT-001', categoria: 'Interfaces', criticidad: 'Media', descripcion: 'Errores CRC altos', _origin: 'user', modified: true }),
  rule({ id: 'WRL-001', categoria: 'Wireless', criticidad: 'Baja', descripcion: 'SSID abierto', enabled: false }),
]

function routes(extra: MockRoute[] = []): MockRoute[] {
  return [
    ...extra,
    { path: '/api/config/audit-profile', body: PROFILE },
    { path: '/api/config/module-commands', body: MODULE_COMMANDS },
    { path: '/api/rules', body: RULES },
  ]
}
const render = () => renderApp(<SettingsPage />, { route: '/settings', path: '/settings' })
const renderRules = () => renderApp(<RulesPage />, { route: '/rules', path: '/rules' })
const bodyOf = async (call: unknown[]) => (call[0] as Request).clone().json()
const callsTo = (m: ReturnType<typeof mockFetch>, method: string, path: string) =>
  m.mock.calls.filter((c) => (c[0] as Request).method === method && new URL((c[0] as Request).url).pathname === path)

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('SettingsPage - parametros', () => {
  it('shows the modules with tooltips, analysis options and the full preview', async () => {
    mockFetch(routes())
    render()
    expect(screen.getByRole('heading', { name: 'Perfil' })).toBeInTheDocument()
    expect(screen.getByText('Configuración Adaptativa de Auditoría')).toBeInTheDocument()
    expect(await screen.findByRole('checkbox', { name: 'Seguridad' })).toBeChecked()
    expect(screen.getByTitle('Telnet, SSH, SNMP, HTTP, AAA, NTP, VTY, passwords.')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Intentar parsear show tech-support (puede ser lento) (no disponible)' })).not.toBeChecked()
    await waitFor(() => expect(screen.getByTestId('commands-preview')).toHaveTextContent('Módulos seleccionados (8)'))
    expect(screen.getByTestId('commands-preview')).toHaveTextContent('Comandos esperados (9):')
  })

  it('updates the preview when a module is toggled (deduplicated commands)', async () => {
    mockFetch(routes())
    const user = userEvent.setup()
    render()
    await screen.findByTestId('commands-preview')
    await user.click(screen.getByRole('checkbox', { name: 'Seguridad' }))
    const preview = screen.getByTestId('commands-preview')
    expect(preview).toHaveTextContent('Módulos seleccionados (7): interfaces, stp, routing, hardware, inventory, logging, wireless')
    expect(preview).not.toHaveTextContent('show running-config')
    expect(preview).toHaveTextContent('- show ip ssh')
    for (const n of ['Interfaces', 'STP / Capa 2', 'Routing / HA', 'Hardware / Salud', 'Inventario', 'Monitoreo', 'Wireless']) {
      await user.click(screen.getByRole('checkbox', { name: n }))
    }
    expect(screen.getByTestId('commands-preview')).toHaveTextContent('No hay módulos seleccionados.')
  })

  it('marks the options the analysis does not honour as unavailable and disabled', async () => {
    mockFetch(routes())
    render()
    await screen.findByTestId('commands-preview')
    for (const n of [/Omitir archivos no válidos/, /Intentar parsear show tech-support/]) {
      const box = screen.getByRole('checkbox', { name: n })
      expect(box).toBeDisabled()
      expect(box.closest('label')).toHaveTextContent('(no disponible)')
    }
    expect(screen.getByRole('checkbox', { name: /Redactar información sensible/ })).toBeEnabled()
  })

  it('Guardar Configuración PUTs the profile with derived expected commands', async () => {
    const m = mockFetch(routes([{ method: 'PUT', path: '/api/config/audit-profile', body: PROFILE }]))
    const user = userEvent.setup()
    render()
    await screen.findByTestId('commands-preview')
    await user.click(screen.getByRole('checkbox', { name: 'Wireless' }))
    await user.click(screen.getByRole('button', { name: 'Guardar Configuración' }))
    await waitFor(() => expect(callsTo(m, 'PUT', '/api/config/audit-profile')).toHaveLength(1))
    const sent = await bodyOf(callsTo(m, 'PUT', '/api/config/audit-profile')[0])
    expect(sent.rules.wireless).toBe(false)
    expect(sent.rules.security).toBe(true)
    expect(sent.analysis.parse_tech_support).toBe(false)
    expect(sent.coverage.expected_commands).toEqual([
      'show running-config', 'show ip ssh', 'show interfaces status', 'show spanning-tree',
      'show ip route', 'show version', 'show inventory', 'show logging',
    ])
    expect(await screen.findByText('Configuración guardada.')).toBeInTheDocument()
  })

  it('shows the backend detail when saving the profile fails', async () => {
    mockFetch(routes([{ method: 'PUT', path: '/api/config/audit-profile', status: 422, body: { detail: 'Perfil inválido: x' } }]))
    const user = userEvent.setup()
    render()
    await screen.findByTestId('commands-preview')
    await user.click(screen.getByRole('button', { name: 'Guardar Configuración' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Perfil inválido: x')
  })

  it('Cancelar discards local changes', async () => {
    mockFetch(routes())
    const user = userEvent.setup()
    render()
    await screen.findByTestId('commands-preview')
    await user.click(screen.getByRole('checkbox', { name: 'Seguridad' }))
    expect(screen.getByRole('checkbox', { name: 'Seguridad' })).not.toBeChecked()
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(screen.getByRole('checkbox', { name: 'Seguridad' })).toBeChecked()
  })

  it('Restaurar Defaults asks for confirmation and applies the reset profile', async () => {
    const reset = { ...PROFILE, analysis: { ...PROFILE.analysis, redact_sensitive: true } }
    const m = mockFetch(routes([{ method: 'POST', path: '/api/config/audit-profile/reset', body: reset }]))
    const user = userEvent.setup()
    render()
    await screen.findByTestId('commands-preview')
    await user.click(screen.getByRole('checkbox', { name: 'Seguridad' }))
    await user.click(screen.getByRole('button', { name: 'Restaurar Defaults' }))
    let dialog = screen.getByRole('alertdialog')
    expect(dialog).toHaveTextContent('¿Restaurar valores por defecto? Se perderá la configuración actual.')
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(callsTo(m, 'POST', '/api/config/audit-profile/reset')).toHaveLength(0)
    await user.click(screen.getByRole('button', { name: 'Restaurar Defaults' }))
    dialog = screen.getByRole('alertdialog')
    await user.click(within(dialog).getByRole('button', { name: 'Restaurar' }))
    await waitFor(() => expect(screen.getByRole('checkbox', { name: 'Seguridad' })).toBeChecked())
    expect(callsTo(m, 'POST', '/api/config/audit-profile/reset')).toHaveLength(1)
  })

  it('shows an error when the profile cannot be loaded', async () => {
    mockFetch([{ path: '/api/config/audit-profile', status: 500 }, { path: '/api/config/module-commands', body: MODULE_COMMANDS }])
    render()
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo cargar la configuración.')
  })
})

describe('RulesPage - reglas', () => {
  beforeEach(() => {
    URL.createObjectURL = vi.fn(() => 'blob:x')
    URL.revokeObjectURL = vi.fn()
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  })
  const openRules = async (m = mockFetch(routes())) => {
    const user = userEvent.setup()
    renderRules()
    await screen.findByText('Telnet habilitado')
    return { user, m }
  }

  it('lists rules, marks user-modified ones and filters by category, criticidad and search', async () => {
    const { user } = await openRules()
    expect(screen.getAllByRole('row')).toHaveLength(4)
    expect(screen.getByLabelText('Regla modificada INT-001')).toBeInTheDocument()
    expect(screen.queryByLabelText('Regla modificada SEC-001')).toBeNull()
    await user.selectOptions(screen.getByLabelText('Categoría:'), 'Wireless')
    expect(screen.getAllByRole('row')).toHaveLength(2)
    await user.selectOptions(screen.getByLabelText('Categoría:'), 'Todas')
    await user.selectOptions(screen.getByLabelText('Criticidad:'), 'Media')
    expect(screen.getByText('Errores CRC altos')).toBeInTheDocument()
    expect(screen.queryByText('Telnet habilitado')).toBeNull()
    await user.selectOptions(screen.getByLabelText('Criticidad:'), 'Todas')
    await user.type(screen.getByPlaceholderText('Buscar por ID o descripción...'), 'ssid')
    expect(screen.getAllByRole('row')).toHaveLength(2)
    expect(screen.getByText('SSID abierto')).toBeInTheDocument()
  })

  it('toggling the checkbox calls /api/rules/enabled immediately and reloads the list', async () => {
    const m = mockFetch(routes([{ method: 'POST', path: '/api/rules/enabled', body: RULES }]))
    const { user } = await openRules(m)
    const before = callsTo(m, 'GET', '/api/rules').length
    await user.click(screen.getByRole('checkbox', { name: 'Habilitar SEC-001' }))
    await waitFor(() => expect(callsTo(m, 'POST', '/api/rules/enabled')).toHaveLength(1))
    expect(await bodyOf(callsTo(m, 'POST', '/api/rules/enabled')[0])).toEqual({ ids: ['SEC-001'], enabled: false })
    await waitFor(() => expect(callsTo(m, 'GET', '/api/rules').length).toBeGreaterThan(before))
    await user.click(screen.getByRole('checkbox', { name: 'Habilitar WRL-001' }))
    await waitFor(() => expect(callsTo(m, 'POST', '/api/rules/enabled')).toHaveLength(2))
    expect(await bodyOf(callsTo(m, 'POST', '/api/rules/enabled')[1])).toEqual({ ids: ['WRL-001'], enabled: true })
  })

  it('imports an Excel file and shows the count and the errors', async () => {
    const m = mockFetch(routes([{ method: 'POST', path: '/api/rules/import', body: { count: 3, errors: ['Fila 4: id vacío'] } }]))
    const { user } = await openRules(m)
    const file = new File(['x'], 'reglas.xlsx')
    await user.upload(screen.getByLabelText('Archivo Excel de reglas'), file)
    expect(await screen.findByText('Importadas/actualizadas: 3 reglas.')).toBeInTheDocument()
    expect(screen.getByText(/Errores \(1\)/)).toBeInTheDocument()
    expect(screen.getByText(/Fila 4: id vacío/)).toBeInTheDocument()
  })

  it('shows the backend detail when the import fails', async () => {
    const m = mockFetch(routes([{ method: 'POST', path: '/api/rules/import', status: 422, body: { detail: 'No se pudo leer el archivo: x' } }]))
    const { user } = await openRules(m)
    await user.upload(screen.getByLabelText('Archivo Excel de reglas'), new File(['x'], 'reglas.xlsx'))
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo leer el archivo: x')
  })

  it('exports the Excel template', async () => {
    const m = mockFetch(routes([{ path: '/api/rules/template.xlsx', body: {} }]))
    const { user } = await openRules(m)
    await user.click(screen.getByRole('button', { name: '⬇ Exportar plantilla Excel' }))
    await waitFor(() => expect(callsTo(m, 'GET', '/api/rules/template.xlsx')).toHaveLength(1))
  })

  it('restores the packaged rules only after confirmation', async () => {
    const m = mockFetch(routes([{ method: 'POST', path: '/api/rules/reset', body: RULES }]))
    const { user } = await openRules(m)
    await user.click(screen.getByRole('button', { name: '↻ Restaurar reglas incluidas' }))
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Cancelar' }))
    expect(callsTo(m, 'POST', '/api/rules/reset')).toHaveLength(0)
    await user.click(screen.getByRole('button', { name: '↻ Restaurar reglas incluidas' }))
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Restaurar' }))
    await waitFor(() => expect(callsTo(m, 'POST', '/api/rules/reset')).toHaveLength(1))
  })

  it('opens the editor from + Nueva Regla and from Editar', async () => {
    const { user } = await openRules()
    await user.click(screen.getByRole('button', { name: '+ Nueva Regla' }))
    const dlg = screen.getByRole('dialog', { name: 'Nueva Regla' })
    await user.click(within(dlg).getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Editar SEC-001' }))
    expect(screen.getByRole('dialog', { name: 'Editar Regla' })).toBeInTheDocument()
    expect(screen.getByLabelText('ID de regla')).toHaveValue('SEC-001')
  })
})

describe('Settings/Rules - vidrio', () => {
  it('acciones con btn-*, Restaurar Defaults con btn-danger y sin clases claras', async () => {
    mockFetch(routes())
    render()
    expect(await screen.findByRole('button', { name: 'Restaurar Defaults' })).toHaveClass('btn-danger')
    expect(screen.getByRole('button', { name: 'Guardar Configuración' })).toHaveClass('btn-primary')
    expect(screen.getByRole('button', { name: 'Cancelar' })).toHaveClass('btn-secondary')
    for (const cb of screen.getAllByRole('checkbox')) expect(cb).toHaveClass('focus-ring')
    expect(document.body.innerHTML).not.toMatch(/dark:|slate-|blue-6/)
    cleanup()
    renderRules()
    await screen.findByText('Telnet habilitado')
    for (const el of [...screen.getAllByRole('combobox'), screen.getByRole('searchbox')]) expect(el).toHaveClass('field')
    expect(screen.getByRole('button', { name: '+ Nueva Regla' })).toHaveClass('btn-secondary')
    expect(document.body.innerHTML).not.toMatch(/dark:|slate-|bg-white/)
  })
})
