import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import App from '../App'
import { es } from '../i18n/es'
import { FakeWebSocket } from './FakeWebSocket'
import { mockFetch } from './helpers'

const audit = {
  id: 3,
  nombre: 'Auditoría Sede Central',
  cliente: 'Cliente Demo',
  fecha: '2026-12-01T10:00:00',
  descripcion: '',
  estado: 'completada',
  device_count: 12,
  finding_count: 5,
}

function renderRoute(route: string) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[route]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('Inicio', () => {
  it('shows title, subtitle and the new-audit action when the db is empty', async () => {
    mockFetch([
      { path: '/api/audits', body: [] },
      { path: '/api/dashboard', body: { atencion: [], progreso_clientes: [] } },
    ])
    renderRoute('/')
    expect(screen.getByRole('heading', { name: es.app.name })).toBeInTheDocument()
    expect(screen.getByText(es.home.subtitle)).toBeInTheDocument()
    const main = screen.getByRole('main')
    expect(await within(main).findByRole('link', { name: es.home.newAudit })).toHaveAttribute('href', '/audits/new')
  })
})

describe('Menú global', () => {
  it('lists the global links in order, with the logo link and no audit group', () => {
    mockFetch([])
    renderRoute('/')
    const nav = screen.getByRole('navigation', { name: es.nav.label })
    const links = within(nav).getAllByRole('link')
    expect(links[0]).toHaveAccessibleName(es.nav.home)
    expect(links[0]).toHaveAttribute('href', '/')
    const rest = links.slice(2) // logo + botón «+ Nueva auditoría» (fuera de la lista global)
    const expected = [...es.nav.global, es.nav.settings] // Ajustes va al pie
    expect(rest.map((a) => a.getAttribute('aria-label'))).toEqual(expected.map((i) => i.label))
    expect(rest.map((a) => a.getAttribute('href'))).toEqual(expected.map((i) => i.to))
    expect(within(nav).queryByRole('group', { name: es.layout.sidebar })).not.toBeInTheDocument()
    expect(screen.getAllByRole('heading', { name: es.app.name })).toHaveLength(1)
  })

  it('does not mark Auditorías active on /audits/new, and the new-audit button is not a nav list item', () => {
    mockFetch([])
    renderRoute('/audits/new')
    const nav = screen.getByRole('navigation', { name: es.nav.label })
    expect(within(nav).getByRole('link', { name: 'Auditorías' })).not.toHaveAttribute('aria-current')
    expect(within(nav).getByRole('link', { name: es.nav.newAudit })).toHaveAttribute('href', '/audits/new')
    expect(within(nav).queryByRole('group', { name: es.layout.sidebar })).not.toBeInTheDocument()
  })
})

