import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Node, ReactFlowProps } from '@xyflow/react'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { components } from '../../../api/schema'
import { es } from '../../../i18n/es'
import { LayerMenu } from '../LayerMenu'
import { TopologyPage } from '../../../pages/TopologyPage'
import { mockFetch } from '../../../test/helpers'

type TopoNode = components['schemas']['TopoNode']

const layoutHook: { fn: null | (() => Promise<Record<string, { x: number; y: number }>>) } = { fn: null }
vi.mock('../layout', async (orig) => {
  const mod = await orig<typeof import('../layout')>()
  return { ...mod, autoLayout: (...a: Parameters<typeof mod.autoLayout>) => (layoutHook.fn ? layoutHook.fn() : mod.autoLayout(...a)) }
})

// Se captura el último juego de props de ReactFlow para disparar los eventos de arrastre directamente.
const captured: { props: ReactFlowProps | null } = { props: null }
const fitSpy = vi.fn()
vi.mock('@xyflow/react', async (orig) => {
  const mod = await orig<typeof import('@xyflow/react')>()
  return {
    ...mod,
    useReactFlow: () => {
      const rf = mod.useReactFlow()
      return { ...rf, fitView: (o?: unknown) => (fitSpy(o), rf.fitView()) }
    },
    ReactFlow: (props: ReactFlowProps) => {
      captured.props = props
      return <mod.ReactFlow {...props} />
    },
  }
})

const mk = (id: string, layer: TopoNode['layer'], pos: { x: number; y: number } | null): TopoNode => ({
  id,
  hostname: id.toUpperCase(),
  type: 'switch_l3',
  model: 'M',
  platform: '',
  layer,
  layer_overridden: false,
  audited: true,
  device_id: 1,
  findings: {},
  position: pos,
})

