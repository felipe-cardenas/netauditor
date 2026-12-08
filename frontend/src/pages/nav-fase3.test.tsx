import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import App from '../App'
import { LanguageProvider } from '../i18n/LanguageProvider'
import { LANG_KEY } from '../i18n/labels'
import { mockFetch } from '../test/helpers'

const mk = (id: number, extra: object = {}) => ({
  id,
  nombre: `Auditoría ${id}`,
  cliente: 'Demo Corp',
  fecha: `2026-12-0${id}T10:00:00`,
  descripcion: '',
  estado: 'completado',
  device_count: 4,
  finding_count: 2,
  client_id: 1,
  previous_audit_id: null,
  descartados: 0,
  heredados: 0,
  ...extra,
})

const PROFILE = {
  rules: { security: true, interfaces: true, stp: true, routing: true, hardware: true, inventory: true, logging: true, wireless: true },
  analysis: { redact_sensitive: true, skip_invalid_files: false, parse_tech_support: false },
  coverage: { expected_commands: [] },
}

function Loc() {
  const l = useLocation()
  return <div data-testid="loc">{`${l.pathname}${l.search}`}</div>
}

function renderAt(route: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <LanguageProvider>
        <MemoryRouter initialEntries={[route]}>
          <App />
          <Loc />
        </MemoryRouter>
      </LanguageProvider>
    </QueryClientProvider>,
  )
}

const base = [
  { path: '/api/config/audit-profile', body: PROFILE },
  { path: '/api/config/module-commands', body: {} },
  { path: '/api/rules', body: [] },
]

