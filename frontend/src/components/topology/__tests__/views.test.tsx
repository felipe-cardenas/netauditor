import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ReactFlow, ReactFlowProvider, type EdgeProps, type NodeProps } from '@xyflow/react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { describe, expect, it } from 'vitest'
import type { components } from '../../../api/schema'
import { es } from '../../../i18n/es'
import { TopologyPage } from '../../../pages/TopologyPage'
import { mockFetch } from '../../../test/helpers'
import { DeviceNode } from '../DeviceNode'
import { LayerBands } from '../LayerBands'
import { LinkEdge } from '../LinkEdge'
import { Legend } from '../Legend'
import { ViewSelector } from '../ViewSelector'
import { edgeStyle, loadView, shouldShowPortLabels, type ViewMode } from '../viewStyles'

type TopoNode = components['schemas']['TopoNode']
type TopoLink = components['schemas']['TopoLink']

const link: TopoLink = {
  id: 'l1',
  source: 'a',
  target: 'b',
  source_port: 'Gi0/1',
  target_port: 'Gi0/2',
  source_status: 'up',
  target_status: 'up',
  medium: 'fiber',
  bundle: null,
  origin: 'cdp',
  issues: [],
}

const node = (id: string, layer: TopoNode['layer'], x: number, y: number, findings: Record<string, number> = {}): TopoNode => ({
  id,
  hostname: id.toUpperCase(),
  type: 'switch_l3',
  model: 'M',
  platform: '',
  layer,
  layer_overridden: false,
  audited: true,
  device_id: 1,
  findings,
  position: { x, y },
})

function renderEdge(l: TopoLink, view: ViewMode, zoom = 1, hovered = false) {
  const props = {
    id: l.id,
    source: l.source,
    target: l.target,
    sourceX: 0,
    sourceY: 0,
    targetX: 100,
    targetY: 0,
    data: { link: l, view, zoom, hovered },
  } as unknown as EdgeProps
  return render(
    <svg>
      <LinkEdge {...props} />
    </svg>,
  )
}

describe('shouldShowPortLabels', () => {
  it('aplica la regla de zoom y de hover', () => {
    expect(shouldShowPortLabels('classic', 0.6, false)).toBe(true)
    expect(shouldShowPortLabels('classic', 0.59, false)).toBe(false)
    expect(shouldShowPortLabels('audit', 1, false)).toBe(true)
    expect(shouldShowPortLabels('layers', 2, false)).toBe(false)
    expect(shouldShowPortLabels('layers', 0.2, true)).toBe(true)
    expect(shouldShowPortLabels('classic', 0.2, true)).toBe(true)
  })
})

describe('views', () => {
  it('hides port labels below zoom threshold', () => {
    const { unmount } = renderEdge(link, 'classic', 0.5)
    expect(screen.queryByText('Gi0/1')).toBeNull()
    expect(screen.queryByText('Gi0/2')).toBeNull()
    unmount()
    renderEdge(link, 'classic', 1)
    expect(screen.getAllByText(/^Gi0\/[12]$/)).toHaveLength(2)
  })

  it('layers view colors fiber link #e07b10 and down link dashed red', () => {
    expect(edgeStyle(link, 'layers').stroke).toBe('var(--topo-edge-fiber)')
    expect(edgeStyle({ ...link, medium: 'copper' }, 'layers').stroke).toBe('var(--topo-edge)')
    const down = edgeStyle({ ...link, target_status: 'down' }, 'layers')
    expect(down.stroke).toBe('var(--topo-edge-down)')
    expect(down.dash).toBe('6 4')
    expect(edgeStyle(link, 'classic').stroke).toBe('var(--topo-edge)')
    const { container } = renderEdge({ ...link, target_status: 'down' }, 'layers')
    const line = container.querySelector('line')
    expect(line?.getAttribute('style')).toContain('stroke: var(--topo-edge-down)')
    expect(line).toHaveAttribute('stroke-dasharray', '6 4')
  })

  it('layers view shows port labels only on hover', () => {
    const { unmount } = renderEdge(link, 'layers', 1, false)
    expect(screen.queryByText('Gi0/1')).toBeNull()
    unmount()
    renderEdge(link, 'layers', 1, true)
    expect(screen.getByText('Gi0/1')).toBeInTheDocument()
  })

  it('audit view shows badge 2 for Alta and halo', () => {
    const n = node('sw1', 'core', 0, 0, { Alta: 2, Baja: 5 })
    const props = { id: n.id, data: { node: n, view: 'audit', auditId: 1 } } as unknown as NodeProps
    const { container } = render(
      <MemoryRouter>
        <ReactFlowProvider>
          <DeviceNode {...props} />
        </ReactFlowProvider>
      </MemoryRouter>,
    )
    expect(screen.getByText('2')).toBeInTheDocument()
    const halo = screen.getByTestId('halo')
    const circle = halo.querySelector('circle[r="31"]')
    expect(circle).not.toBeNull()
    expect(container.querySelectorAll('[data-testid="halo"]')).toHaveLength(1)
  })

  it('no halo outside the audit view or without Alta/Crítica', () => {
    const n = node('sw1', 'core', 0, 0, { Alta: 2 })
    const classicProps = { id: n.id, data: { node: n, view: 'classic' } } as unknown as NodeProps
    const { unmount } = render(
      <ReactFlowProvider>
        <DeviceNode {...classicProps} />
      </ReactFlowProvider>,
    )
    expect(screen.queryByTestId('halo')).toBeNull()
    unmount()
    const m = node('sw2', 'core', 0, 0, { Media: 1 })
    const props = { id: m.id, data: { node: m, view: 'audit', auditId: 1 } } as unknown as NodeProps
    render(
      <MemoryRouter>
        <ReactFlowProvider>
          <DeviceNode {...props} />
        </ReactFlowProvider>
      </MemoryRouter>,
    )
    expect(screen.queryByTestId('halo')).toBeNull()
  })

  it('audit view highlights link with issues #e0a100', () => {
    const withIssue: TopoLink = {
      ...link,
      issues: [{ finding_id: 1, criticidad: 'Media', texto: 'Duplex mismatch', side: 'source' }],
    }
    const { container } = renderEdge(withIssue, 'audit')
    const line = container.querySelector('line')
    expect(line?.getAttribute('style')).toContain('stroke: var(--topo-edge-issue)')
    expect(line).toHaveAttribute('stroke-width', '3')
    expect(container.querySelector('title')?.textContent).toBe('Duplex mismatch')
  })

  it('classic view ignores issues', () => {
    const withIssue: TopoLink = {
      ...link,
      issues: [{ finding_id: 1, criticidad: 'Media', texto: 'Duplex mismatch', side: 'source' }],
    }
    const { container } = renderEdge(withIssue, 'classic')
    expect(container.querySelector('line')?.getAttribute('style')).toContain('stroke: var(--topo-edge)')
    expect(container.querySelector('title')).toBeNull()
  })
})

