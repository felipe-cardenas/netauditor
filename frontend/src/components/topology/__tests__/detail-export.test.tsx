import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactFlowProps } from '@xyflow/react'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import type { components } from '../../../api/schema'
import { es } from '../../../i18n/es'
import { LanguageProvider } from '../../../i18n/LanguageProvider'
import { TopologyPage } from '../../../pages/TopologyPage'
import { mockFetch } from '../../../test/helpers'
import { computeExportFrame, MAX_CANVAS_PIXELS } from '../exportMap'
import { DetailPanel } from '../DetailPanel'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

type TopoNode = components['schemas']['TopoNode']
type TopoLink = components['schemas']['TopoLink']

const exportMocks = vi.hoisted(() => ({
  exportPng: vi.fn<(...a: unknown[]) => Promise<void>>(async () => {}),
  exportSvg: vi.fn<(...a: unknown[]) => Promise<void>>(async () => {}),
  exportPdf: vi.fn<(...a: unknown[]) => Promise<void>>(async () => {}),
}))
vi.mock('../exportMap', async (orig) => ({ ...(await orig<typeof import('../exportMap')>()), ...exportMocks }))

const captured: { props: ReactFlowProps | null } = { props: null }
vi.mock('@xyflow/react', async (orig) => {
  const mod = await orig<typeof import('@xyflow/react')>()
  return {
    ...mod,
    ReactFlow: (props: ReactFlowProps) => {
      captured.props = props
      return <mod.ReactFlow {...props} />
    },
  }
})

const node = (over: Partial<TopoNode> = {}): TopoNode => ({
  id: 'sw1',
  hostname: 'SW1',
  type: 'switch_l3',
  model: 'C9300',
  platform: 'IOS-XE',
  layer: 'core',
  layer_overridden: true,
  audited: true,
  device_id: 5,
  findings: {},
  position: { x: 0, y: 0 },
  ...over,
})

const detail = {
  device: { id: 5, hostname: 'SW1' },
  inventory: null,
  interfaces: [
    { id: 1, nombre: 'Gi1/0/1', estado_oper: 'up', speed: '1000', duplex: 'full', vlan: '10' },
    { id: 2, nombre: 'Gi1/0/2', estado_oper: 'down', speed: '', duplex: '', vlan: '' },
  ],
  findings: [
    { id: 1, criticidad: 'Baja', hallazgo: 'Banner ausente', recomendacion: 'Agregar banner' },
    { id: 2, criticidad: 'Alta', hallazgo: 'Telnet activo', recomendacion: 'Usar SSH' },
    { id: 3, criticidad: 'Media', hallazgo: 'NTP sin autenticar', recomendacion: 'Autenticar NTP' },
  ],
}

function wrap(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={client}><MemoryRouter>{ui}</MemoryRouter></QueryClientProvider>)
}

