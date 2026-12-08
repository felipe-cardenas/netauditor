import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { CoveragePage, coverageColor } from '../pages/CoveragePage'
import { mockFetch, renderApp } from './helpers'

const opts = { route: '/audits/3/coverage', path: '/audits/:id/coverage' }

const cmd = (comando: string, encontrado: boolean) => ({ comando, encontrado, confianza: 'alta' })
const data = {
  global: { porcentaje: 66.7, encontrados: 4, total: 6 },
  equipos: [
    { device_id: 1, hostname: 'SW-Core', porcentaje: 100, comandos: [cmd('show run', true), cmd('show version', true)] },
    { device_id: 2, hostname: 'rtr-edge', porcentaje: 50, comandos: [cmd('show ip route', true), cmd('show vlan', false)] },
    { device_id: 3, hostname: 'sw-acc', porcentaje: 0, comandos: [cmd('show run', false), cmd('show version', false)] },
  ],
}

describe('coverageColor', () => {
  it('aplica los umbrales', () => {
    expect(coverageColor(80)).toBe('#34d399')
    expect(coverageColor(79.9)).toBe('#f59e0b')
    expect(coverageColor(50)).toBe('#f59e0b')
    expect(coverageColor(49.9)).toBe('#f87171')
    expect(coverageColor(null)).toBe('#f87171')
  })
})

describe('CoveragePage', () => {
  it('muestra completitud global, matriz y porcentaje por equipo', async () => {
    mockFetch([{ path: '/api/audits/3/coverage', body: data }])
    renderApp(<CoveragePage />, opts)
    expect(await screen.findByText('Cobertura de Comandos por Equipo')).toBeInTheDocument()
    expect(screen.getByText('Completitud global: 66.7% (4/6)')).toBeInTheDocument()
    const row = screen.getByRole('row', { name: /rtr-edge/ })
    expect(within(row).getByText('50%')).toHaveStyle({ color: '#f59e0b' })
    expect(within(row).getByText('Presente')).toBeInTheDocument()
    expect(within(row).getByText('Falta')).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'show vlan' })).toBeInTheDocument()
  })

  it('la búsqueda filtra filas sin distinguir mayúsculas', async () => {
    mockFetch([{ path: '/api/audits/3/coverage', body: data }])
    renderApp(<CoveragePage />, opts)
    await screen.findByText('Cobertura de Comandos por Equipo')
    await userEvent.type(screen.getByPlaceholderText('Buscar equipo...'), 'SW-')
    expect(screen.getAllByRole('row')).toHaveLength(3) // encabezado + 2 equipos
    expect(screen.queryByRole('row', { name: /rtr-edge/ })).toBeNull()
  })

  it('estado vacío explícito', async () => {
    mockFetch([{ path: '/api/audits/3/coverage', body: { global: { porcentaje: null, encontrados: 0, total: 0 }, equipos: [] } }])
    renderApp(<CoveragePage />, opts)
    expect(await screen.findByText('Esta auditoría no tiene datos de cobertura.')).toBeInTheDocument()
  })

  it('muestra error', async () => {
    mockFetch([{ path: '/api/audits/3/coverage', status: 500 }])
    renderApp(<CoveragePage />, opts)
    expect(await screen.findByRole('alert')).toBeInTheDocument()
  })
})

describe('CoveragePage - vidrio', () => {
  it('matriz en glass-panel, porcentaje con coverageColor y estados con color de severidad', async () => {
    mockFetch([{ path: '/api/audits/3/coverage', body: data }])
    renderApp(<CoveragePage />, opts)
    const table = await screen.findByRole('table')
    expect(table.parentElement).toHaveClass('glass-panel')
    const row = screen.getByRole('row', { name: /rtr-edge/ })
    expect(within(row).getByText('50%')).toHaveStyle({ color: coverageColor(50) })
    expect(within(row).getByText('Falta').closest('span')).toHaveStyle({ color: '#f87171' })
    expect(within(row).getByText('Presente').closest('span')).toHaveStyle({ color: '#34d399' })
    expect(document.body.innerHTML).not.toMatch(/#d5f5e3|#fadbd8|dark:|slate-/)
  })
})