describe('AuditLayout', () => {
  it('shows the audit tabs in order, the audit name and the client header', async () => {
    mockFetch([{ path: '/api/audits/3', body: audit }])
    renderRoute('/audits/3/summary')
    const tabs = await screen.findByRole('navigation', { name: es.layout.tabsLabel })
    const links = within(tabs).getAllByRole('link')
    expect(links.map((a) => a.textContent)).toEqual(es.nav.audit.map((i) => i.label))
    expect(links.map((a) => a.getAttribute('href'))).toEqual(es.nav.audit.map((i) => `/audits/3/${i.to}`))
    expect(await screen.findByRole('heading', { level: 1, name: 'Auditoría Sede Central' })).toBeInTheDocument()
    expect(screen.getByText('Cliente Demo')).toBeInTheDocument()
  })

  it('truncates a long audit name in the sidebar recents and keeps the full name in title', async () => {
    const nombre = 'N'.repeat(120)
    mockFetch([
      { path: '/api/audits/3', body: { ...audit, nombre } },
      { path: '/api/audits', body: [{ ...audit, nombre }] },
    ])
    renderRoute('/audits/3/summary')
    const nav = screen.getByRole('navigation', { name: es.nav.label })
    const el = await within(nav).findByText(nombre)
    expect(el).toHaveClass('truncate')
    expect(el.closest('a')).toHaveAttribute('title', nombre)
  })

  it('tab navigation activates the right route', async () => {
    mockFetch([
      { path: '/api/audits/3', body: audit },
      { path: '/api/audits/3/devices', body: [] },
      { path: '/api/audits/3/findings', body: [] },
    ])
    renderRoute('/audits/3/summary')
    const tabs = await screen.findByRole('navigation', { name: es.layout.tabsLabel })
    const user = userEvent.setup()
    await user.click(within(tabs).getByRole('link', { name: 'Equipos' }))
    expect(await screen.findByRole('heading', { name: 'Equipos Detectados' })).toBeInTheDocument()
    // El encabezado y las pestañas no se remontan al cambiar de pestaña.
    const after = screen.getByRole('navigation', { name: es.layout.tabsLabel })
    expect(after).toBe(tabs)
    expect(within(after).getByRole('link', { name: 'Equipos' })).toHaveAttribute('aria-current', 'page')
    expect(within(after).getByRole('link', { name: 'Resumen' })).not.toHaveAttribute('aria-current')
    await user.click(within(after).getByRole('link', { name: 'Hallazgos' }))
    expect(await screen.findByRole('heading', { name: 'Hallazgos' })).toBeInTheDocument()
  })
})

describe('Audit list', () => {
  it('asks for confirmation before deleting and refreshes the list', async () => {
    let rows = [audit]
    const fetchMock = mockFetch([
      { path: '/api/audits', body: () => rows },
      {
        method: 'DELETE',
        path: '/api/audits/3',
        status: 204,
      },
    ])
    fetchMock.mockImplementation(
      ((orig) => async (input: RequestInfo | URL, init?: RequestInit) => {
        const res = await orig(input, init)
        const req = input instanceof Request ? input : null
        if ((req?.method ?? init?.method) === 'DELETE') rows = []
        return res
      })(fetchMock.getMockImplementation()!),
    )
    renderRoute('/audits')
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: es.audits.menuLabel('Auditoría Sede Central') }))
    await user.click(screen.getByRole('menuitem', { name: es.audits.delete }))
    // Cancelar el diálogo no borra nada.
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: es.ui.cancel }))
    expect(within(screen.getByRole('main')).getByText('Auditoría Sede Central')).toBeInTheDocument()
    expect(fetchMock.mock.calls.some(([i]) => (i as Request).method === 'DELETE')).toBe(false)

    // Confirmar oculta la fila de inmediato; el DELETE real se envía al agotarse el plazo de deshacer.
    await user.click(screen.getByRole('button', { name: es.audits.menuLabel('Auditoría Sede Central') }))
    await user.click(screen.getByRole('menuitem', { name: es.audits.delete }))
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: es.audits.delete }))
    await waitFor(() => expect(screen.getByText(es.audits.empty)).toBeInTheDocument(), { timeout: 8000 })
    expect(fetchMock.mock.calls.some(([i]) => (i as Request).method === 'DELETE')).toBe(true)
  }, 15000)
})