describe('DetailPanel', () => {
  it('clicking node opens panel with interfaces and findings', async () => {
    mockFetch([{ path: '/api/audits/9/devices/5', body: detail }])
    wrap(<DetailPanel auditId={9} selection={{ kind: 'node', node: node() }} />)
    expect(await screen.findByText('Gi1/0/1')).toBeInTheDocument()
    expect(screen.getByText('C9300')).toBeInTheDocument()
    expect(screen.getByText(/corregida a mano/)).toBeInTheDocument()
    // Valores faltantes se muestran como "—".
    expect(within(screen.getByText('Gi1/0/2').closest('tr')!).getAllByText('—')).toHaveLength(3)
    // Orden: Alta, Media, Baja (la Baja sí aparece en el panel).
    const headings = screen.getAllByRole('heading', { level: 5 }).map((h) => h.textContent)
    expect(headings.map((h) => h?.replace('●', '').trim())).toEqual(['Alta(1)', 'Media(1)', 'Baja(1)'])
    expect(screen.getByText(/Usar SSH/)).toBeInTheDocument()
  })

  it('unaudited node shows not-audited message', () => {
    const fetchMock = mockFetch([])
    wrap(<DetailPanel auditId={9} selection={{ kind: 'node', node: node({ audited: false, device_id: null, platform: 'cisco WS' }) }} />)
    expect(screen.getByText(es.topology.detail.notAudited)).toBeInTheDocument()
    expect(screen.getByText('cisco WS')).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('link shows endpoints, medium and issues', () => {
    const link: TopoLink = {
      id: 'l1',
      source: 'a',
      target: 'b',
      source_port: 'Gi1',
      target_port: 'Gi2',
      source_status: 'up',
      target_status: 'down',
      medium: 'fiber',
      bundle: null,
      origin: 'cdp',
      issues: [{ finding_id: 1, criticidad: 'Alta', texto: 'Duplex distinto', side: 'source' }],
    }
    wrap(<DetailPanel auditId={9} selection={{ kind: 'link', link }} />)
    expect(screen.getByText('Fibra')).toBeInTheDocument()
    expect(screen.getByText(/Duplex distinto/)).toBeInTheDocument()
    expect(screen.getByText('caído')).toBeInTheDocument()
  })

  it('link endpoints show hostnames, not node ids', () => {
    const link: TopoLink = {
      id: 'core-sw01|gi1/0/1--acc-sw02|gi0/1',
      source: 'core-sw01',
      target: 'acc-sw02',
      source_port: 'Gi1/0/1',
      target_port: 'Gi0/1',
      source_status: 'up',
      target_status: 'up',
      medium: 'copper',
      bundle: null,
      origin: 'lldp',
      issues: [],
    }
    const nodes = [
      node({ id: 'core-sw01', hostname: 'CORE-SW01' }),
      node({ id: 'acc-sw02', hostname: 'ACC-SW02.lab.example' }),
    ]
    wrap(<DetailPanel auditId={9} selection={{ kind: 'link', link }} nodes={nodes} />)
    expect(screen.getByText(/CORE-SW01/)).toBeInTheDocument()
    expect(screen.getByText(/ACC-SW02\.lab\.example/)).toBeInTheDocument()
    expect(screen.queryByText(/core-sw01/)).toBeNull()
  })

  it('link endpoint falls back to the id when the node is unknown', () => {
    const link: TopoLink = {
      id: 'x', source: 'ghost', target: 'sw1', source_port: '', target_port: 'Gi1',
      source_status: 'unknown', target_status: 'up', medium: 'unknown', bundle: null,
      origin: 'description', issues: [],
    }
    wrap(<DetailPanel auditId={9} selection={{ kind: 'link', link }} nodes={[node()]} />)
    expect(screen.getByText(/ghost/)).toBeInTheDocument()
    expect(screen.getByText(/SW1/)).toBeInTheDocument()
  })
})

function renderPage() {
  mockFetch([
    {
      path: '/api/audits/9/topology',
      body: { audit_id: 9, nodes: [node()], links: [] },
    },
    { path: '/api/audits/9/devices/5', body: detail },
  ])
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <LanguageProvider>
        <MemoryRouter initialEntries={['/audits/9/topology']}>
          <Routes>
            <Route path="/audits/:id/topology" element={<TopologyPage />} />
          </Routes>
        </MemoryRouter>
      </LanguageProvider>
    </QueryClientProvider>,
  )
}

describe('TopologyPage export and selection', () => {
  it('node click opens the panel; close button, pane click and Escape close it', async () => {
    renderPage()
    await screen.findByText(es.topology.reorder)
    act(() => captured.props!.onNodeClick!({} as never, { id: 'sw1' } as never))
    expect(await screen.findByText('Gi1/0/1')).toBeInTheDocument()
    fireEvent.click(screen.getByLabelText(es.topology.detail.close))
    expect(screen.queryByText('Gi1/0/1')).toBeNull()
    act(() => captured.props!.onNodeClick!({} as never, { id: 'sw1' } as never))
    await screen.findByText('Gi1/0/1')
    act(() => captured.props!.onPaneClick!({} as never))
    expect(screen.queryByText('Gi1/0/1')).toBeNull()
    act(() => captured.props!.onNodeClick!({} as never, { id: 'sw1' } as never))
    await screen.findByText('Gi1/0/1')
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByText('Gi1/0/1')).toBeNull()
  })

  it('export menu calls exportPng/exportPdf', async () => {
    renderPage()
    await screen.findByText(es.topology.reorder)
    fireEvent.click(screen.getByRole('button', { name: es.topology.export.png, hidden: true }))
    await waitFor(() => expect(exportMocks.exportPng).toHaveBeenCalledTimes(1))
    expect(exportMocks.exportPng).toHaveBeenCalledWith(expect.any(HTMLElement), 'topologia_9_classic.png', expect.objectContaining({ width: expect.any(Number), pixelRatio: expect.any(Number) }))
    fireEvent.click(screen.getByRole('button', { name: es.topology.export.pdf, hidden: true }))
    await waitFor(() => expect(exportMocks.exportPdf).toHaveBeenCalledWith(expect.any(HTMLElement), 'topologia_9_classic.pdf', expect.anything()))
  })

  it('export failure shows a Spanish error and restores the DOM', async () => {
    exportMocks.exportSvg.mockRejectedValueOnce(new Error('boom'))
    document.documentElement.classList.add('dark')
    renderPage()
    await screen.findByText(es.topology.reorder)
    fireEvent.click(screen.getByRole('button', { name: es.topology.export.svg, hidden: true }))
    expect(await screen.findByText(es.topology.export.error)).toBeInTheDocument()
    expect(document.querySelector('.na-exporting')).toBeNull()
    expect(document.documentElement.classList.contains('dark')).toBe(true)
    document.documentElement.classList.remove('dark')
  })

  it('keeps <html class=dark> untouched during an export', async () => {
    document.documentElement.classList.add('dark')
    const seen: boolean[] = []
    exportMocks.exportPng.mockImplementationOnce(async () => {
      seen.push(document.documentElement.classList.contains('dark'))
      seen.push(document.querySelector('.na-exporting') !== null)
    })
    renderPage()
    await screen.findByText(es.topology.reorder)
    fireEvent.click(screen.getByRole('button', { name: es.topology.export.png }))
    await waitFor(() => expect(seen).toEqual([true, true]))
    await waitFor(() => expect(document.querySelector('.na-exporting')).toBeNull())
    expect(document.documentElement.classList.contains('dark')).toBe(true)
    document.documentElement.classList.remove('dark')
  })

  it('export file name follows the language', async () => {
    localStorage.setItem('netauditor.lang', 'en')
    renderPage()
    await screen.findByText('Rearrange')
    fireEvent.click(screen.getByRole('button', { name: 'PNG', hidden: true }))
    await waitFor(() => expect(exportMocks.exportPng).toHaveBeenCalledWith(expect.any(HTMLElement), 'topology_9_classic.png', expect.anything()))
  })

  it('vdx link points to api url', async () => {
    renderPage()
    await screen.findByText(es.topology.reorder)
    const a = screen.getByRole('link', { name: es.topology.export.vdx, hidden: true })
    expect(a).toHaveAttribute('href', '/api/audits/9/topology/export.vdx?lang=es')
    expect(a).toHaveAttribute('download')
  })
})

