import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { CommandOutputDialog } from '../components/CommandOutputDialog'
import { DataTable } from '../components/table/DataTable'
import { HEADER_TOOLTIPS, headerLabel } from '../i18n/columns'
import { es } from '../i18n/es'
import { CRIT } from '../ui/colors'
import { mockFetch, renderApp } from './helpers'

interface R {
  id: number
  hostname: string
  criticidad: string
}
const rows: R[] = [
  { id: 1, hostname: 'sw-b', criticidad: 'Alta' },
  { id: 2, hostname: 'sw-a', criticidad: 'Baja' },
]
const cols = [{ key: 'id' }, { key: 'hostname' }, { key: 'criticidad' }]

describe('headerLabel', () => {
  it('uses the known label or a Title Case fallback', () => {
    expect(headerLabel('hostname')).toBe('Equipo')
    expect(headerLabel('id')).toBe('Id')
    expect(headerLabel('otra_clave')).toBe('Otra Clave')
  })
})

describe('DataTable', () => {
  it('hides and shows columns, and remembers them per storageKey', async () => {
    mockFetch([])
    const user = userEvent.setup()
    const { unmount } = renderApp(<DataTable rows={rows} columns={cols} storageKey="k1" exportName="X" />)
    expect(screen.getByRole('columnheader', { name: 'Equipo' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: es.table.columnsTooltip }))
    await user.click(screen.getByRole('checkbox', { name: 'Equipo' }))
    expect(screen.queryByRole('columnheader', { name: 'Equipo' })).not.toBeInTheDocument()
    unmount()
    renderApp(<DataTable rows={rows} columns={cols} storageKey="k1" exportName="X" />)
    expect(screen.queryByRole('columnheader', { name: 'Equipo' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: es.table.columnsTooltip }))
    await user.click(screen.getByText(es.table.selectAll))
    expect(screen.getByRole('columnheader', { name: 'Equipo' })).toBeInTheDocument()
    await user.click(screen.getByText(es.table.selectNone))
    expect(screen.queryAllByRole('columnheader')).toHaveLength(0)
  })

  it('shows the exact header tooltip for criticidad and sorts on click', async () => {
    mockFetch([])
    const user = userEvent.setup()
    renderApp(<DataTable rows={rows} columns={cols} storageKey="k2" exportName="X" />)
    const th = screen.getByRole('columnheader', { name: /Criticidad/ })
    expect(th).toHaveAttribute(
      'title',
      'Nivel de severidad: Alta (requiere atención inmediata), Media (debe planificarse), Baja (mejora recomendada). Se asigna en la regla YAML.',
    )
    expect(th.getAttribute('title')).toBe(HEADER_TOOLTIPS.criticidad)
    await user.click(within(screen.getByRole('columnheader', { name: /Equipo/ })).getByRole('button'))
    const body = screen.getAllByRole('row').slice(1)
    expect(within(body[0]).getByText('sw-a')).toBeInTheDocument()
  })

  it('exports all columns and the rows in current order', async () => {
    const fetchMock = mockFetch([{ method: 'POST', path: '/api/xlsx', body: {} }])
    const createUrl = vi.fn(() => 'blob:x')
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: createUrl, revokeObjectURL: vi.fn() }))
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const user = userEvent.setup()
    renderApp(<DataTable rows={rows} columns={cols} storageKey="k3" exportName="Hallazgos" />)
    await user.click(within(screen.getByRole('columnheader', { name: /Equipo/ })).getByRole('button'))
    await user.click(screen.getByRole('button', { name: es.table.columnsTooltip }))
    await user.click(screen.getByText(es.table.selectNone))
    await user.click(screen.getByRole('button', { name: es.table.exportExcel }))
    await waitFor(() => expect(createUrl).toHaveBeenCalled())
    const req = fetchMock.mock.calls.map((c) => c[0]).find((r) => r instanceof Request && r.method === 'POST') as Request
    const body = await req.clone().json()
    expect(click).toHaveBeenCalled()
    expect(body.filename).toBe('Hallazgos.xlsx')
    expect(body.columns).toEqual([
      { key: 'id', label: 'Id' },
      { key: 'hostname', label: 'Equipo' },
      { key: 'criticidad', label: 'Criticidad' },
    ])
    expect(body.rows.map((r: R) => r.hostname)).toEqual(['sw-a', 'sw-b'])
  })

  it('renders fewer than 100 rows in the DOM for 2000 rows', () => {
    mockFetch([])
    const many = Array.from({ length: 2000 }, (_, i) => ({ id: i, hostname: `h${i}`, criticidad: 'Alta' }))
    renderApp(<DataTable rows={many} columns={cols} storageKey="k4" exportName="X" />)
    expect(screen.getAllByRole('row').length).toBeLessThan(100)
  })
})

const evidence = (lineas: { texto: string; coincide: boolean }[], extra = {}) => ({
  hostname: 'sw-a',
  comando: 'show version',
  encontrado_salida: true,
  mensaje: null,
  lineas,
  ...extra,
})

describe('DataTable sort headers', () => {
  it('sorts through a button inside the header and sets aria-sort on the th', async () => {
    mockFetch([])
    const user = userEvent.setup()
    renderApp(<DataTable rows={rows} columns={cols} storageKey="k5" exportName="X" />)
    const th = screen.getByRole('columnheader', { name: /Equipo/ })
    expect(th).toHaveAttribute('aria-sort', 'none')
    expect(th).toHaveAttribute('title', HEADER_TOOLTIPS.hostname)
    const btn = within(th).getByRole('button')
    btn.focus()
    await user.keyboard('{Enter}')
    expect(th).toHaveAttribute('aria-sort', 'ascending')
    expect(within(screen.getAllByRole('row')[1]).getByText('sw-a')).toBeInTheDocument()
    await user.keyboard('{Enter}')
    expect(th).toHaveAttribute('aria-sort', 'descending')
  })
})

