import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CategoryBar } from '../components/charts/CategoryBar'
import { AuditLayout } from '../components/layout/AuditLayout'
import { RulesTable } from '../components/rules/RulesTable'
import { DataTable } from '../components/table/DataTable'
import { DetailPanel } from '../components/topology/DetailPanel'
import { RulesPage } from '../pages/RulesPage'
import { SettingsPage } from '../pages/SettingsPage'
import { mockFetch, renderApp } from '../test/helpers'
import { ToastProvider, useToast } from './Toast'

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function Trigger({ withAction = false }: { withAction?: boolean }) {
  const toast = useToast()
  return (
    <button type="button" onClick={() => toast.show('Hecho', withAction ? { action: { label: 'Deshacer', onClick: () => {} } } : undefined)}>
      lanzar
    </button>
  )
}

function renderToast(withAction = false) {
  return render(
    <ToastProvider>
      <Trigger withAction={withAction} />
    </ToastProvider>,
  )
}

describe('Toast pausable', () => {
  it('toast no se cierra con el puntero encima y sí después', () => {
    vi.useFakeTimers()
    renderToast()
    fireEvent.click(screen.getByRole('button', { name: 'lanzar' }))
    const toast = screen.getByText('Hecho').parentElement!
    fireEvent.pointerEnter(toast)
    act(() => {
      vi.advanceTimersByTime(6000)
    })
    expect(screen.getByText('Hecho')).toBeInTheDocument()
    fireEvent.pointerLeave(toast)
    act(() => {
      vi.advanceTimersByTime(4900)
    })
    expect(screen.getByText('Hecho')).toBeInTheDocument()
    act(() => {
      vi.advanceTimersByTime(200)
    })
    expect(screen.queryByText('Hecho')).not.toBeInTheDocument()
  })

  it('toast se pausa con el foco en su botón de acción', () => {
    vi.useFakeTimers()
    renderToast(true)
    fireEvent.click(screen.getByRole('button', { name: 'lanzar' }))
    const action = screen.getByRole('button', { name: 'Deshacer' })
    act(() => action.focus())
    act(() => {
      vi.advanceTimersByTime(8000)
    })
    expect(screen.getByText('Hecho')).toBeInTheDocument()
    act(() => action.blur())
    act(() => {
      vi.advanceTimersByTime(5100)
    })
    expect(screen.queryByText('Hecho')).not.toBeInTheDocument()
  })

  it('useToast sin provider avisa una vez en dev', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    render(
      <>
        <Trigger />
        <Trigger />
      </>,
    )
    fireEvent.click(screen.getAllByRole('button', { name: 'lanzar' })[0])
    expect(warn).toHaveBeenCalledTimes(1)
  })
})

describe('Migas', () => {
  it('la última miga tiene aria-current="page"', async () => {
    mockFetch([
      {
        path: '/api/audits/3',
        body: { id: 3, nombre: 'Auditoría Sede Central', cliente: 'Cliente Demo', fecha: '2026-12-01T10:00:00', descripcion: '', estado: 'completada', device_count: 1, finding_count: 0 },
      },
    ])
    renderApp(<AuditLayout />, { route: '/audits/3', path: '/audits/:id' })
    const nav = await screen.findByRole('navigation', { name: 'Ruta de navegación' })
    const items = await within(nav).findAllByRole('listitem')
    const last = items[items.length - 1]
    expect(last).toHaveAttribute('aria-current', 'page')
    expect(last).toHaveTextContent('Auditoría Sede Central')
    expect(nav.querySelectorAll('[aria-current]')).toHaveLength(1)
  })
})

interface R {
  id: number
  hostname: string
}

