import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactElement } from 'react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import { en } from '../i18n/en'
import { LANG_KEY } from '../i18n/labels'
import { LanguageProvider } from '../i18n/LanguageProvider'
import { mockFetch, renderApp } from '../test/helpers'
import { ToastProvider } from '../ui/Toast'
import { AuditsPage } from './AuditsPage'
import { ComparePage } from './ComparePage'
import { NewAuditPage } from './NewAuditPage'

// Literales en español (la guardia de i18n impide importar el diccionario es fuera de i18n/ y test/).
const es = {
  newAudit: { nombre: 'Nombre', zip: 'Archivo ZIP', submit: 'Iniciar Procesamiento', cliente: 'Cliente' },
  clients: {
    none: 'Sin cliente',
    listLabel: 'Clientes',
    create: (n: string) => `Crear «${n}»`,
    renameLabel: 'Nuevo nombre',
    renameSave: 'Renombrar',
    pick: 'Elige un cliente de la lista o «Crear».',
    willCreate: (n: string) => `Se creará el cliente «${n}».`,
    exists: 'Ya existe un cliente con ese nombre.',
  },
  audits: {
    searchLabel: 'Buscar auditorías',
    groupCount: (n: number) => `${n} ${n === 1 ? 'auditoría' : 'auditorías'}`,
    renameClient: (n: string) => `Renombrar cliente «${n}»`,
    menuLabel: (n: string) => `Acciones para «${n}»`,
    edit: 'Editar',
    editNombre: 'Nombre',
    editDescripcion: 'Descripción',
    editCliente: 'Cliente',
    editSave: 'Guardar cambios',
  },
  layout: { compareWithPrevious: 'Comparar con anterior', noClient: 'Sin cliente asignado' },
  compare: { auditA: 'Línea base', auditB: 'Actual' },
}

const CLIENTS = [
  { id: 1, nombre: 'ACME Corp', audit_count: 2, last_audit_fecha: '2026-12-01T10:00:00' },
  { id: 2, nombre: 'Beta SA', audit_count: 1, last_audit_fecha: '2026-11-01T10:00:00' },
]
const mk = (id: number, nombre: string, cliente: string, client_id: number | null, extra: object = {}) => ({
  id, nombre, cliente, client_id, previous_audit_id: null, fecha: `2026-12-0${id}T10:00:00`, descripcion: `desc ${id}`,
  estado: 'completado', device_count: 2, finding_count: 1, descartados: 0, heredados: 0, ...extra,
})
const AUDITS = [
  mk(1, 'Sede Norte', 'ACME Corp', 1),
  mk(2, 'Sede Sur', 'Beta SA', 2),
  mk(3, 'Sede Huérfana', '', null),
  mk(4, 'Core Dos', 'ACME Corp', 1, { previous_audit_id: 1 }),
]

function wrap(ui: ReactElement, route = '/') {
  return renderApp(
    <LanguageProvider>
      <ToastProvider>{ui}</ToastProvider>
    </LanguageProvider>,
    { route },
  )
}

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
})