describe('Nueva Auditoría', () => {
  it('shows the config link and no static flow block', () => {
    mockFetch([])
    renderRoute('/audits/new')
    expect(screen.getByRole('link', { name: es.newAudit.configLink })).toHaveAttribute('href', '/settings')
    expect(screen.queryByRole('list', { name: es.newAudit.stagesLabel })).not.toBeInTheDocument()
  })

  it('rejects a dropped file that is not a .zip', () => {
    mockFetch([])
    renderRoute('/audits/new')
    const zone = screen.getByText(es.newAudit.dropTitle).closest('div')!
    const bad = new File(['x'], 'notas.txt', { type: 'text/plain' })
    fireEvent.drop(zone, { dataTransfer: { files: [bad] } })
    expect(screen.getByText(es.newAudit.errors.zipInvalid)).toBeInTheDocument()
    expect(screen.queryByText(/notas\.txt/)).not.toBeInTheDocument()
    const ok = new File(['x'], 'datos.zip', { type: 'application/zip' })
    fireEvent.drop(zone, { dataTransfer: { files: [ok] } })
    expect(screen.getByText(/datos\.zip/)).toBeInTheDocument()
    expect(screen.queryByText(es.newAudit.errors.zipInvalid)).not.toBeInTheDocument()
  })

  it('validates with the legacy messages', async () => {
    mockFetch([])
    renderRoute('/audits/new')
    await userEvent.setup().click(screen.getByRole('button', { name: es.newAudit.submit }))
    expect(screen.getByText('Debe ingresar un nombre para la auditoría.')).toBeInTheDocument()
    expect(screen.getByText('Debe seleccionar un archivo ZIP.')).toBeInTheDocument()
  })

  it('sends no client fields when the client is left empty', async () => {
    const fetchMock = mockFetch([
      {
        method: 'POST',
        path: '/api/audits',
        status: 202,
        body: { job_id: 'j1' },
      },
    ])
    const append = vi.spyOn(FormData.prototype, 'append')
    renderRoute('/audits/new')
    const user = userEvent.setup()
    await user.type(screen.getByLabelText(es.newAudit.nombre), 'Mi auditoría')
    await user.upload(screen.getByLabelText(es.newAudit.zip), new File(['z'], 'a.zip', { type: 'application/zip' }))
    await user.click(screen.getByRole('button', { name: es.newAudit.submit }))
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(append.mock.calls.map(([k]) => k)).not.toContain('cliente')
    expect(append.mock.calls.map(([k]) => k)).not.toContain('client_id')
    append.mockRestore()
  })

  it('navigates to the summary when the job finishes', async () => {
    mockFetch([
      {
        method: 'POST',
        path: '/api/audits',
        status: 202,
        body: { job_id: 'j9' },
      },
      { path: '/api/audits/7', body: { ...audit, id: 7 } },
      {
        path: '/api/audits/7/summary',
        body: {
          audit: { ...audit, id: 7 },
          total_equipos: 0,
          total_hallazgos: 0,
          por_criticidad: {},
          por_categoria: [],
          top_equipos: [],
          completitud: null,
          limitaciones: [],
        },
      },
    ])
    renderRoute('/audits/new')
    const user = userEvent.setup()
    await user.type(screen.getByLabelText(es.newAudit.nombre), 'Mi auditoría')
    await user.upload(screen.getByLabelText(es.newAudit.zip), new File(['z'], 'a.zip', { type: 'application/zip' }))
    await user.click(screen.getByRole('button', { name: es.newAudit.submit }))
    await waitFor(() => expect(FakeWebSocket.instances).toHaveLength(1))
    act(() =>
      FakeWebSocket.instances[0].emit({
        job_id: 'j9',
        status: 'done',
        progress: 100,
        message: '',
        audit_id: 7,
      }),
    )
    expect(await screen.findByRole('heading', { name: 'Resumen Ejecutivo' })).toBeInTheDocument()
  })
})

describe('Sidebar - detalles', () => {
  it('en / solo Inicio tiene aria-current, no el enlace del logo', () => {
    mockFetch([])
    renderRoute('/')
    const nav = screen.getByRole('navigation', { name: es.nav.label })
    expect(within(nav).getByRole('link', { name: es.nav.home })).not.toHaveAttribute('aria-current')
    expect(within(nav).getByRole('link', { name: 'Inicio' })).toHaveAttribute('aria-current', 'page')
    expect(nav.querySelectorAll('[aria-current="page"]')).toHaveLength(1)
  })

  it('las auditorías recientes se ocultan con el menú colapsado', async () => {
    mockFetch([{ path: '/api/audits', body: [audit] }])
    renderRoute('/')
    const nav = screen.getByRole('navigation', { name: es.nav.label })
    const link = await within(nav).findByRole('link', { name: audit.nombre })
    expect(link.closest('div')).toHaveClass('hidden', 'lg:block')
  })
})