function renderPage(nodes: TopoNode[] | (() => TopoNode[]), extra: Parameters<typeof mockFetch>[0] = []) {
  const fetchMock = mockFetch([
    {
      path: '/api/audits/9/topology',
      body: () => ({ audit_id: 9, nodes: typeof nodes === 'function' ? nodes() : nodes, links: [] }),
    },
    { method: 'PUT', path: '/api/audits/9/topology/positions', status: 204 },
    ...extra,
  ])
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const utils = render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/audits/9/topology']}>
        <Routes>
          <Route path="/audits/:id/topology" element={<TopologyPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return { fetchMock, client, ...utils }
}

const puts = (fetchMock: ReturnType<typeof mockFetch>) =>
  fetchMock.mock.calls.filter(([r]) => r instanceof Request && r.method === 'PUT' && r.url.endsWith('/positions'))
const putBody = async (call: unknown[]) => JSON.parse(await (call[0] as Request).clone().text())
const dragged = (id: string, x: number, y: number) => ({ id, position: { x, y } }) as Node

afterEach(() => {
  fitSpy.mockClear()
  layoutHook.fn = null
  vi.useRealTimers()
  vi.restoreAllMocks()
  localStorage.clear()
})

describe('TopologyPage persistence', () => {
  it('drag stop triggers save with all positions', async () => {
    const { fetchMock, container } = renderPage([mk('a', 'core', { x: 40, y: 60 }), mk('b', 'access', { x: 300, y: 420 })])
    await waitFor(() => expect(container.querySelectorAll('.react-flow__node').length).toBe(2))
    vi.useFakeTimers()
    act(() => {
      captured.props!.onNodeDragStop!(new MouseEvent('mouseup') as never, dragged('a', 111, 222), [dragged('a', 111, 222)])
    })
    await act(() => vi.advanceTimersByTimeAsync(499))
    expect(puts(fetchMock)).toHaveLength(0)
    await act(() => vi.advanceTimersByTimeAsync(2))
    expect(puts(fetchMock)).toHaveLength(1)
    expect(await putBody(puts(fetchMock)[0])).toEqual({
      positions: { a: { x: 111, y: 222 }, b: { x: 300, y: 420 } },
    })
  })

  it('debounces several drags into one save and updates every dragged node', async () => {
    const { fetchMock, container } = renderPage([mk('a', 'core', { x: 0, y: 0 }), mk('b', 'access', { x: 5, y: 5 })])
    await waitFor(() => expect(container.querySelectorAll('.react-flow__node').length).toBe(2))
    vi.useFakeTimers()
    const both = [dragged('a', 10, 10), dragged('b', 20, 20)]
    act(() => captured.props!.onNodeDrag!(new MouseEvent('mousemove') as never, both[0], both))
    act(() => captured.props!.onNodeDragStop!(new MouseEvent('mouseup') as never, both[0], both))
    await act(() => vi.advanceTimersByTimeAsync(300))
    act(() => captured.props!.onNodeDragStop!(new MouseEvent('mouseup') as never, both[0], both))
    await act(() => vi.advanceTimersByTimeAsync(600))
    expect(puts(fetchMock)).toHaveLength(1)
    expect((await putBody(puts(fetchMock)[0])).positions).toEqual({ a: { x: 10, y: 10 }, b: { x: 20, y: 20 } })
  })

  it('flushes a pending save on unmount', async () => {
    const { fetchMock, container, unmount } = renderPage([mk('a', 'core', { x: 0, y: 0 })])
    await waitFor(() => expect(container.querySelectorAll('.react-flow__node').length).toBe(1))
    vi.useFakeTimers()
    act(() => captured.props!.onNodeDragStop!(new MouseEvent('mouseup') as never, dragged('a', 7, 8), [dragged('a', 7, 8)]))
    unmount()
    await vi.advanceTimersByTimeAsync(0)
    expect(puts(fetchMock)).toHaveLength(1)
    expect((await putBody(puts(fetchMock)[0])).positions).toEqual({ a: { x: 7, y: 8 } })
  })

  it('a dragged position survives a view switch', async () => {
    const { container } = renderPage([mk('a', 'core', { x: 40, y: 60 }), mk('b', 'access', { x: 300, y: 420 })])
    await waitFor(() => expect(container.querySelectorAll('.react-flow__node').length).toBe(2))
    act(() => captured.props!.onNodeDrag!(new MouseEvent('mousemove') as never, dragged('a', 111, 222), [dragged('a', 111, 222)]))
    const tf = (id: string) => container.querySelector<HTMLElement>(`.react-flow__node[data-id="${id}"]`)?.style.transform
    await waitFor(() => expect(tf('a')).toBe('translate(111px, 222px)'))
    fireEvent.click(screen.getByRole('radio', { name: es.topology.views.layers }))
    fireEvent.click(screen.getByRole('radio', { name: es.topology.views.audit }))
    expect(tf('a')).toBe('translate(111px, 222px)')
    expect(tf('b')).toBe('translate(300px, 420px)')
  })

  it('auto-lays out nodes without position, keeps saved ones and saves once', async () => {
    const { fetchMock, container } = renderPage([mk('a', 'perimeter', { x: 500, y: 600 }), mk('b', 'access', null)])
    await waitFor(() => expect(puts(fetchMock)).toHaveLength(1), { timeout: 4000 })
    const pos = (await putBody(puts(fetchMock)[0])).positions
    expect(pos.a).toEqual({ x: 500, y: 600 })
    expect(Object.keys(pos).sort()).toEqual(['a', 'b'])
    expect(container.querySelectorAll('.react-flow__node').length).toBe(2)
    expect(screen.queryByText(es.topology.calculating)).toBeNull()
  })

  it('falls back to the grid and shows an error when ELK fails', async () => {
    vi.doMock('elkjs/lib/elk.bundled.js', () => {
      throw new Error('boom')
    })
    vi.resetModules()
    const { TopologyPage: Fresh } = await import('../../../pages/TopologyPage')
    mockFetch([
      { path: '/api/audits/9/topology', body: { audit_id: 9, nodes: [mk('a', 'core', null)], links: [] } },
      { method: 'PUT', path: '/api/audits/9/topology/positions', status: 204 },
    ])
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const { container } = render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/audits/9/topology']}>
          <Routes>
            <Route path="/audits/:id/topology" element={<Fresh />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    )
    expect(await screen.findByRole('alert')).toHaveTextContent(es.topology.layoutError)
    expect(container.querySelectorAll('.react-flow__node').length).toBe(1)
    vi.doUnmock('elkjs/lib/elk.bundled.js')
  })
})

describe('relayout races', () => {
  it('late relayout after unmount neither saves nor warns; dragging is disabled meanwhile', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { fetchMock, container, unmount } = renderPage([mk('a', 'core', { x: 0, y: 0 })])
    await waitFor(() => expect(container.querySelectorAll('.react-flow__node').length).toBe(1))
    expect(captured.props!.nodesDraggable).toBe(true)
    let resolve!: (v: Record<string, { x: number; y: number }>) => void
    layoutHook.fn = () => new Promise((r) => (resolve = r))
    reorderAndConfirm()
    await waitFor(() => expect(screen.getByText(es.topology.calculating)).toBeInTheDocument())
    expect(captured.props!.nodesDraggable).toBe(false)
    expect(screen.getByRole('button', { name: es.topology.reorder })).toBeDisabled()
    unmount()
    vi.useFakeTimers()
    resolve({ a: { x: 9, y: 9 } })
    await vi.advanceTimersByTimeAsync(1000)
    expect(puts(fetchMock)).toHaveLength(0)
    expect(err).not.toHaveBeenCalled()
  })
})

