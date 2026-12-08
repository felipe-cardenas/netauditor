import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LANG_KEY } from '../../i18n/labels'
import { LanguageProvider } from '../../i18n/LanguageProvider'
import { mockFetch } from '../../test/helpers'
import { FindingsPage } from '../FindingsPage'
import { findingsHref } from './useFindingsParams'

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
})

function Loc() {
  const l = useLocation()
  return <div data-testid="loc">{l.pathname + l.search}</div>
}

function renderAt(route: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <LanguageProvider>
        <MemoryRouter initialEntries={[route]}>
          <Loc />
          <Routes>
            <Route path="/audits/:id/findings" element={<FindingsPage />} />
          </Routes>
        </MemoryRouter>
      </LanguageProvider>
    </QueryClientProvider>,
  )
}

const mk = (id: number, o: Record<string, unknown> = {}) => ({
  id, audit_id: 3, device_id: 1, hostname: 'sw-core', regla_id: 'SEC-001', categoria: 'Seguridad', subcategoria: 'Telnet',
  criticidad: 'Alta', hallazgo: `Hallazgo ${id}`, impacto: 'Impacto X', evidencia: '', comando_origen: 'show run',
  recomendacion: 'Haz Y', confianza: 'Alta', requiere_validacion_manual: true, motivo_validacion: 'Motivo Z', regla_origen: '', ...o,
})

const devices = [
  { id: 1, hostname: 'sw-core', hostname_original: 'sw-core', plataforma: 'ios', tipo_equipo: 'switch', confianza_hostname: 'alta', fuente_hostname: 'x', evidencia_hostname: '' },
  { id: 2, hostname: 'rtr-edge', hostname_original: 'rtr-edge', plataforma: 'ios', tipo_equipo: 'router', confianza_hostname: 'alta', fuente_hostname: 'x', evidencia_hostname: '' },
]
const base = [
  mk(1),
  mk(2, { device_id: 2, hostname: 'rtr-edge' }),
  mk(3, { regla_id: 'INT-002', categoria: 'Interfaces', criticidad: 'Baja', subcategoria: 'CRC', hallazgo: 'Errores CRC' }),
  mk(4, { regla_id: 'RTE-003', categoria: 'Routing', criticidad: 'Media', device_id: 2, hostname: 'rtr-edge', subcategoria: 'Rutas', hallazgo: 'Sin ruta' }),
]
const evidence = {
  hostname: 'sw-core', comando: 'show run', encontrado_salida: true, mensaje: null,
  lineas: [{ texto: 'linea previa', coincide: false }, { texto: 'transport input telnet', coincide: true }],
}
const routes = (findings: unknown[] = base) => [
  { path: '/api/audits/3/findings', body: findings },
  { path: '/api/audits/3/devices', body: devices },
  { path: '/api/audits/3/findings/1/evidence', body: evidence },
]

