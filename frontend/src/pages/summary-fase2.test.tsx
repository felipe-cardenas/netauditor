import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import { CriticalityPie } from '../components/charts/CriticalityPie'
import { CategoryBar } from '../components/charts/CategoryBar'
import { DetailPanel } from '../components/topology/DetailPanel'
import { mockFetch, renderApp } from '../test/helpers'
import { SummaryPage } from './SummaryPage'

const audit = {
  id: 3, nombre: 'Aud', cliente: 'Cliente Demo', fecha: '2026-12-01T10:00:00',
  descripcion: '', estado: 'completada', device_count: 3, finding_count: 9,
}
const reglas = Array.from({ length: 6 }, (_, i) => ({
  regla_id: `R${i + 1}`, hallazgo: `Regla número ${i + 1}`, criticidad: i < 2 ? 'Alta' : 'Media', equipos: i + 1, cantidad: 6 - i,
}))
const summary = {
  audit,
  total_equipos: 3,
  total_hallazgos: 9,
  por_criticidad: { Alta: 4, Media: 5, Baja: 0 },
  por_categoria: [{ categoria: 'Seguridad', cantidad: 6 }, { categoria: 'STP', cantidad: 3 }],
  top_equipos: [
    { hostname: 'SW1', device_id: 11, cantidad: 6, por_criticidad: { Alta: 3, Media: 3, Baja: 0 } },
    { hostname: 'SW2', device_id: 12, cantidad: 3, por_criticidad: { Alta: 1, Media: 2, Baja: 0 } },
  ],
  top_reglas: reglas,
  completitud: 80,
  limitaciones: [],
}
const empty = {
  audit: { ...audit, device_count: 0, finding_count: 0 },
  total_equipos: 0, total_hallazgos: 0, por_criticidad: {}, por_categoria: [], top_equipos: [], top_reglas: [],
  completitud: null, limitaciones: [],
}
const coverage = {
  global: { porcentaje: 80, encontrados: 8, total: 10 },
  equipos: [{ hostname: 'SW1' }],
  faltantes: [
    { plataforma: 'ios', comandos: ['show ntp status', 'show vlan'], equipos: ['SW1', 'SW2'], reglas_sin_evaluar: [] },
    { plataforma: 'nxos', comandos: ['show vlan'], equipos: ['SW2', 'NX1'], reglas_sin_evaluar: [] },
  ],
}
const opts = { route: '/audits/3/summary', path: '/audits/:id/summary' }
const routes = (s: unknown = summary) => [
  { path: '/api/audits/3/summary', body: s },
  { path: '/api/audits/3/coverage', body: coverage },
]