describe('busy state', () => {
  it('a data refetch does not re-enable editing while a relayout is pending', async () => {
    let rev = 0
    // El modelo cambia en cada consulta para que la recarga produzca datos nuevos.
    const { client, container } = renderPage(() => [{ ...mk('a', 'core', { x: 0, y: 0 }), model: `r${rev++}` }])
    await waitFor(() => expect(container.querySelectorAll('.react-flow__node').length).toBe(1))
    let resolve!: (v: Record<string, { x: number; y: number }>) => void
    layoutHook.fn = () => new Promise((r) => (resolve = r))
    reorderAndConfirm()
    await waitFor(() => expect(captured.props!.nodesDraggable).toBe(false))
    act(() => {
      captured.props!.onNodeContextMenu!(new MouseEvent('contextmenu', { cancelable: true }) as never, { id: 'a' } as Node)
    })
    for (const i of screen.getAllByRole('menuitem')) expect(i).toBeDisabled()
    const before = captured.props!.nodes
    await act(() => client.invalidateQueries({ queryKey: ['topology', 9] }))
    expect(rev).toBeGreaterThan(1)
    await waitFor(() => expect(captured.props!.nodes).not.toBe(before))
    expect(captured.props!.nodesDraggable).toBe(false)
    expect(screen.getByRole('button', { name: es.topology.reorder })).toBeDisabled()
    await act(async () => resolve({ a: { x: 5, y: 5 } }))
    await waitFor(() => expect(captured.props!.nodesDraggable).toBe(true))
    expect(screen.getByRole('button', { name: es.topology.reorder })).toBeEnabled()
  })
})

describe('layout request ordering', () => {
  it('only the latest layout request applies and saves; busy clears after both', async () => {
    let withB = false
    const { fetchMock, client, container } = renderPage(() => [
      mk('a', 'core', { x: 0, y: 0 }),
      ...(withB ? [mk('b', 'access', null)] : []),
    ])
    await waitFor(() => expect(container.querySelectorAll('.react-flow__node').length).toBe(1))
    type Pos = Record<string, { x: number; y: number }>
    const resolvers: ((v: Pos) => void)[] = []
    layoutHook.fn = () => new Promise<Pos>((r) => resolvers.push(r))
    reorderAndConfirm()
    await waitFor(() => expect(resolvers).toHaveLength(1))
    withB = true
    await act(() => client.invalidateQueries({ queryKey: ['topology', 9] }))
    await waitFor(() => expect(resolvers).toHaveLength(2))
    await act(async () => resolvers[1]({ a: { x: 1, y: 1 }, b: { x: 2, y: 2 } }))
    await act(async () => resolvers[0]({ a: { x: 9, y: 9 } }))
    await waitFor(() => expect(puts(fetchMock)).toHaveLength(1), { timeout: 3000 })
    await new Promise((r) => setTimeout(r, 700))
    expect(puts(fetchMock)).toHaveLength(1)
    expect((await putBody(puts(fetchMock)[0])).positions).toEqual({ a: { x: 0, y: 0 }, b: { x: 2, y: 2 } })
    await waitFor(() => expect(captured.props!.nodesDraggable).toBe(true))
  })
})

