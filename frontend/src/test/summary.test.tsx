import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { CATEGORY_PALETTE, categoryColor } from '../components/charts/CategoryBar'
import { PIE_STROKE } from '../components/charts/CriticalityPie'
import { SummaryPage } from '../pages/SummaryPage'
import { TOKENS } from '../ui/colors'
import { mockFetch, renderApp } from './helpers'

const audit = {
  id: 3, nombre: 'Aud', cliente: 'Cliente Demo', fecha: '2026-12-01T10:00:00',
  descripcion: '', estado: 'completada', device_count: 12, finding_count: 5,
}
const summary = {
  audit,
  total_equipos: 12,
  total_hallazgos: 5,
  por_criticidad: { Alta: 2, Media: 3, Baja: 0 },
  por_categoria: [{ categoria: 'Seguridad', cantidad: 3 }, { categoria: 'STP', cantidad: 2 }],
  top_equipos: [{ hostname: 'SW1', device_id: 1, cantidad: 4, por_criticidad: { Alta: 2, Media: 2, Baja: 0 } }],
  completitud: 87.5,
  limitaciones: [],
}
const emptySummary = {
  audit: { ...audit, device_count: 0, finding_count: 0 },
  total_equipos: 0, total_hallazgos: 0, por_criticidad: {}, por_categoria: [], top_equipos: [],
  completitud: null, limitaciones: [],
}

const opts = { route: '/audits/3/summary', path: '/audits/:id/summary' }

describe('SummaryPage', () => {
  it('shows the six cards with fixture values', async () => {
    mockFetch([{ path: '/api/audits/3/summary', body: summary }])
    renderApp(<SummaryPage />, opts)
    expect(await screen.findByRole('heading', { name: 'Resumen Ejecutivo' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Total Equipos/ })).toHaveTextContent('12')
    expect(screen.getByRole('button', { name: /Total Hallazgos/ })).toHaveTextContent('5')
    expect(screen.getByRole('button', { name: /Criticidad Alta/ })).toHaveTextContent('2')
    expect(screen.getByRole('button', { name: /Criticidad Media/ })).toHaveTextContent('3')
    expect(screen.getByText('Criticidad Baja').parentElement).toHaveTextContent('0')
    expect(screen.getByRole('button', { name: /Completitud/ })).toHaveTextContent('87.5%')
  })

  it('navigates to Findings filtered by criticidad from the criticidad card', async () => {
    mockFetch([{ path: '/api/audits/3/summary', body: summary }])
    renderApp(<SummaryPage />, opts)
    await userEvent.click(await screen.findByRole('button', { name: /Criticidad Alta/ }))
    expect(await screen.findByTestId('findings-page')).toHaveTextContent('/audits/3/findings?criticidad=Alta')
  })

  it('a criticidad card with no findings is not interactive', async () => {
    mockFetch([{ path: '/api/audits/3/summary', body: summary }])
    renderApp(<SummaryPage />, opts)
    await screen.findByText('Criticidad Baja')
    expect(screen.queryByRole('button', { name: /Criticidad Baja/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('navigates from Total Equipos and Completitud', async () => {
    mockFetch([{ path: '/api/audits/3/summary', body: summary }])
    const first = renderApp(<SummaryPage />, opts)
    await userEvent.click(await screen.findByRole('button', { name: /Total Equipos/ }))
    expect(await screen.findByTestId('devices-page')).toBeInTheDocument()
    first.unmount()
    renderApp(<SummaryPage />, opts)
    await userEvent.click(await screen.findByRole('button', { name: /Completitud/ }))
    expect(await screen.findByTestId('coverage-page')).toBeInTheDocument()
  })

  it('renders the charts with data without errors', async () => {
    // Recharts mide con clientWidth/clientHeight (jsdom devuelve 0): se fijan tamaños reales.
    const w = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(480)
    const h = vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(260)
    mockFetch([{ path: '/api/audits/3/summary', body: summary }])
    const { container } = renderApp(<SummaryPage />, opts)
    await screen.findByRole('heading', { name: 'Resumen Ejecutivo' })
    expect(screen.queryByText('Sin datos')).not.toBeInTheDocument()
    await waitFor(() => expect(container.querySelectorAll('svg.recharts-surface').length).toBeGreaterThanOrEqual(2))
    w.mockRestore()
    h.mockRestore()
  })

  it('renders an empty audit with Sin datos and N/A', async () => {
    mockFetch([{ path: '/api/audits/3/summary', body: emptySummary }])
    renderApp(<SummaryPage />, opts)
    expect(await screen.findByRole('button', { name: /Completitud/ })).toHaveTextContent('N/A')
    expect(screen.getAllByText('Sin datos')).toHaveLength(2)
  })
})

describe('categoryColor', () => {
  it('uses a single accent tone for every category', () => {
    expect(CATEGORY_PALETTE).toEqual(['#22d3ee'])
    expect(categoryColor(0)).toBe('#22d3ee')
    expect(categoryColor(8)).toBe('#22d3ee')
  })
})

describe('glass redesign', () => {
  it('summary cards are glass-panel-interactive', async () => {
    mockFetch([{ path: '/api/audits/3/summary', body: summary }])
    renderApp(<SummaryPage />, opts)
    // «Criticidad Baja» tiene 0 hallazgos y ya no es botón.
    for (const name of [/Total Equipos/, /Total Hallazgos/, /Criticidad Alta/, /Criticidad Media/, /Completitud/]) {
      expect(await screen.findByRole('button', { name })).toHaveClass('glass-panel-interactive')
    }
  })

  it('pie slices are separated with the dark background, not white', () => {
    // Recharts no pinta el Pie en jsdom (R2): se verifica la constante que usa el <Pie stroke>.
    expect(PIE_STROKE).toBe(TOKENS.bg)
    expect(PIE_STROKE).not.toMatch(/^#f{3,6}$/i)
  })
})
