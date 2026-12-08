import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import type { ReactFlowProps } from '@xyflow/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { CATEGORY_PALETTE, CategoryBar, categoryColor } from '../components/charts/CategoryBar'
import { CriticalityPie } from '../components/charts/CriticalityPie'
import { TOOLTIP_STYLE } from '../components/charts/chartStyle'
import { DEVICE_TYPE_COLOR } from '../components/topology/viewStyles'
import { LanguageProvider } from '../i18n/LanguageProvider'
import { TopologyPage } from '../pages/TopologyPage'
import { CRIT, TOKENS } from '../ui/colors'
import { mockFetch } from './helpers'

const captured: { props: ReactFlowProps | null; minimap: Record<string, unknown> | null } = { props: null, minimap: null }
vi.mock('@xyflow/react', async (orig) => {
  const mod = await orig<typeof import('@xyflow/react')>()
  return {
    ...mod,
    ReactFlow: (props: ReactFlowProps) => {
      captured.props = props
      return <mod.ReactFlow {...props} />
    },
    MiniMap: (props: Record<string, unknown>) => {
      captured.minimap = props
      return null
    },
  }
})

function wrap(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <LanguageProvider>
        <MemoryRouter initialEntries={['/audits/9/topology']}>
          <Routes>
            <Route path="/audits/:id/topology" element={ui} />
          </Routes>
        </MemoryRouter>
      </LanguageProvider>
    </QueryClientProvider>,
  )
}

describe('gráficos legibles (B4)', () => {
  it('CategoryBar muestra todas las categorías (sin saltar etiquetas)', async () => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(480)
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(300)
    const cats = ['Seguridad', 'Red', 'Acceso', 'Gestión', 'Registro', 'Servicios', 'Capa 2', 'Capa 3']
    const { container } = wrap(
      <CategoryBar data={cats.map((categoria, i) => ({ categoria, cantidad: i + 1 }))} onSelect={() => {}} />,
    )
    await waitFor(() => expect(container.querySelector('svg.recharts-surface')).not.toBeNull())
    const ticks = Array.from(container.querySelectorAll('.recharts-yAxis g.recharts-cartesian-axis-tick')).map(
      (n) => n.textContent,
    )
    expect(ticks).toHaveLength(8)
    vi.restoreAllMocks()
  })

  it('CriticalityPie no corta etiquetas: leyenda con nombre y porcentaje entero', () => {
    wrap(<CriticalityPie counts={{ Alta: 18, Media: 52, Baja: 30 }} onSelect={() => {}} />)
    expect(screen.getByText('Alta 18 %')).toBeInTheDocument()
    expect(screen.getByText('Media 52 %')).toBeInTheDocument()
    expect(screen.getByText('Baja 30 %')).toBeInTheDocument()
  })

  it('CATEGORY_PALETTE no reutiliza colores de severidad', () => {
    const sev = Object.values(CRIT).map((c) => c.toLowerCase())
    expect(CATEGORY_PALETTE).toEqual([TOKENS.accent])
    for (const c of CATEGORY_PALETTE) expect(sev).not.toContain(c.toLowerCase())
    expect(categoryColor(3)).toBe(TOKENS.accent)
  })

  it('el tooltip no usa blur sobre una superficie opaca', () => {
    expect('backdropFilter' in TOOLTIP_STYLE).toBe(false)
  })
})

describe('topología (B8)', () => {
  it('oculta la atribución y el minimapa no tapa la barra', async () => {
    mockFetch([{ path: '/api/audits/9/topology', body: { audit_id: 9, nodes: [], links: [] } }])
    const { container } = wrap(<TopologyPage />)
    await waitFor(() => expect(captured.props).not.toBeNull())
    expect(captured.props!.proOptions).toEqual(expect.objectContaining({ hideAttribution: true }))
    await waitFor(() => expect(captured.minimap).not.toBeNull())
    expect(captured.minimap!.position).toBe('bottom-left')
    expect(container.querySelector('.noc-frame')).not.toBeNull()
  })

  it('el firewall no usa el rojo de severidad', () => {
    expect(DEVICE_TYPE_COLOR.firewall.toLowerCase()).not.toBe(CRIT.Alta.toLowerCase())
    expect(DEVICE_TYPE_COLOR.firewall).toBe('#a78bfa')
  })

  it('el lienzo de React Flow es transparente sobre noc-frame y blanco al exportar', () => {
    const css = readFileSync('src/index.css', 'utf8')
    expect(css).toMatch(/\.noc-frame \.react-flow\s*\{[^}]*--xy-background-color:\s*transparent/)
    expect(css).toMatch(/\.na-exporting \.react-flow,\s*\.na-exporting \.noc-frame\s*\{[^}]*background:\s*#ffffff !important/)
  })
})