describe('Reordenar and layer menu', () => {
  it('Reordenar asks for confirmation, then lays out and saves', async () => {
    const { fetchMock, container } = renderPage([mk('a', 'perimeter', { x: 500, y: 600 }), mk('b', 'access', { x: 0, y: 0 })])
    await waitFor(() => expect(container.querySelectorAll('.react-flow__node').length).toBe(2))
    const reorderBtn = () => screen.getByRole('button', { name: es.topology.reorder })
    fireEvent.click(reorderBtn())
    let dialog = screen.getByRole('alertdialog')
    expect(dialog).toHaveTextContent(es.topology.reorderConfirm)
    fireEvent.click(within(dialog).getByRole('button', { name: es.ui.cancel }))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    await new Promise((r) => setTimeout(r, 50))
    expect(puts(fetchMock)).toHaveLength(0)
    fireEvent.click(reorderBtn())
    dialog = screen.getByRole('alertdialog')
    fireEvent.click(within(dialog).getByRole('button', { name: es.topology.reorderAction }))
    await waitFor(() => expect(puts(fetchMock)).toHaveLength(1), { timeout: 4000 })
    const pos = (await putBody(puts(fetchMock)[0])).positions
    expect(pos.a.y).toBeLessThan(pos.b.y)
  })

  it('right click opens the layer menu and picks a layer', async () => {
    const { fetchMock, container } = renderPage(
      [mk('a', 'core', { x: 40, y: 60 })],
      [{ method: 'PUT', path: '/api/audits/9/topology/layers/a', status: 204 }],
    )
    await waitFor(() => expect(container.querySelectorAll('.react-flow__node').length).toBe(1))
    const ev = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 30, clientY: 40 })
    act(() => {
      captured.props!.onNodeContextMenu!(ev as never, { id: 'a' } as Node)
    })
    expect(ev.defaultPrevented).toBe(true)
    expect(screen.getByRole('menu')).toBeInTheDocument()
    const items = screen.getAllByRole('menuitem').map((i) => i.textContent?.replace('✓', ''))
    expect(items).toEqual(['Perímetro', 'WAN', 'Núcleo', 'Distribución', 'Acceso', es.topology.layerMenu.auto])
    expect(screen.getByRole('menuitem', { name: /Núcleo/ })).toHaveAttribute('aria-current', 'true')
    fireEvent.click(screen.getByRole('menuitem', { name: /Distribución/ }))
    await waitFor(() => {
      const call = fetchMock.mock.calls.find(([r]) => r instanceof Request && r.url.endsWith('/layers/a'))
      expect(call).toBeTruthy()
    })
    const call = fetchMock.mock.calls.find(([r]) => r instanceof Request && r.url.endsWith('/layers/a'))!
    expect(await putBody(call)).toEqual({ layer: 'distribution' })
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('"Restaurar automática" sends null and Escape closes the menu', async () => {
    const { fetchMock, container } = renderPage(
      [mk('a', 'core', { x: 40, y: 60 })],
      [{ method: 'PUT', path: '/api/audits/9/topology/layers/a', status: 204 }],
    )
    await waitFor(() => expect(container.querySelectorAll('.react-flow__node').length).toBe(1))
    const open = () =>
      act(() => {
        captured.props!.onNodeContextMenu!(new MouseEvent('contextmenu', { cancelable: true }) as never, { id: 'a' } as Node)
      })
    open()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('menu')).toBeNull()
    open()
    fireEvent.mouseDown(document.body)
    expect(screen.queryByRole('menu')).toBeNull()
    open()
    fireEvent.click(screen.getByRole('menuitem', { name: es.topology.layerMenu.auto }))
    await waitFor(() => {
      const call = fetchMock.mock.calls.find(([r]) => r instanceof Request && r.url.endsWith('/layers/a'))
      expect(call).toBeTruthy()
    })
    const call = fetchMock.mock.calls.find(([r]) => r instanceof Request && r.url.endsWith('/layers/a'))!
    expect(await putBody(call)).toEqual({ layer: null })
  })

  it('in the layers view a layer change re-runs the layout and saves', async () => {
    localStorage.setItem('na-topology-view', 'layers')
    let layerB: TopoNode['layer'] = 'access'
    const { fetchMock, container } = renderPage(
      () => [mk('a', 'core', { x: 0, y: 200 }), mk('b', layerB, { x: 0, y: 400 })],
      [
        {
          method: 'PUT',
          path: '/api/audits/9/topology/layers/b',
          body: () => {
            layerB = 'perimeter'
            return {}
          },
        },
      ],
    )
    await waitFor(() => expect(container.querySelectorAll('.react-flow__node').length).toBe(2))
    act(() => {
      captured.props!.onNodeContextMenu!(new MouseEvent('contextmenu', { cancelable: true }) as never, { id: 'b' } as Node)
    })
    fireEvent.click(screen.getByRole('menuitem', { name: /Perímetro/ }))
    await waitFor(() => expect(puts(fetchMock)).toHaveLength(1), { timeout: 4000 })
    const pos = (await putBody(puts(fetchMock)[0])).positions
    expect(pos.b.y).toBeLessThan(pos.a.y)
  })
})