describe('Resumen accionable (Fase 2)', () => {
  it('KPI Alta navega a findings?criticidad=Alta', async () => {
    mockFetch(routes())
    renderApp(<SummaryPage />, opts)
    await userEvent.click(await screen.findByRole('button', { name: /Criticidad Alta/ }))
    expect(await screen.findByTestId('findings-page')).toHaveTextContent('/audits/3/findings?criticidad=Alta')
  })

  it('KPI con 0 hallazgos no es interactivo', async () => {
    mockFetch(routes())
    renderApp(<SummaryPage />, opts)
    await screen.findByText('Criticidad Baja')
    expect(screen.queryByRole('button', { name: /Criticidad Baja/ })).not.toBeInTheDocument()
  })

  it('barra de categoría navega a findings?categoria=<clave>', async () => {
    mockFetch(routes())
    renderApp(<SummaryPage />, opts)
    // Equivalente de teclado de la barra: botón en la tabla alternativa.
    await userEvent.click(await screen.findByRole('button', { name: /^Seguridad/ }))
    expect(await screen.findByTestId('findings-page')).toHaveTextContent('/audits/3/findings?categoria=Seguridad')
  })

  it('CriticalityPie: la selección de una criticidad navega a findings?criticidad=<c>', async () => {
    mockFetch(routes())
    renderApp(<SummaryPage />, opts)
    await userEvent.click(await screen.findByRole('button', { name: /Media 56 %/ }))
    expect(await screen.findByTestId('findings-page')).toHaveTextContent('/audits/3/findings?criticidad=Media')
  })

  it('Top reglas: hasta 5, cada una enlaza a findings?regla=<id>', async () => {
    mockFetch(routes())
    renderApp(<SummaryPage />, opts)
    const section = (await screen.findByRole('heading', { name: 'Top reglas a corregir' })).closest('section')!
    const links = within(section).getAllByRole('link')
    expect(links).toHaveLength(5)
    expect(links[0]).toHaveAttribute('href', '/audits/3/findings?regla=R1')
    expect(links[0]).toHaveTextContent('Regla número 1')
    expect(links[0]).toHaveTextContent('1 equipo')
    expect(links[1]).toHaveTextContent('2 equipos')
  })

  it('Severidad por equipo: SeverityBar por equipo y enlace a findings?device=<id>', async () => {
    mockFetch(routes())
    renderApp(<SummaryPage />, opts)
    const section = (await screen.findByRole('heading', { name: 'Severidad por equipo' })).closest('section')!
    const link = within(section).getByRole('link', { name: /SW1/ })
    expect(link).toHaveAttribute('href', '/audits/3/findings?device=11')
    expect(within(link).getByRole('img', { name: /Alta: 3, Media: 3, Baja: 0/ })).toBeInTheDocument()
    expect(within(section).getAllByRole('img')).toHaveLength(2)
  })

  it('Cobertura: "Faltan N comandos en M equipos" enlaza a coverage', async () => {
    mockFetch(routes())
    renderApp(<SummaryPage />, opts)
    // 2 comandos distintos (show vlan se repite) y 3 equipos distintos.
    const link = await screen.findByRole('link', { name: 'Faltan 2 comandos en 3 equipos' })
    expect(link).toHaveAttribute('href', '/audits/3/coverage')
  })

  it('auditoría sin hallazgos: EmptyState en Top reglas y Severidad por equipo', async () => {
    mockFetch(routes(empty))
    renderApp(<SummaryPage />, opts)
    const reglas = (await screen.findByRole('heading', { name: 'Top reglas a corregir' })).closest('section')!
    expect(within(reglas).getByText('Sin hallazgos que corregir')).toBeInTheDocument()
    const equipos = screen.getByRole('heading', { name: 'Severidad por equipo' }).closest('section')!
    expect(within(equipos).getByText('Sin hallazgos por equipo')).toBeInTheDocument()
  })

  it('Cobertura: sin datos muestra EmptyState; con cobertura completa dice que no faltan comandos', async () => {
    mockFetch([
      { path: '/api/audits/3/summary', body: empty },
      { path: '/api/audits/3/coverage', body: { global: { porcentaje: null, encontrados: 0, total: 0 }, equipos: [], faltantes: [] } },
    ])
    const first = renderApp(<SummaryPage />, opts)
    const block = (await screen.findByRole('heading', { name: 'Cobertura' })).closest('section')!
    expect(await within(block).findByText('Sin datos de cobertura')).toBeInTheDocument()
    expect(within(block).queryByText('No faltan comandos.')).not.toBeInTheDocument()
    first.unmount()
    mockFetch([
      { path: '/api/audits/3/summary', body: summary },
      {
        path: '/api/audits/3/coverage',
        body: { global: { porcentaje: 100, encontrados: 2, total: 2 }, equipos: [{ hostname: 'SW1' }], faltantes: [] },
      },
    ])
    renderApp(<SummaryPage />, opts)
    expect(await screen.findByText('No faltan comandos.')).toBeInTheDocument()
  })

  it('CategoryBar y CriticalityPie: la selección llama a onSelect', async () => {
    const sel: string[] = []
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <CategoryBar data={[{ categoria: 'STP', cantidad: 2 }]} onSelect={(c) => sel.push(c)} />
          <CriticalityPie counts={{ Alta: 1 }} onSelect={(c) => sel.push(c)} />
        </MemoryRouter>
      </QueryClientProvider>,
    )
    await userEvent.click(screen.getByRole('button', { name: /^STP/ }))
    await userEvent.click(screen.getByRole('button', { name: /Alta 100 %/ }))
    expect(sel).toEqual(['STP', 'Alta'])
  })
})

describe('DetailPanel de Topología', () => {
  it('enlaza a findings?device=<id>', async () => {
    mockFetch([{ path: '/api/audits/3/devices/5', body: { device: {}, interfaces: [], findings: [] } }])
    const node = { id: 'n', hostname: 'SW1', audited: true, device_id: 5, layer: 'access', type: 'switch', platform: 'ios', model: 'X', layer_overridden: false }
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter>
          <DetailPanel auditId={3} selection={{ kind: 'node', node: node as never }} />
        </MemoryRouter>
      </QueryClientProvider>,
    )
    const link = await screen.findByRole('link', { name: 'Ver hallazgos de este equipo' })
    expect(link).toHaveAttribute('href', '/audits/3/findings?device=5')
  })
})
