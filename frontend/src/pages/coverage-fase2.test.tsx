import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ToastProvider } from '../ui/Toast'
import { mockFetch, renderApp } from '../test/helpers'
import { CoveragePage } from './CoveragePage'

const opts = { route: '/audits/3/coverage', path: '/audits/:id/coverage' }
const cmd = (comando: string, encontrado: boolean) => ({ comando, encontrado, confianza: 'alta' })
const base = {
  global: { porcentaje: 50, encontrados: 2, total: 4 },
  equipos: [
    { device_id: 1, hostname: 'SW-Core', porcentaje: 100, comandos: [cmd('show run', true), cmd('show vlan', true)] },
    { device_id: 2, hostname: 'rtr-edge', porcentaje: 0, comandos: [cmd('show run', false), cmd('show ip route', false)] },
  ],
  faltantes: [
    { plataforma: 'ios', comandos: ['show ip route', 'show run'], equipos: ['rtr-edge'], reglas_sin_evaluar: ['R1', 'R2'] },
  ],
}
const go = (body: unknown = base) => {
  mockFetch([{ path: '/api/audits/3/coverage', body }])
  return renderApp(
    <ToastProvider>
      <CoveragePage />
    </ToastProvider>,
    opts,
  )
}

afterEach(() => vi.restoreAllMocks())

describe('CoveragePage fase 2', () => {
  it('matriz equipos × comandos con ícono y texto por celda', async () => {
    go()
    const table = await screen.findByRole('table')
    expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(
      expect.arrayContaining(['show run', 'show vlan', 'show ip route']),
    )
    const row = within(table).getByRole('row', { name: /SW-Core/ })
    expect(within(row).getAllByText('Presente').length).toBe(2)
    expect(within(row).getByText('Sin dato')).toBeInTheDocument()
    expect(within(within(table).getByRole('row', { name: /rtr-edge/ })).getAllByText('Falta').length).toBe(2)
  })

  it('el hostname enlaza a findings?device=<id>', async () => {
    go()
    const link = await screen.findByRole('link', { name: 'rtr-edge' })
    expect(link).toHaveAttribute('href', '/audits/3/findings?device=2')
  })

  it('"Recolecte estos comandos" por plataforma con botón Copiar', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    go()
    await screen.findByRole('table')
    // user-event instala su propio clipboard; se redefine tras setup
    const user = userEvent.setup()
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    const block = screen.getByRole('region', { name: /ios/ })
    expect(within(block).getByText('Recolecte estos comandos')).toBeInTheDocument()
    await user.click(within(block).getByRole('button', { name: /Copiar/ }))
    expect(writeText).toHaveBeenCalledWith('show ip route\nshow run')
    expect(await screen.findByText('Copiado')).toBeInTheDocument()
  })

  it('lista las reglas que dependen de esos comandos', async () => {
    go()
    expect(await screen.findByText('Reglas que dependen de estos comandos')).toBeInTheDocument()
    expect(screen.getByText('R1, R2')).toBeInTheDocument()
  })

  it('sin faltantes: mensaje de cobertura completa', async () => {
    go({ ...base, faltantes: [] })
    expect(await screen.findByText('Cobertura completa: no faltan comandos.')).toBeInTheDocument()
    expect(screen.queryByText('Recolecte estos comandos')).toBeNull()
  })

  it('sin entradas de cobertura: EmptyState', async () => {
    go({ global: { porcentaje: null, encontrados: 0, total: 0 }, equipos: [], faltantes: [] })
    expect(await screen.findByText('Esta auditoría no tiene datos de cobertura.')).toBeInTheDocument()
    expect(screen.queryByRole('table')).toBeNull()
  })

  it('fallo del portapapeles: toast de error', async () => {
    go()
    await screen.findByRole('table')
    const user = userEvent.setup()
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn().mockRejectedValue(new Error('x')) }, configurable: true })
    await user.click(screen.getByRole('button', { name: /Copiar/ }))
    expect(await screen.findByText('No se pudo copiar al portapapeles.')).toBeInTheDocument()
  })
})