describe('DataTable (Fase 2)', () => {
  const cols = [{ key: 'id' }, { key: 'hostname' }]
  const wrapTable = (rows: R[], extra: Partial<Parameters<typeof DataTable<R>>[0]> = {}) => (
    <DataTable rows={rows} columns={cols} storageKey="kf2" exportName="X" {...extra} />
  )

  it('el hover no queda pegado al cambiar las filas', () => {
    mockFetch([])
    const a = [{ id: 1, hostname: 'sw-a' }, { id: 2, hostname: 'sw-b' }]
    const b = [{ id: 3, hostname: 'sw-c' }, { id: 4, hostname: 'sw-d' }]
    // Mismo árbol de componentes: con clave por índice los nodos de fila se reutilizan al cambiar las filas.
    function Harness() {
      const [rows, setRows] = useState(a)
      return (
        <>
          <button type="button" onClick={() => setRows(b)}>cambiar</button>
          {wrapTable(rows)}
        </>
      )
    }
    const { container } = renderApp(<Harness />)
    const first = container.querySelector('tbody tr') as HTMLElement
    fireEvent.mouseEnter(first)
    // El hover es CSS (clase), nunca estilo inline que pueda quedar pegado.
    expect(first.className).toContain('row-hover')
    expect(first.style.backgroundColor).toBe('')
    fireEvent.click(screen.getByRole('button', { name: 'cambiar' }))
    expect(container.querySelector('tbody tr')).toBe(first)
    for (const tr of container.querySelectorAll('tbody tr')) {
      expect((tr as HTMLElement).style.backgroundColor).toBe('')
    }
  })

  it('onRowActivate con Enter', async () => {
    mockFetch([])
    const onRowActivate = vi.fn()
    const rows = [{ id: 1, hostname: 'sw-a' }, { id: 2, hostname: 'sw-b' }]
    const user = userEvent.setup()
    const { container } = renderApp(wrapTable(rows, { onRowActivate, rowKey: (r) => r.id }))
    const tr = container.querySelectorAll('tbody tr')[1] as HTMLElement
    expect(tr).toHaveAttribute('tabindex', '0')
    tr.focus()
    await user.keyboard('{Enter}')
    expect(onRowActivate).toHaveBeenCalledWith(rows[1])
    await user.keyboard(' ')
    expect(onRowActivate).toHaveBeenCalledTimes(2)
    await user.click(tr)
    expect(onRowActivate).toHaveBeenCalledTimes(3)
  })

  it('sin onRowActivate las filas no son enfocables', () => {
    mockFetch([])
    const { container } = renderApp(wrapTable([{ id: 1, hostname: 'x' }]))
    expect(container.querySelector('tbody tr')).not.toHaveAttribute('tabindex')
  })
})

const RULE = {
  id: 'SEC-001', enabled: true, categoria: 'Seguridad', subcategoria: 'SNMP', criticidad: 'Alta',
  descripcion: 'Telnet habilitado en todas las líneas VTY y además una descripción muy larga '.repeat(4).trim(),
  impacto: '', recomendacion: '', confianza: 'Alta', requiere_validacion_manual: false, motivo_validacion: '',
  condicion: { tipo: 'regex', comando: 'show running-config', patron: 'telnet' }, _origin: 'package', modified: false,
}