describe('Hallazgos fase 2', () => {
  it('lee criticidad y device de la URL y muestra chips quitables', async () => {
    mockFetch(routes())
    const user = userEvent.setup()
    renderAt('/audits/3/findings?criticidad=Alta&device=2&vista=lista')
    await screen.findByText('Hallazgo 2')
    expect(screen.queryByText('Hallazgo 1')).not.toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Quitar' })).toHaveLength(2)
    expect(screen.getByText('Equipo: rtr-edge')).toBeInTheDocument()
    await user.click(screen.getAllByRole('button', { name: 'Quitar' })[0])
    expect(screen.getByTestId('loc').textContent).not.toContain('criticidad')
    expect(screen.getByTestId('loc').textContent).toContain('device=2')
  })

  it('ignora valores inválidos de la URL', async () => {
    mockFetch(routes())
    renderAt('/audits/3/findings?criticidad=foo&device=abc&f=99999&vista=lista')
    await screen.findByText('Hallazgo 1')
    expect(screen.queryByRole('button', { name: 'Quitar' })).not.toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('vista por regla agrupa y expande con teclado', async () => {
    mockFetch(routes([mk(1), mk(2, { device_id: 2, hostname: 'rtr-edge' }), mk(3, { regla_id: 'INT-002', criticidad: 'Baja' })]))
    const user = userEvent.setup()
    renderAt('/audits/3/findings')
    const groups = await screen.findAllByRole('button', { expanded: false })
    expect(groups.map((g) => g.textContent)).toEqual([expect.stringContaining('SEC-001'), expect.stringContaining('INT-002')])
    expect(groups[0].textContent).toContain('2')
    expect(screen.queryByText('rtr-edge', { selector: 'span' })).not.toBeInTheDocument()
    groups[0].focus()
    await user.keyboard('{Enter}')
    expect(groups[0]).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('rtr-edge', { selector: 'span' })).toBeInTheDocument()
    expect(screen.getByText('sw-core', { selector: 'span' })).toBeInTheDocument()
  })

  it('vista lista conserva DataTable', async () => {
    mockFetch(routes())
    renderAt('/audits/3/findings?vista=lista')
    await screen.findByText('Hallazgo 1')
    expect(screen.getByRole('table')).toBeInTheDocument()
    expect(screen.getAllByRole('columnheader').length).toBeGreaterThan(5)
  })

  it('Enter abre el panel y Esc lo cierra devolviendo el foco', async () => {
    mockFetch(routes())
    const user = userEvent.setup()
    renderAt('/audits/3/findings?vista=lista')
    const row = (await screen.findByText('Hallazgo 1')).closest('tr')!
    row.focus()
    await user.keyboard('{Enter}')
    const dlg = await screen.findByRole('dialog')
    expect(dlg).toHaveAttribute('aria-modal', 'false')
    expect(dlg).toHaveAccessibleName('Hallazgo 1')
    expect(screen.getByTestId('loc').textContent).toContain('f=1')
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(row).toHaveFocus()
    expect(screen.getByTestId('loc').textContent).not.toContain('f=')
  })

  it('el panel marca las líneas de evidencia coincidentes', async () => {
    mockFetch(routes())
    renderAt('/audits/3/findings?vista=lista&f=1')
    const dlg = await screen.findByRole('dialog')
    expect(within(dlg).getByText('Impacto X')).toBeInTheDocument()
    expect(within(dlg).getByText('Haz Y')).toBeInTheDocument()
    expect(within(dlg).getByText('Motivo Z')).toBeInTheDocument()
    const hit = await within(dlg).findByText(/transport input telnet/)
    expect(hit.textContent).toContain('>>')
    expect(hit).toHaveAttribute('data-match', 'true')
    expect(within(dlg).getByText('linea previa')).not.toHaveAttribute('data-match')
    expect(within(dlg).getByRole('link', { name: 'sw-core' })).toHaveAttribute('href', '/audits/3/findings?device=1')
    expect(within(dlg).getByRole('button', { name: 'Ver salida completa' })).toBeInTheDocument()
  })

  it('q filtra por hallazgo, hostname, regla_id y subcategoría', async () => {
    mockFetch(routes())
    const user = userEvent.setup()
    renderAt('/audits/3/findings?vista=lista')
    await screen.findByText('Hallazgo 1')
    const box = screen.getByLabelText('Buscar')
    for (const [q, shown, hidden] of [
      ['crc', 'Errores CRC', 'Sin ruta'],
      ['rtr-edge', 'Sin ruta', 'Errores CRC'],
      ['RTE-003', 'Sin ruta', 'Errores CRC'],
      ['telnet', 'Hallazgo 1', 'Sin ruta'],
      ['sin ruta', 'Sin ruta', 'Hallazgo 1'],
    ]) {
      await user.clear(box)
      await user.type(box, q)
      expect(screen.getByText(shown)).toBeInTheDocument()
      expect(screen.queryByText(hidden)).not.toBeInTheDocument()
    }
    await user.clear(box)
    await user.type(box, 'zzz')
    expect(screen.getByText('No hay hallazgos que coincidan con los filtros.')).toBeInTheDocument()
    await user.click(screen.getAllByRole('button', { name: 'Limpiar filtros' })[0])
    expect(await screen.findByText('Hallazgo 1')).toBeInTheDocument()
  })

  it('con 600 hallazgos agrupados, abrir y cerrar el panel restaura el foco', async () => {
    const many = Array.from({ length: 600 }, (_, i) => mk(i + 1, { regla_id: `R-${String(i % 50).padStart(3, '0')}`, hostname: `h-${i}`, hallazgo: `Hallazgo ${i + 1}` }))
    mockFetch([...routes(many), { path: '/api/audits/3/findings/7/evidence', body: evidence }])
    const user = userEvent.setup()
    renderAt('/audits/3/findings')
    const groups = await screen.findAllByRole('button', { expanded: false })
    expect(groups).toHaveLength(50)
    await user.click(groups[6]) // R-006 contiene el hallazgo 7
    const opener = await screen.findByRole('button', { name: /Hallazgo 7\b/ })
    opener.focus()
    await user.keyboard('{Enter}')
    await screen.findByRole('dialog')
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(opener).toHaveFocus()
  })

  it('textos del panel en inglés', async () => {
    localStorage.setItem(LANG_KEY, 'en')
    mockFetch(routes())
    renderAt('/audits/3/findings?vista=lista&f=1')
    const dlg = await screen.findByRole('dialog')
    expect(within(dlg).getByText('Recommendation')).toBeInTheDocument()
    expect(within(dlg).getByText('Evidence')).toBeInTheDocument()
    expect(within(dlg).getByRole('button', { name: 'View full output' })).toBeInTheDocument()
  })

  it('findingsHref arma la URL solo con filtros definidos', () => {
    expect(findingsHref(3, {})).toBe('/audits/3/findings')
    expect(findingsHref(3, { criticidad: 'Alta', device: 2, vista: 'lista', q: 'a b' })).toBe('/audits/3/findings?criticidad=Alta&device=2&q=a+b&vista=lista')
    expect(findingsHref(3, { vista: 'regla', f: 5 })).toBe('/audits/3/findings?f=5')
  })
})