describe.each([
  ['en', en],
  ['es', es],
] as const)('clientes fase 3 (%s)', (lang, d) => {
  const prepare = () => localStorage.setItem(LANG_KEY, lang)

  async function submitNewAudit(user: ReturnType<typeof userEvent.setup>) {
    await user.type(screen.getByLabelText(d.newAudit.nombre), 'Mi auditoria')
    await user.upload(screen.getByLabelText(d.newAudit.zip), new File(['zip'], 'datos.zip', { type: 'application/zip' }))
    await user.click(screen.getByRole('button', { name: d.newAudit.submit }))
  }
  // jsdom/undici no permiten releer un FormData con File desde el Request: se observan los append.
  const spyForm = () => {
    const sent = new Map<string, unknown>()
    vi.spyOn(FormData.prototype, 'append').mockImplementation((k: string, v: unknown) => void sent.set(k, v))
    return sent
  }
  const posted = (fm: ReturnType<typeof mockFetch>) =>
    waitFor(() => expect(fm.mock.calls.some(([i]) => i instanceof Request && i.method === 'POST')).toBe(true))

  it('combobox selects existing, creates new, keyboard only', async () => {
    prepare()
    const sent = spyForm()
    const fm = mockFetch([
      { path: '/api/clients', body: CLIENTS },
      { method: 'POST', path: '/api/audits', status: 202, body: { job_id: 'j1' } },
    ])
    wrap(<NewAuditPage />)
    const user = userEvent.setup()
    const box = await screen.findByRole('combobox', { name: d.newAudit.cliente })
    expect(box).toHaveAttribute('aria-expanded', 'false')
    box.focus()
    await user.keyboard('ac')
    expect(box).toHaveAttribute('aria-expanded', 'true')
    const list = screen.getByRole('listbox', { name: d.clients.listLabel })
    expect(box).toHaveAttribute('aria-controls', list.id)
    expect(within(list).getAllByRole('option').map((o) => o.textContent)).toEqual(['ACME Corp', d.clients.create('ac')])
    await user.keyboard('{ArrowDown}')
    const opt = within(list).getByRole('option', { name: 'ACME Corp' })
    expect(box).toHaveAttribute('aria-activedescendant', opt.id)
    await user.keyboard('{Enter}')
    expect(box).toHaveValue('ACME Corp')
    expect(box).toHaveAttribute('aria-expanded', 'false')
    await submitNewAudit(user)
    await posted(fm)
    expect(sent.get('client_id')).toBe('1')
    expect(sent.has('cliente')).toBe(false)
  })

  it('combobox offers Create for new text and Escape closes', async () => {
    prepare()
    const sent = spyForm()
    const fm = mockFetch([
      { path: '/api/clients', body: CLIENTS },
      { method: 'POST', path: '/api/audits', status: 202, body: { job_id: 'j1' } },
    ])
    wrap(<NewAuditPage />)
    const user = userEvent.setup()
    const box = await screen.findByRole('combobox', { name: d.newAudit.cliente })
    box.focus()
    await user.keyboard('Nueva Empresa')
    const options = screen.getAllByRole('option')
    expect(options[options.length - 1]).toHaveTextContent(d.clients.create('Nueva Empresa'))
    await user.keyboard('{Escape}')
    expect(box).toHaveAttribute('aria-expanded', 'false')
    await user.keyboard('{ArrowDown}')
    expect(box).toHaveAttribute('aria-expanded', 'true')
    await user.keyboard('{ArrowDown}{Enter}')
    expect(box).toHaveValue('Nueva Empresa')
    expect(screen.getByText(d.clients.willCreate('Nueva Empresa'))).toBeInTheDocument()
    await submitNewAudit(user)
    await posted(fm)
    expect(sent.get('cliente')).toBe('Nueva Empresa')
    expect(sent.has('client_id')).toBe(false)
  })

  it('partial text is a draft: not committed and blocks submit with an inline error', async () => {
    prepare()
    const sent = spyForm()
    const fm = mockFetch([
      { path: '/api/clients', body: CLIENTS },
      { method: 'POST', path: '/api/audits', status: 202, body: { job_id: 'j1' } },
    ])
    wrap(<NewAuditPage />)
    const user = userEvent.setup()
    const box = await screen.findByRole('combobox', { name: d.newAudit.cliente })
    box.focus()
    await user.keyboard('ac')
    expect(screen.queryByText(d.clients.willCreate('ac'))).toBeNull()
    expect(box).not.toHaveAttribute('aria-invalid')
    await submitNewAudit(user)
    expect(box).toHaveAttribute('aria-invalid', 'true')
    const msg = screen.getByText(d.clients.pick)
    expect(box.getAttribute('aria-describedby')).toContain(msg.id)
    expect(fm.mock.calls.some(([i]) => i instanceof Request && i.method === 'POST')).toBe(false)
    expect(sent.has('cliente')).toBe(false)
    // al elegir una opción el error desaparece y se puede enviar
    box.focus()
    await user.keyboard('{ArrowDown}')
    await user.click(screen.getByRole('option', { name: 'ACME Corp' }))
    expect(box).not.toHaveAttribute('aria-invalid')
    await user.click(screen.getByRole('button', { name: d.newAudit.submit }))
    await posted(fm)
    expect(sent.get('client_id')).toBe('1')
  })

  it('combobox matches "  acme  CORP" to "ACME Corp"', async () => {
    prepare()
    mockFetch([{ path: '/api/clients', body: CLIENTS }])
    wrap(<NewAuditPage />)
    const user = userEvent.setup()
    const box = await screen.findByRole('combobox', { name: d.newAudit.cliente })
    await screen.findByRole('combobox')
    await waitFor(() => expect(box).toBeEnabled())
    await user.click(box)
    await user.type(box, '  acme  CORP')
    const list = screen.getByRole('listbox')
    expect(within(list).getAllByRole('option').map((o) => o.textContent)).toEqual(['ACME Corp'])
    expect(screen.queryByRole('option', { name: d.clients.create('acme  CORP') })).toBeNull()
    expect(screen.queryByText(/Crear|Create/)).toBeNull()
  })

  it('audits grouped by client with the no-client group last', async () => {
    prepare()
    mockFetch([
      { path: '/api/audits', body: AUDITS },
      { path: '/api/clients', body: CLIENTS },
    ])
    wrap(<AuditsPage />)
    await screen.findByText('Sede Norte')
    const heads = screen.getAllByRole('heading', { level: 2 })
    expect(heads.map((h) => h.textContent)).toEqual(['ACME Corp', 'Beta SA', d.clients.none])
    expect(screen.getByText(d.audits.groupCount(2))).toBeInTheDocument()
    // orden y búsqueda de la fase 2 se mantienen dentro del grupo (fecha desc por defecto)
    const rows = screen.getAllByRole('row').filter((r) => within(r).queryAllByRole('cell').length > 0)
    expect(rows.map((r) => within(r).getAllByRole('cell')[0].textContent)).toEqual(['Core Dos', 'Sede Norte', 'Sede Sur', 'Sede Huérfana'])
    const user = userEvent.setup()
    await user.type(screen.getByRole('searchbox', { name: d.audits.searchLabel }), 'norte')
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['ACME Corp'])
  })

  it('rename shows conflict inline', async () => {
    prepare()
    mockFetch([
      { path: '/api/audits', body: AUDITS },
      { path: '/api/clients', body: CLIENTS },
      { method: 'PATCH', path: '/api/clients/1', status: 409, body: { detail: 'exists' } },
    ])
    wrap(<AuditsPage />)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: d.audits.renameClient('ACME Corp') }))
    const dialog = screen.getByRole('dialog')
    const input = within(dialog).getByLabelText(d.clients.renameLabel)
    expect(input).toHaveValue('ACME Corp')
    await user.clear(input)
    await user.type(input, 'Beta SA')
    await user.click(within(dialog).getByRole('button', { name: d.clients.renameSave }))
    await waitFor(() => expect(input).toHaveAttribute('aria-invalid', 'true'))
    const msg = within(dialog).getByText(d.clients.exists)
    expect(input.getAttribute('aria-describedby')).toContain(msg.id)
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('audit without client', async () => {
    prepare()
    mockFetch([
      { path: '/api/audits', body: AUDITS },
      { path: '/api/clients', body: CLIENTS },
    ])
    const a = wrap(<AuditsPage />)
    const head = (await screen.findAllByRole('heading', { level: 2 })).at(-1)!
    expect(head).toHaveTextContent(d.clients.none)
    // sin cliente no hay "Renombrar cliente"
    expect(screen.getByRole('button', { name: d.audits.renameClient('ACME Corp') })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: d.audits.renameClient('Beta SA') })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: d.audits.renameClient(d.clients.none) })).toBeNull()
    a.unmount()

    mockFetch([
      { path: '/api/audits/3', body: AUDITS[2] },
      { path: '/api/audits', body: AUDITS },
      { path: '/api/clients', body: CLIENTS },
      { path: '/api/audits/3/devices', body: [] },
    ])
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={client}>
        <LanguageProvider>
          <MemoryRouter initialEntries={['/audits/3/devices']}>
            <App />
          </MemoryRouter>
        </LanguageProvider>
      </QueryClientProvider>,
    )
    const label = await screen.findByText(d.layout.compareWithPrevious)
    expect(label).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByText(d.layout.noClient)).toBeInTheDocument()
  })

  it('edit audit changes client', async () => {
    prepare()
    const fm = mockFetch([
      { path: '/api/audits', body: AUDITS },
      { path: '/api/clients', body: CLIENTS },
      { method: 'PATCH', path: '/api/audits/3', body: AUDITS[2] },
    ])
    wrap(<AuditsPage />)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: d.audits.menuLabel('Sede Huérfana') }))
    await user.click(screen.getByRole('menuitem', { name: d.audits.edit }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByLabelText(d.audits.editNombre)).toHaveValue('Sede Huérfana')
    expect(within(dialog).getByLabelText(d.audits.editDescripcion)).toHaveValue('desc 3')
    const box = within(dialog).getByRole('combobox', { name: d.audits.editCliente })
    await user.click(box)
    await user.type(box, 'beta')
    await user.click(within(dialog).getByRole('option', { name: 'Beta SA' }))
    await user.click(within(dialog).getByRole('button', { name: d.audits.editSave }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    const call = fm.mock.calls.find(([i]) => i instanceof Request && i.method === 'PATCH')!
    const req = call[0] as Request
    expect(new URL(req.url).pathname).toBe('/api/audits/3')
    expect(await req.clone().json()).toMatchObject({ nombre: 'Sede Huérfana', descripcion: 'desc 3', client_id: 2 })
  })

  it('progress preselects previous of same client', async () => {
    prepare()
    mockFetch([
      { path: '/api/audits', body: AUDITS },
      { path: '/api/clients', body: CLIENTS },
    ])
    wrap(<ComparePage />, '/progress?b=4')
    const a = await screen.findByLabelText(d.compare.auditA)
    await waitFor(() => expect((a as HTMLSelectElement).value).toBe('1'))
    expect((screen.getByLabelText(d.compare.auditB) as HTMLSelectElement).value).toBe('4')
    const groups = [...a.querySelectorAll('optgroup')].map((g) => g.label)
    expect(groups).toEqual(['ACME Corp', 'Beta SA', d.clients.none])
  })
})