describe('LayerMenu focus', () => {
  it('menu items show an accent focus outline', () => {
    render(<LayerMenu x={0} y={0} current="core" onPick={() => {}} onClose={() => {}} />)
    for (const item of screen.getAllByRole('menuitem')) {
      expect(item.className).toContain('focus-visible:outline-accent')
      expect(item.className).not.toContain('outline-none')
    }
  })
})

describe('LayerMenu placement', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('stays inside the viewport near the bottom-right edge', () => {
    vi.stubGlobal('innerWidth', 1000)
    vi.stubGlobal('innerHeight', 700)
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ width: 180, height: 220 } as DOMRect)
    render(<LayerMenu x={990} y={690} current="core" onPick={() => {}} onClose={() => {}} />)
    const menu = screen.getByRole('menu')
    expect(menu.style.left).toBe('820px')
    expect(menu.style.top).toBe('480px')
  })
})

describe('fit after auto-layout', () => {
  it('re-fits once positions are auto-computed', async () => {
    const { fetchMock } = renderPage([mk('a', 'perimeter', null), mk('b', 'access', null)])
    await waitFor(() => expect(puts(fetchMock)).toHaveLength(1), { timeout: 4000 })
    await waitFor(() => expect(fitSpy).toHaveBeenCalledTimes(1))
    expect(fitSpy.mock.calls[0][0]).toMatchObject({ duration: 250 })
  })

  it('does not re-fit when every position was already saved', async () => {
    const { container } = renderPage([mk('a', 'core', { x: 0, y: 0 }), mk('b', 'access', { x: 5, y: 5 })])
    await waitFor(() => expect(container.querySelectorAll('.react-flow__node').length).toBe(2))
    await new Promise((r) => setTimeout(r, 100))
    expect(fitSpy).not.toHaveBeenCalled()
  })

  it('re-fits after Reordenar', async () => {
    const { container } = renderPage([mk('a', 'core', { x: 0, y: 0 })])
    await waitFor(() => expect(container.querySelectorAll('.react-flow__node').length).toBe(1))
    reorderAndConfirm()
    await waitFor(() => expect(fitSpy).toHaveBeenCalledTimes(1), { timeout: 4000 })
  })

  it('a relayout that resolves after unmount never fits', async () => {
    const { container, unmount } = renderPage([mk('a', 'core', { x: 0, y: 0 })])
    await waitFor(() => expect(container.querySelectorAll('.react-flow__node').length).toBe(1))
    let resolve!: (v: Record<string, { x: number; y: number }>) => void
    layoutHook.fn = () => new Promise((r) => (resolve = r))
    reorderAndConfirm()
    await waitFor(() => expect(screen.getByText(es.topology.calculating)).toBeInTheDocument())
    unmount()
    resolve({ a: { x: 1, y: 1 } })
    await new Promise((r) => setTimeout(r, 100))
    expect(fitSpy).not.toHaveBeenCalled()
  })
})

/** Pulsa «Reordenar» y confirma en el ConfirmDialog. */
function reorderAndConfirm() {
  fireEvent.click(screen.getByRole('button', { name: es.topology.reorder }))
  fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: es.topology.reorderAction }))
}