describe('computeExportFrame', () => {
  it('frames the whole map with padding and pixelRatio 2 when small', () => {
    const f = computeExportFrame({ x: -100, y: -50, width: 1000, height: 500 })
    expect(f.width).toBe(1200)
    expect(f.height).toBe(600)
    expect(f.pixelRatio).toBe(2)
    expect(f.transform).toMatch(/^translate\(.+\) scale\(.+\)$/)
  })

  it('caps pixels for huge maps (100+ nodes)', () => {
    const f = computeExportFrame({ x: 0, y: 0, width: 30000, height: 20000 })
    expect(f.width * f.height * f.pixelRatio ** 2).toBeLessThanOrEqual(MAX_CANVAS_PIXELS)
    expect(f.pixelRatio).toBeGreaterThan(0)
    const m = /translate\((-?[\d.e+-]+)px, (-?[\d.e+-]+)px\) scale\(([\d.e+-]+)\)/.exec(f.transform)!
    const [x, y, zoom] = [Number(m[1]), Number(m[2]), Number(m[3])]
    expect(x).toBeGreaterThanOrEqual(-0.5)
    expect(y).toBeGreaterThanOrEqual(-0.5)
    expect(x + 30000 * zoom).toBeLessThanOrEqual(f.width + 0.5)
    expect(y + 20000 * zoom).toBeLessThanOrEqual(f.height + 0.5)
  })

  it('only lowers pixelRatio for medium maps', () => {
    const f = computeExportFrame({ x: 0, y: 0, width: 3000, height: 2000 })
    expect(f.width).toBe(3600)
    expect(f.pixelRatio).toBeLessThan(2)
    expect(f.pixelRatio).toBeGreaterThanOrEqual(1)
    expect(f.width * f.height * f.pixelRatio ** 2).toBeLessThanOrEqual(MAX_CANVAS_PIXELS + 1)
  })
})

describe('export CSS', () => {
  const indexCss = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8')
  it('redefines the topology variables and flattens glass surfaces under .na-exporting', () => {
    const block = (sel: RegExp) => indexCss.match(sel)?.[0] ?? ''
    const vars = block(/\.na-exporting\s*\{[^}]*\}/)
    expect(vars).toContain('--topo-edge: #1a1a1a')
    expect(vars).toContain('--topo-label: #0f172a')
    expect(vars).toContain('--color-text: #0f172a')
    const glass = block(/\.na-exporting \.glass-panel[^{]*\{[^}]*\}/)
    expect(glass).toContain('backdrop-filter: none')
    expect(glass).toContain('background: #ffffff')
    expect(indexCss).not.toMatch(/\[class\*='dark:/)
  })
})