describe('RulesTable / CategoryBar / DetailPanel', () => {
  it('RulesTable: descripción completa sin depender de title', async () => {
    mockFetch([{ path: '/api/rules', body: [RULE] }])
    renderApp(<RulesTable />)
    const cell = (await screen.findByText(RULE.descripcion)).closest('td')!
    expect(cell.className).not.toMatch(/\btruncate\b/)
    expect(cell.className + (cell.firstElementChild?.className ?? '')).toMatch(/line-clamp-2/)
    expect(cell).not.toHaveAttribute('title')
  })

  it('CategoryBar tiene tabla alternativa sr-only', () => {
    const { container } = renderApp(
      <CategoryBar data={[{ categoria: 'Seguridad', cantidad: 4 }, { categoria: 'Interfaces', cantidad: 2 }]} onSelect={() => {}} />,
    )
    const table = container.querySelector('table.sr-only') as HTMLElement
    expect(table).not.toBeNull()
    const rows = within(table).getAllByRole('row')
    expect(rows.map((r) => r.textContent)).toEqual(expect.arrayContaining(['Interfaces2', 'Seguridad4']))
  })

  it('CategoryBar: la tabla sr-only no contiene nada enfocable y los botones visibles sí', async () => {
    const onSelect = vi.fn()
    const { container } = renderApp(
      <CategoryBar data={[{ categoria: 'Seguridad', cantidad: 4 }, { categoria: 'Interfaces', cantidad: 2 }]} onSelect={onSelect} />,
    )
    const table = container.querySelector('table.sr-only') as HTMLElement
    expect(within(table).queryAllByRole('button')).toHaveLength(0)
    const btn = screen.getByRole('button', { name: /^Seguridad/ })
    expect(table.contains(btn)).toBe(false)
    expect(btn.className).toMatch(/focus-ring/)
    btn.focus()
    expect(btn).toHaveFocus()
    await userEvent.keyboard('{Enter}')
    expect(onSelect).toHaveBeenCalledWith('Seguridad')
  })

  it('DetailPanel de Topología usa SeverityBadge', async () => {
    mockFetch([
      {
        path: '/api/audits/9/devices/5',
        body: {
          device: { id: 5, hostname: 'SW1' }, inventory: null, interfaces: [],
          findings: [{ id: 2, criticidad: 'Alta', hallazgo: 'Telnet activo', recomendacion: '' }],
        },
      },
    ])
    const node = {
      id: 'sw1', hostname: 'SW1', type: 'switch_l3', model: 'C9300', platform: 'IOS-XE', layer: 'core',
      layer_overridden: false, audited: true, device_id: 5, findings: {}, position: { x: 0, y: 0 },
    } as never
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const { container } = render(
      <QueryClientProvider client={client}>
        <MemoryRouter><DetailPanel auditId={9} selection={{ kind: 'node', node }} /></MemoryRouter>
      </QueryClientProvider>,
    )
    await screen.findByText('Telnet activo')
    // La insignia de SeverityBadge es una píldora redondeada con punto decorativo.
    expect(container.querySelector('h5 span.rounded-full')).not.toBeNull()
  })
})

describe('Confirmaciones con ConfirmDialog', () => {
  const PROFILE = {
    rules: { security: true, interfaces: true, stp: true, routing: true, hardware: true, inventory: true, logging: true, wireless: true },
    analysis: { redact_sensitive: true, skip_invalid_files: true, parse_tech_support: false },
    coverage: { expected_commands: [] },
  }

  it('restaurar reglas y restaurar perfil usan ConfirmDialog', async () => {
    const confirm = vi.spyOn(window, 'confirm')
    const m = mockFetch([
      { path: '/api/rules', body: [RULE] },
      { path: '/api/config/audit-profile', body: PROFILE },
      { path: '/api/config/module-commands', body: {} },
      { method: 'POST', path: '/api/rules/reset', body: [RULE] },
      { method: 'POST', path: '/api/config/audit-profile/reset', body: PROFILE },
    ])
    const user = userEvent.setup()
    const view = renderApp(<SettingsPage />)
    // Perfil
    await user.click(await screen.findByRole('button', { name: 'Restaurar Defaults' }))
    let dialog = await screen.findByRole('alertdialog')
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(m.mock.calls.some(([i]) => (i as Request).method === 'POST')).toBe(false)
    await user.click(screen.getByRole('button', { name: 'Restaurar Defaults' }))
    dialog = await screen.findByRole('alertdialog')
    await user.click(within(dialog).getByRole('button', { name: 'Restaurar' }))
    await vi.waitFor(() => expect(m.mock.calls.some(([i]) => (i as Request).url.endsWith('/audit-profile/reset'))).toBe(true))
    // Reglas
    view.unmount()
    renderApp(<RulesPage />)
    await user.click(await screen.findByRole('button', { name: '↻ Restaurar reglas incluidas' }))
    dialog = await screen.findByRole('alertdialog')
    await user.click(within(dialog).getByRole('button', { name: 'Restaurar' }))
    await vi.waitFor(() => expect(m.mock.calls.some(([i]) => (i as Request).url.endsWith('/api/rules/reset'))).toBe(true))
    expect(confirm).not.toHaveBeenCalled()
  })
})