describe('LayerBands', () => {
  it('layer bands only for non-empty layers', () => {
    render(
      <div style={{ width: 800, height: 600 }}>
        <ReactFlow nodes={[]} edges={[]}>
          <LayerBands
            nodes={[
              { layer: 'core', y: 100, x: 0 },
              { layer: 'access', y: 300, x: 100 },
              { layer: 'access', y: 340, x: 200 },
            ]}
          />
        </ReactFlow>
      </div>,
    )
    expect(screen.getByTestId('band-core').getAttribute('style')).toContain('background: var(--band-core)')
    expect(screen.getByTestId('band-core').getAttribute('style')).not.toContain('--band-light')
    expect(screen.getByText('NÚCLEO')).toBeInTheDocument()
    expect(screen.getByText('ACCESO')).toBeInTheDocument()
    expect(screen.queryByText('WAN')).toBeNull()
    expect(screen.queryByText('PERÍMETRO')).toBeNull()
    expect(screen.queryByText('DISTRIBUCIÓN')).toBeNull()
  })
})

describe('ViewSelector, Legend and persistence', () => {
  it('selector emits the chosen view', () => {
    const seen: ViewMode[] = []
    render(<ViewSelector value="classic" onChange={(v) => seen.push(v)} />)
    fireEvent.click(screen.getByRole('radio', { name: es.topology.views.layers }))
    fireEvent.click(screen.getByRole('radio', { name: es.topology.views.audit }))
    expect(seen).toEqual(['layers', 'audit'])
    expect(screen.getByRole('radio', { name: es.topology.views.classic })).toHaveAttribute('aria-checked', 'true')
  })

  it('legend shows texts per view', () => {
    const { unmount } = render(<Legend view="layers" />)
    expect(screen.getByText(es.topology.legend.layers[4])).toBeInTheDocument()
    unmount()
    render(<Legend view="audit" />)
    expect(screen.getByText(es.topology.legend.audit[2])).toBeInTheDocument()
  })

  it('invalid stored view falls back to classic', () => {
    localStorage.setItem('na-topology-view', 'bogus')
    expect(loadView()).toBe('classic')
    localStorage.setItem('na-topology-view', 'audit')
    expect(loadView()).toBe('audit')
  })
})

describe('TopologyPage views', () => {
  it('switching view keeps node positions identical', async () => {
    mockFetch([
      {
        path: '/api/audits/9/topology',
        body: {
          audit_id: 9,
          nodes: [node('a', 'core', 40, 60), node('b', 'access', 300, 420)],
          links: [link],
        },
      },
    ])
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const { container } = render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/audits/9/topology']}>
          <Routes>
            <Route path="/audits/:id/topology" element={<TopologyPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    )
    await waitFor(() => expect(container.querySelectorAll('.react-flow__node').length).toBe(2))
    const positions = () =>
      Array.from(container.querySelectorAll<HTMLElement>('.react-flow__node'))
        .map((el) => `${el.getAttribute('data-id')}:${el.style.transform}`)
        .sort()
    const before = positions()
    expect(before.join()).toContain('translate(40px, 60px)')
    fireEvent.click(screen.getByRole('radio', { name: es.topology.views.layers }))
    await waitFor(() => expect(localStorage.getItem('na-topology-view')).toBe('layers'))
    expect(positions()).toEqual(before)
    fireEvent.click(screen.getByRole('radio', { name: es.topology.views.audit }))
    expect(positions()).toEqual(before)
  })
})