describe('Findings and command output dialogs', () => {
  it('does not show the previous finding output when the next finding fails', async () => {
    mockFetch([{ path: '/api/audits/3/findings/1/evidence', body: () => evidence([{ texto: 'viejo', coincide: true }]) }])
    function Harness() {
      const [id, setId] = useState(1)
      return (
        <>
          <button type="button" onClick={() => setId(2)}>otro</button>
          <CommandOutputDialog auditId={3} findingId={id} onClose={() => {}} />
        </>
      )
    }
    const user = userEvent.setup()
    renderApp(<Harness />)
    expect(await screen.findByText('>> viejo')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'otro' }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.queryByText('>> viejo')).not.toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: 'sw-a - show version' })).not.toBeInTheDocument()
  })

  it('keeps title and toggle when the completo request fails, and can go back', async () => {
    mockFetch([
      {
        path: '/api/audits/3/findings/9/evidence',
        body: () => evidence([{ texto: 'hit', coincide: true }]),
      },
    ])
    const real = globalThis.fetch
    vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : String(input)
      if (url.includes('modo=completo')) return Promise.resolve(new Response('boom', { status: 500 }))
      return real(input, init)
    })
    const user = userEvent.setup()
    renderApp(<CommandOutputDialog auditId={3} findingId={9} onClose={() => {}} />)
    const hit = await screen.findByText('>> hit')
    expect(hit).toHaveAttribute('data-match', 'true')
    await user.click(screen.getByRole('button', { name: es.commandOutput.showFull }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'sw-a - show version' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: es.commandOutput.showContext }))
    expect(await screen.findByText('>> hit')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('toggling asks for modo=completo', async () => {
    const urls: string[] = []
    mockFetch([
      {
        path: '/api/audits/3/findings/7/evidence',
        body: () => {
          const modo = urls[urls.length - 1]
          return modo?.includes('modo=completo')
            ? evidence([{ texto: 'linea 1', coincide: false }, { texto: 'hit', coincide: true }, { texto: 'linea 3', coincide: false }])
            : evidence([{ texto: 'hit', coincide: true }])
        },
      },
    ])
    const real = globalThis.fetch
    vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
      urls.push(input instanceof Request ? input.url : String(input))
      return real(input, init)
    })
    const user = userEvent.setup()
    renderApp(<CommandOutputDialog auditId={3} findingId={7} onClose={() => {}} />)
    expect(await screen.findByRole('dialog', { name: 'sw-a - show version' })).toBeInTheDocument()
    expect(await screen.findByText('>> hit')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: es.commandOutput.showFull }))
    expect(await screen.findByText('linea 3')).toBeInTheDocument()
    expect(urls.some((u) => u.includes('modo=completo'))).toBe(true)
    expect(screen.getByRole('button', { name: es.commandOutput.showContext })).toBeInTheDocument()
  })

  it('shows the backend message when the output is missing', async () => {
    mockFetch([
      {
        path: '/api/audits/3/findings/8/evidence',
        body: evidence([], { encontrado_salida: false, mensaje: 'No se encontró el equipo sw-a en la base de datos.' }),
      },
    ])
    renderApp(<CommandOutputDialog auditId={3} findingId={8} onClose={() => {}} />)
    expect(await screen.findByText('No se encontró el equipo sw-a en la base de datos.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: es.commandOutput.showFull })).not.toBeInTheDocument()
  })
})

describe('DataTable onRowHover', () => {
  it('calls onRowHover with the hovered row', async () => {
    mockFetch([])
    const onRowHover = vi.fn()
    renderApp(<DataTable rows={rows} columns={cols} storageKey="k-hover" exportName="X" onRowHover={onRowHover} />)
    await userEvent.hover(screen.getAllByRole('row')[2])
    expect(onRowHover).toHaveBeenCalledWith(rows[1])
  })
})

function cssColor(c: string): string {
  const el = document.createElement('span')
  el.style.color = c
  return el.style.color
}

describe('DataTable glass styling', () => {
  it('uses glass-panel container, no glass-strong inside, pill for criticidad and focus rings', () => {
    mockFetch([])
    renderApp(<DataTable rows={rows} columns={cols} storageKey="k-glass" exportName="X" />)
    const scroll = screen.getByTestId('table-scroll')
    expect(scroll).toHaveClass('glass-panel')
    expect(scroll.querySelector('.glass-strong')).toBeNull()
    const cell = screen.getByRole('cell', { name: /^Alta$/ })
    const pill = cell.querySelector('span') as HTMLElement
    expect(pill).not.toBeNull()
    expect(pill.style.color).toBe(cssColor(CRIT.Alta))
    for (const th of screen.getAllByRole('columnheader')) expect(within(th).getByRole('button')).toHaveClass('focus-ring')
    expect(screen.getByRole('button', { name: es.table.columnsTooltip })).toHaveClass('focus-ring')
  })
})

describe('dialog glass styling', () => {
  it('CommandOutputDialog panel is glass-strong with na-dialog-in', () => {
    mockFetch([])
    renderApp(<CommandOutputDialog auditId={3} findingId={1} onClose={() => {}} />)
    const d = screen.getByRole('dialog')
    expect(d).toHaveClass('glass-strong')
    expect(d).toHaveClass('na-dialog-in')
  })
})
