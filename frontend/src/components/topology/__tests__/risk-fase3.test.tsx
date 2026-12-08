import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ReactFlowProvider, type NodeProps } from '@xyflow/react'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { components } from '../../../api/schema'
import { TopologyPage } from '../../../pages/TopologyPage'
import { mockFetch } from '../../../test/helpers'
import { CRIT } from '../../../ui/colors'
import { DeviceNode } from '../DeviceNode'
import { DEVICE_TYPE_COLOR, riskBadge } from '../viewStyles'

type TopoNode = components['schemas']['TopoNode']
type TopoLink = components['schemas']['TopoLink']

const mk = (id: string, over: Partial<TopoNode> = {}): TopoNode => ({
  id,
  hostname: id.toUpperCase(),
  type: 'switch_l3',
  model: 'M',
  platform: 'IOS',
  layer: 'core',
  layer_overridden: false,
  audited: true,
  device_id: 7,
  findings: {},
  position: { x: 0, y: 0 },
  ...over,
})

const link = (over: Partial<TopoLink> = {}): TopoLink => ({
  id: 'l1',
  source: 'a',
  target: 'b',
  source_port: 'Gi0/1',
  target_port: 'Gi0/2',
  source_status: 'up',
  target_status: 'down',
  medium: 'fiber',
  bundle: null,
  origin: 'cdp',
  issues: [],
  ...over,
})

function renderNode(n: TopoNode, view: 'classic' | 'audit' = 'audit') {
  const props = { id: n.id, data: { node: n, view, auditId: 5 } } as unknown as NodeProps
  return render(
    <MemoryRouter>
      <ReactFlowProvider>
        <DeviceNode {...props} />
      </ReactFlowProvider>
    </MemoryRouter>,
  )
}

function renderPage(nodes: TopoNode[], links: TopoLink[]) {
  mockFetch([
    { path: '/api/audits/5/topology', body: { audit_id: 5, nodes, links } },
    { method: 'PUT', path: '/api/audits/5/topology/positions', status: 204 },
  ])
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/audits/5/topology']}>
        <Routes>
          <Route path="/audits/:id/topology" element={<TopologyPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
})

describe('riskBadge', () => {
  it('picks highest severity and its count', () => {
    expect(riskBadge({ Media: 3, Alta: 1 })).toEqual({ criticidad: 'Alta', count: 1 })
    expect(riskBadge({ Baja: 2, Media: 0 })).toEqual({ criticidad: 'Baja', count: 2 })
    expect(riskBadge({})).toBeNull()
  })
})

describe('DeviceNode risk badge', () => {
  it('node badge links to findings filtered by device', () => {
    renderNode(mk('sw1', { findings: { Media: 3, Alta: 2 } }))
    const a = screen.getByRole('link', { name: '2 hallazgos Alta' })
    // la insignia dice "2 Alta": la lista filtra por equipo y esa misma criticidad
    expect(a.getAttribute('href')).toBe('/audits/5/findings?criticidad=Alta&device=7')
    expect(a.className).toContain('nodrag')
    expect(a.className).toContain('nopan')
    expect(a.textContent).toBe('2')
    expect(screen.getAllByRole('link')).toHaveLength(1)
  })

  it('singular label and no badge when unaudited or without findings', () => {
    const { unmount } = renderNode(mk('sw1', { findings: { Media: 1 } }))
    expect(screen.getByRole('link', { name: '1 hallazgo Media' })).toBeInTheDocument()
    unmount()
    renderNode(mk('sw2', { audited: false, findings: {} }))
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('firewall node not red', () => {
    expect(DEVICE_TYPE_COLOR.firewall).not.toBe(CRIT.Alta)
    renderNode(mk('fw', { type: 'firewall', findings: { Alta: 1 } }))
    const fills = Array.from(screen.getByTestId('icon-firewall').querySelectorAll('[fill]')).map((e) => e.getAttribute('fill'))
    expect(fills).toContain(DEVICE_TYPE_COLOR.firewall)
    expect(fills).not.toContain(CRIT.Alta)
  })
})

describe('Topology toolbar and table mode', () => {
  it('toolbar arrow-key navigation', async () => {
    renderPage([mk('a'), mk('b')], [])
    const toolbar = await screen.findByRole('toolbar')
    const items = within(toolbar).getAllByRole('radio').concat(within(toolbar).getAllByRole('button'))
    expect(items.length).toBeGreaterThan(3)
    // Un solo punto de tabulación en la barra.
    const stops = Array.from(toolbar.querySelectorAll<HTMLElement>('button, summary')).filter((e) => !e.closest('[data-menu]') && e.tabIndex === 0)
    expect(stops).toHaveLength(1)
    const order = Array.from(toolbar.querySelectorAll<HTMLElement>('button:not([disabled]), summary')).filter((e) => !e.closest('[data-menu]'))
    order[0].focus()
    fireEvent.keyDown(order[0], { key: 'ArrowRight' })
    expect(document.activeElement).toBe(order[1])
    fireEvent.keyDown(order[1], { key: 'End' })
    expect(document.activeElement).toBe(order[order.length - 1])
    fireEvent.keyDown(order[order.length - 1], { key: 'ArrowRight' })
    expect(document.activeElement).toBe(order[0])
    fireEvent.keyDown(order[0], { key: 'ArrowLeft' })
    expect(document.activeElement).toBe(order[order.length - 1])
    fireEvent.keyDown(order[order.length - 1], { key: 'Home' })
    expect(document.activeElement).toBe(order[0])
    expect(order[0].tabIndex).toBe(0)
    expect(order[1].tabIndex).toBe(-1)
  })

  it('links table mode persists and lists links', async () => {
    const nodes = [mk('a', { device_id: 3 }), mk('b', { audited: false, device_id: null })]
    const links = [
      link({
        issues: [
          { finding_id: 1, criticidad: 'Media', texto: 'x', side: 'source' },
          { finding_id: 2, criticidad: 'Alta', texto: 'y', side: 'target' },
        ],
      }),
    ]
    const { unmount } = renderPage(nodes, links)
    const mapBtn = await screen.findByRole('button', { name: 'Mapa' })
    const tableBtn = screen.getByRole('button', { name: 'Tabla de enlaces' })
    expect(mapBtn).toHaveAttribute('aria-pressed', 'true')
    expect(tableBtn).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(tableBtn)
    expect(localStorage.getItem('netauditor.topology.mode')).toBe('table')
    const table = await screen.findByRole('table')
    for (const h of ['Origen', 'Puerto origen', 'Destino', 'Puerto destino', 'Medio', 'Estado', 'Incidencias'])
      expect(within(table).getByRole('columnheader', { name: new RegExp(h) })).toBeInTheDocument()
    const row = within(table).getAllByRole('row')[1]
    expect(within(row).getByRole('link', { name: 'A' }).getAttribute('href')).toBe('/audits/5/findings?device=3')
    expect(within(row).queryByRole('link', { name: 'B' })).toBeNull()
    expect(within(row).getByText('B')).toBeInTheDocument()
    expect(within(row).getByText('Gi0/1')).toBeInTheDocument()
    expect(within(row).getByText(/2.*Alta/)).toBeInTheDocument()
    expect(screen.queryByRole('toolbar')).toBeNull()
    unmount()
    // Tras recargar, se recuerda la tabla.
    renderPage(nodes, links)
    expect(await screen.findByRole('table')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Tabla de enlaces' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Mapa' }))
    await waitFor(() => expect(screen.getByRole('toolbar')).toBeInTheDocument())
    expect(localStorage.getItem('netauditor.topology.mode')).toBe('map')
  })
})
