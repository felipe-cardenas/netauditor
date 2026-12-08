import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import { LANG_KEY } from '../i18n/labels'
import { LanguageProvider } from '../i18n/LanguageProvider'
import { DataTable } from '../components/table/DataTable'
import { RulesTable } from '../components/rules/RulesTable'
import { FindingsPage } from '../pages/FindingsPage'
import { TopologyPage } from '../pages/TopologyPage'
import { mockFetch } from './helpers'

afterEach(() => {
  vi.unstubAllGlobals()
})

function renderWithLang(ui: React.ReactElement, route: string, path = '*') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <LanguageProvider>
        <MemoryRouter initialEntries={[route]}>
          <Routes>
            <Route path={path} element={ui} />
          </Routes>
        </MemoryRouter>
      </LanguageProvider>
    </QueryClientProvider>,
  )
}

const PROFILE = {
  rules: { security: true, interfaces: true, stp: true, routing: true, hardware: true, inventory: true, logging: true, wireless: true },
  analysis: { redact_sensitive: true, skip_invalid_files: false, parse_tech_support: false },
  coverage: { expected_commands: [] },
}

describe('selector de idioma en Ajustes', () => {
  it('elegir English traduce el menú lateral y el título de Ajustes', async () => {
    mockFetch([
      { path: '/api/config/audit-profile', body: PROFILE },
      { path: '/api/config/module-commands', body: {} },
    ])
    const user = userEvent.setup()
    renderWithLang(<App />, '/settings')

    expect(screen.getByRole('heading', { level: 1, name: 'Ajustes' })).toBeInTheDocument()
    expect(screen.getByText('Configuración Adaptativa de Auditoría')).toBeInTheDocument()
    const group = screen.getByRole('radiogroup', { name: 'Idioma' })
    const radios = within(group).getAllByRole('radio')
    expect(radios.map((r) => r.textContent)).toEqual(['Español', 'English'])
    expect(radios[0]).toHaveAttribute('aria-checked', 'true')

    await user.click(within(group).getByRole('radio', { name: 'English' }))

    const nav = screen.getByRole('navigation', { name: 'Main navigation' })
    for (const label of ['Home', 'Audits', 'Progress', 'Rules', 'Settings'].concat('New audit')) {
      expect(within(nav).getByRole('link', { name: label })).toBeInTheDocument()
    }
    expect(screen.getByRole('heading', { level: 1, name: 'Settings' })).toBeInTheDocument()
    expect(screen.getByText('Adaptive Audit Settings')).toBeInTheDocument()
    expect(screen.getByRole('radiogroup', { name: 'Language' })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'English' })).toHaveAttribute('aria-checked', 'true')
    expect(localStorage.getItem(LANG_KEY)).toBe('en')
    expect(document.documentElement.lang).toBe('en')
  })

  it('las flechas del teclado cambian de idioma', async () => {
    mockFetch([
      { path: '/api/config/audit-profile', body: PROFILE },
      { path: '/api/config/module-commands', body: {} },
    ])
    const user = userEvent.setup()
    renderWithLang(<App />, '/settings')
    screen.getByRole('radio', { name: 'Español' }).focus()
    await user.keyboard('{ArrowRight}')
    expect(screen.getByRole('radio', { name: 'English' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('radio', { name: 'English' })).toHaveFocus()
  })
})

describe('Hallazgos en inglés', () => {
  const finding = (id: number, criticidad: string, hallazgo: string) => ({
    id,
    regla_id: `R-${id}`,
    hallazgo,
    criticidad,
    hostname: 'sw1',
    categoria: 'Seguridad',
    subcategoria: 'SNMP',
    confianza: 'Alta',
    requiere_validacion_manual: false,
    comando_origen: 'show version',
  })

  it('muestra High y el filtro High sigue filtrando las filas Alta', async () => {
    localStorage.setItem(LANG_KEY, 'en')
    mockFetch([{ path: '/api/audits/3/findings', body: [finding(1, 'Alta', 'Telnet on'), finding(2, 'Baja', 'No banner')] }])
    const user = userEvent.setup()
    renderWithLang(<FindingsPage />, '/audits/3/findings', '/audits/:id/findings')

    await screen.findByText('Telnet on')
    expect(screen.getAllByText('High', { selector: 'span' }).length).toBeGreaterThan(0)
    expect(screen.getByText('Low', { selector: 'span' })).toBeInTheDocument()
    expect(screen.queryByText('Alta')).toBeNull()

    await user.selectOptions(screen.getByLabelText('Severity'), 'High')
    expect(screen.getByText('Telnet on')).toBeInTheDocument()
    expect(screen.queryByText('No banner')).toBeNull()
  })
})

