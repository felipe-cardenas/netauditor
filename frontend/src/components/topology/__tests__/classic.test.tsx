import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ReactFlowProvider, type EdgeProps, type NodeProps } from '@xyflow/react'
import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { describe, expect, it } from 'vitest'
import type { components } from '../../../api/schema'
import { TopologyPage } from '../../../pages/TopologyPage'
import { es } from '../../../i18n/es'
import { mockFetch } from '../../../test/helpers'
import { DeviceNode } from '../DeviceNode'
import { LinkEdge } from '../LinkEdge'
import { edgeStyle, statusColor } from '../viewStyles'

type TopoNode = components['schemas']['TopoNode']
type TopoLink = components['schemas']['TopoLink']

const link: TopoLink = {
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
}

const fw: TopoNode = {
  id: 'fw1',
  hostname: 'FW-BORDE',
  type: 'firewall',
  model: 'ASA 5516-X',
  platform: '',
  layer: 'perimeter',
  layer_overridden: false,
  audited: true,
  device_id: 1,
  findings: {},
  position: null,
}

function renderEdge(l: TopoLink, showPortLabels: boolean) {
  const props = {
    id: l.id,
    source: l.source,
    target: l.target,
    sourceX: 0,
    sourceY: 0,
    targetX: 100,
    targetY: 0,
    data: { link: l, view: 'classic', zoom: showPortLabels ? 1 : 0.3, hovered: false },
  } as unknown as EdgeProps
  return render(
    <svg>
      <LinkEdge {...props} />
    </svg>,
  )
}

describe('LinkEdge', () => {
  it('dibuja un triángulo verde y uno rojo según el estado de cada extremo', () => {
    const { container } = renderEdge(link, false)
    const fills = Array.from(container.querySelectorAll('polygon')).map((p) => p.getAttribute('fill'))
    expect(fills).toContain('#e02020')
    expect(fills).toContain('#2ecc40')
  })

  it('muestra las etiquetas de puerto cuando showPortLabels es true', () => {
    renderEdge(link, true)
    expect(screen.getByText('Gi0/1')).toBeInTheDocument()
    expect(screen.getByText('Gi0/2')).toBeInTheDocument()
  })

  it('oculta las etiquetas cuando showPortLabels es false', () => {
    renderEdge(link, false)
    expect(screen.queryByText('Gi0/1')).toBeNull()
  })

  it('dibuja un Port-channel como dos líneas y un óvalo', () => {
    const { container } = renderEdge({ ...link, bundle: 'Po1' }, false)
    expect(container.querySelectorAll('line')).toHaveLength(2)
    expect(container.querySelectorAll('ellipse')).toHaveLength(1)
  })
})

describe('DeviceNode', () => {
  it('renderiza el ícono de firewall con aria-label', () => {
    const props = { id: fw.id, data: { node: fw, view: 'classic' } } as unknown as NodeProps
    render(
      <ReactFlowProvider>
        <DeviceNode {...props} />
      </ReactFlowProvider>,
    )
    expect(screen.getByTestId('icon-firewall')).toBeInTheDocument()
    expect(screen.getByLabelText('FW-BORDE (Firewall)')).toBeInTheDocument()
    expect(screen.getByText('ASA 5516-X')).toBeInTheDocument()
  })

  it('oculta el modelo en la vista de auditoría', () => {
    const props = { id: fw.id, data: { node: fw, view: 'audit' } } as unknown as NodeProps
    render(
      <ReactFlowProvider>
        <DeviceNode {...props} />
      </ReactFlowProvider>,
    )
    expect(screen.queryByText('ASA 5516-X')).toBeNull()
  })
})

describe('viewStyles', () => {
  it('statusColor y edgeStyle', () => {
    expect(statusColor('up')).toBe('#2ecc40')
    expect(statusColor('down')).toBe('#e02020')
    expect(statusColor('unknown')).toBe('#9aa3ad')
    expect(edgeStyle(link, 'classic').stroke).toBe('var(--topo-edge)')
    expect(edgeStyle({ ...link, medium: 'copper' }, 'classic').stroke).toBe('var(--topo-edge)')
    expect(edgeStyle({ ...link, bundle: 'Po1' }, 'classic').double).toBe(true)
    expect(edgeStyle(link, 'classic').double).toBe(false)
  })
})

describe('TopologyPage', () => {
  it('muestra el estado vacío cuando no hay enlaces', async () => {
    mockFetch([
      {
        path: '/api/audits/7/topology',
        body: { audit_id: 7, nodes: [fw], links: [] },
      },
    ])
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/audits/7/topology']}>
          <Routes>
            <Route path="/audits/:id/topology" element={<TopologyPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    )
    await waitFor(() => expect(screen.getByText(es.topology.noLinks)).toBeInTheDocument())
  })
})