describe('navegación fase 3', () => {
  it('sidebar order and recents', async () => {
    const audits = [mk(4), mk(3), mk(2), mk(1)]
    mockFetch([{ path: '/api/audits', body: audits }, ...base])
    renderAt('/')
    const nav = screen.getByRole('navigation', { name: 'Navegación principal' })
    await within(nav).findByRole('link', { name: 'Auditoría 4' })
    const links = within(nav).getAllByRole('link')
    expect(links.map((a) => a.getAttribute('href'))).toEqual([
      '/',
      '/audits/new',
      '/',
      '/audits',
      '/progress',
      '/rules',
      '/audits/4/summary',
      '/audits/3/summary',
      '/audits/2/summary',
      '/settings',
    ])
    expect(within(nav).getByRole('link', { name: 'Auditoría 4' })).toHaveAttribute('title', 'Auditoría 4')
    expect(within(nav).queryByRole('link', { name: 'Auditoría 1' })).toBeNull()
    expect(within(nav).getByText('Recientes')).toBeInTheDocument()
    expect(nav.querySelectorAll('.btn-primary')).toHaveLength(1)
  })

  it('sidebar hides Recientes when there are no audits', async () => {
    mockFetch([{ path: '/api/audits', body: [] }, ...base])
    renderAt('/')
    const nav = screen.getByRole('navigation', { name: 'Navegación principal' })
    await within(nav).findByRole('link', { name: 'Ajustes' })
    expect(within(nav).queryByText('Recientes')).toBeNull()
  })

  it('legacy routes redirect keeping query', async () => {
    mockFetch([{ path: '/api/audits', body: [mk(3), mk(7)] }, { path: '/api/compare', body: {} }, ...base])
    const a = renderAt('/compare?a=3&b=7')
    expect(await screen.findByTestId('loc')).toHaveTextContent('/progress?a=3&b=7')
    a.unmount()
    renderAt('/config')
    expect(await screen.findByTestId('loc')).toHaveTextContent(/^\/settings$/)
  })

  it('audit tabs in header with aria-current', async () => {
    mockFetch([{ path: '/api/audits/3', body: mk(3) }, { path: '/api/audits', body: [mk(3)] }, { path: '/api/audits/3/findings', body: [] }, ...base])
    renderAt('/audits/3/findings')
    const tabs = await screen.findByRole('navigation', { name: 'Secciones de la auditoría' })
    const links = within(tabs).getAllByRole('link')
    expect(links.map((l) => l.textContent)).toEqual(['Resumen', 'Hallazgos', 'Equipos', 'Cobertura', 'Topología', 'Entregables'])
    expect(links.map((l) => l.getAttribute('href'))).toEqual(
      ['summary', 'findings', 'devices', 'coverage', 'topology', 'export'].map((s) => `/audits/3/${s}`),
    )
    expect(within(tabs).queryAllByRole('tab')).toHaveLength(0)
    expect(links.filter((l) => l.getAttribute('aria-current') === 'page').map((l) => l.textContent)).toEqual(['Hallazgos'])
    // la barra lateral ya no lleva el grupo de la auditoría
    expect(screen.queryByRole('group', { name: 'Navegación de auditoría' })).toBeNull()
  })

  it('keeps keyboard focus on the tab link after clicking or pressing Enter', async () => {
    mockFetch([
      { path: '/api/audits/3', body: mk(3) },
      { path: '/api/audits', body: [mk(3)] },
      { path: '/api/audits/3/findings', body: [] },
      { path: '/api/audits/3/devices', body: [] },
      ...base,
    ])
    renderAt('/audits/3/summary')
    const user = userEvent.setup()
    const tabs = await screen.findByRole('navigation', { name: 'Secciones de la auditoría' })
    const findings = within(tabs).getByRole('link', { name: 'Hallazgos' })
    await user.click(findings)
    expect(await screen.findByTestId('loc')).toHaveTextContent('/audits/3/findings')
    expect(screen.getByRole('navigation', { name: 'Secciones de la auditoría' })).toBe(tabs)
    expect(findings).toBeInTheDocument()
    expect(findings).toHaveFocus()
    const devices = within(tabs).getByRole('link', { name: 'Equipos' })
    devices.focus()
    await user.keyboard('{Enter}')
    expect(await screen.findByTestId('loc')).toHaveTextContent('/audits/3/devices')
    expect(devices).toBeInTheDocument()
    expect(devices).toHaveFocus()
  })

  it('settings has language and profile sections', async () => {
    mockFetch([...base])
    localStorage.removeItem(LANG_KEY)
    renderAt('/settings')
    const user = userEvent.setup()
    expect(screen.getByRole('heading', { level: 1, name: 'Ajustes' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'Preferencias' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'Perfil' })).toBeInTheDocument()
    expect(await screen.findByRole('checkbox', { name: 'Seguridad' })).toBeChecked()
    const group = screen.getByRole('radiogroup', { name: 'Idioma' })
    await user.click(within(group).getByRole('radio', { name: 'English' }))
    expect(screen.getByRole('heading', { level: 1, name: 'Settings' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'Profile' })).toBeInTheDocument()
    expect(localStorage.getItem(LANG_KEY)).toBe('en')
    localStorage.removeItem(LANG_KEY)
  })

  it('rules page shows the rules table', async () => {
    mockFetch([...base])
    renderAt('/rules')
    expect(screen.getByRole('heading', { level: 1, name: 'Reglas' })).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: '+ Nueva Regla' })).toBeInTheDocument()
  })

  it('compare with previous disabled with reason', async () => {
    mockFetch([
      { path: '/api/audits/5', body: mk(5, { previous_audit_id: 2 }) },
      { path: '/api/audits/6', body: mk(6, { previous_audit_id: null }) },
      { path: '/api/audits/8', body: mk(8, { client_id: null, previous_audit_id: null }) },
      { path: '/api/audits', body: [] },
      ...base,
    ])
    const view = renderAt('/audits/5/summary')
    const link = await screen.findByRole('link', { name: 'Comparar con anterior' })
    expect(link).toHaveAttribute('href', '/progress?a=2&b=5')
    view.unmount()

    const v2 = renderAt('/audits/6/summary')
    const off = await screen.findByText('Comparar con anterior')
    expect(off.closest('[aria-disabled="true"]')).not.toBeNull()
    expect(screen.queryByRole('link', { name: 'Comparar con anterior' })).toBeNull()
    expect(screen.getByText('Sin auditoría anterior de este cliente')).toBeVisible()
    v2.unmount()

    renderAt('/audits/8/summary')
    await screen.findByText('Comparar con anterior')
    expect(screen.getByText('Sin cliente asignado')).toBeVisible()
    vi.unstubAllGlobals()
  })
})