describe('Descargas por enlace', () => {
  it('el enlace .vdx lleva lang=en', async () => {
    localStorage.setItem(LANG_KEY, 'en')
    mockFetch([
      {
        path: '/api/audits/9/topology',
        body: {
          audit_id: 9,
          nodes: [
            {
              id: 'sw1',
              hostname: 'SW1',
              type: 'switch_l3',
              model: 'C9300',
              platform: 'IOS-XE',
              layer: 'core',
              layer_overridden: false,
              audited: true,
              device_id: 5,
              findings: {},
              position: { x: 0, y: 0 },
            },
          ],
          links: [],
        },
      },
    ])
    renderWithLang(<TopologyPage />, '/audits/9/topology', '/audits/:id/topology')
    const a = await screen.findByRole('link', { name: 'Visio (VDX)', hidden: true })
    expect(a).toHaveAttribute('href', '/api/audits/9/topology/export.vdx?lang=en')
  })
})

describe('exportaciones en inglés', () => {
  function stubDownload() {
    const created = vi.fn(() => 'blob:x')
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: created, revokeObjectURL: vi.fn() }))
    const names: string[] = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      names.push(this.download)
    })
    return { created, names }
  }

  it('el Excel de la tabla lleva valores traducidos y el idioma en la petición', async () => {
    localStorage.setItem(LANG_KEY, 'en')
    const fetchMock = mockFetch([{ method: 'POST', path: '/api/xlsx', body: {} }])
    const { created } = stubDownload()
    const rows = [{ hostname: 'sw1', criticidad: 'Alta', categoria: 'Seguridad', confianza: 'Media' }]
    const columns = ['hostname', 'criticidad', 'categoria', 'confianza'].map((key) => ({ key }))
    const user = userEvent.setup()
    renderWithLang(<DataTable rows={rows} columns={columns} storageKey="xl-en" exportName="Findings" />, '/')
    await user.click(screen.getByRole('button', { name: 'Export to Excel' }))
    await vi.waitFor(() => expect(created).toHaveBeenCalled())
    const req = fetchMock.mock.calls.map((c) => c[0]).find((r) => r instanceof Request && r.method === 'POST') as Request
    expect(req.headers.get('Accept-Language')).toBe('en')
    const body = await req.clone().json()
    expect(body.rows).toEqual([{ hostname: 'sw1', criticidad: 'High', categoria: 'Security', confianza: 'Medium' }])
  })

  it('la plantilla de reglas se descarga con nombre en inglés', async () => {
    localStorage.setItem(LANG_KEY, 'en')
    mockFetch([
      { path: '/api/rules', body: [] },
      { path: '/api/rules/template.xlsx', body: {} },
    ])
    const { names } = stubDownload()
    const user = userEvent.setup()
    renderWithLang(<RulesTable />, '/')
    await user.click(await screen.findByRole('button', { name: /Export Excel template|template/i }))
    await vi.waitFor(() => expect(names).toEqual(['audit_rules.xlsx']))
  })
})

describe('guardia de i18n', () => {
  function sources(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
      const p = join(dir, name)
      if (statSync(p).isDirectory()) return name === 'i18n' || name === 'test' || name === '__tests__' ? [] : sources(p)
      return /\.(ts|tsx)$/.test(name) ? [p] : []
    })
  }

  it('ningún archivo fuera de i18n/ y de las pruebas importa el diccionario es', () => {
    const root = join(process.cwd(), 'src')
    const offenders = sources(root)
      .filter((f) => /from\s+['"][^'"]*i18n\/es['"]/.test(readFileSync(f, 'utf8')))
      .map((f) => relative(root, f).split(sep).join('/'))
    expect(offenders).toEqual([])
  })
})
