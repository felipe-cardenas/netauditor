import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AuditLayout } from '../../components/layout/AuditLayout'
import { LANG_KEY } from '../../i18n/labels'
import { LanguageProvider } from '../../i18n/LanguageProvider'
import { mockFetch } from '../../test/helpers'
import { ToastProvider } from '../../ui/Toast'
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
        <ToastProvider>
          <MemoryRouter initialEntries={[route]}>
            <Loc />
            <Routes>
              <Route path="/audits/:id/findings" element={<FindingsPage />} />
            </Routes>
          </MemoryRouter>
        </ToastProvider>
      </LanguageProvider>
    </QueryClientProvider>,
  )
}

const mk = (id: number, o: Record<string, unknown> = {}) => ({
  id, audit_id: 3, device_id: 1, hostname: 'sw-core', regla_id: 'SEC-001', categoria: 'Seguridad', subcategoria: 'Telnet',
  criticidad: 'Alta', hallazgo: `Hallazgo ${id}`, impacto: 'Impacto X', evidencia: '', comando_origen: 'show run',
  recomendacion: 'Haz Y', confianza: 'Alta', requiere_validacion_manual: false, motivo_validacion: '', regla_origen: '',
  objeto: '', estado: 'abierto', nota: '', heredado: false, origen_audit_id: null, origen_audit_nombre: null, reaparecido_de: null, ...o,
})

const evidence = { hostname: 'sw-core', comando: 'show run', encontrado_salida: true, mensaje: null, lineas: [] }

function routes(findings: unknown[] | (() => unknown), extra: { method?: string; path: string; body?: unknown }[] = []) {
  return [
    { path: '/api/audits/3/findings', body: findings },
    { path: '/api/audits/3/devices', body: [] },
    ...[1, 2, 3, 4].map((i) => ({ path: `/api/audits/3/findings/${i}/evidence`, body: evidence })),
    ...extra,
  ]
}

/** URL de cada GET a la lista de hallazgos. */
function findingsCalls(fn: ReturnType<typeof mockFetch>): URL[] {
  return fn.mock.calls
    .map(([input]) => new URL(input instanceof Request ? input.url : String(input), 'http://localhost'))
    .filter((u) => u.pathname === '/api/audits/3/findings')
}

async function putBodies(fn: ReturnType<typeof mockFetch>): Promise<unknown[]> {
  const reqs = fn.mock.calls.map(([input]) => input).filter((i): i is Request => i instanceof Request && i.method === 'PUT')
  return Promise.all(reqs.map((r) => r.clone().json()))
}

describe('triage en Hallazgos (fase 3)', () => {
  it('default estado is vigentes and not in url', async () => {
    const fn = mockFetch(routes([mk(1)]))
    renderAt('/audits/3/findings?estado=foo')
    await screen.findByText('Hallazgo 1')
    const group = screen.getByRole('group', { name: 'Estado' })
    expect(within(group).getByRole('button', { name: 'Vigentes' })).toHaveAttribute('aria-pressed', 'true')
    expect(findingsCalls(fn).every((u) => u.searchParams.get('estado') === 'vigentes')).toBe(true)
    expect(findingsHref(3, { estado: 'vigentes' })).toBe('/audits/3/findings')
    expect(findingsHref(3, { estado: 'todos' })).toBe('/audits/3/findings?estado=todos')
  })

  it('estado chip writes url and refetches with estado', async () => {
    const fn = mockFetch(routes([mk(1)]))
    const user = userEvent.setup()
    renderAt('/audits/3/findings')
    await screen.findByText('Hallazgo 1')
    const group = screen.getByRole('group', { name: 'Estado' })
    expect(within(group).getAllByRole('button').map((b) => b.textContent)).toEqual([
      'Vigentes', 'Pendientes', 'Todos', 'Abiertos', 'Aceptados', 'Falsos positivos', 'Corregidos',
    ])
    await user.click(within(group).getByRole('button', { name: 'Falsos positivos' }))
    expect(screen.getByTestId('loc').textContent).toBe('/audits/3/findings?estado=falso_positivo')
    await waitFor(() => expect(findingsCalls(fn).some((u) => u.searchParams.get('estado') === 'falso_positivo')).toBe(true))
    await user.click(within(group).getByRole('button', { name: 'Vigentes' }))
    expect(screen.getByTestId('loc').textContent).toBe('/audits/3/findings')
  })

  it('detail panel sets estado with note via keyboard', async () => {
    const fn = mockFetch(routes([mk(1)], [{ method: 'PUT', path: '/api/audits/3/triage', body: { updated: 1 } }]))
    const user = userEvent.setup()
    renderAt('/audits/3/findings?f=1')
    const dlg = await screen.findByRole('dialog')
    const radios = within(dlg).getAllByRole('radio')
    expect(radios.map((r) => r.getAttribute('value'))).toEqual(['abierto', 'aceptado', 'falso_positivo', 'corregido'])
    expect(within(dlg).getByRole('radio', { name: 'Abierto' })).toBeChecked()
    await user.tab()
    expect(within(dlg).getByRole('radio', { name: 'Abierto' })).toHaveFocus()
    await user.keyboard('{ArrowDown}')
    expect(within(dlg).getByRole('radio', { name: 'Aceptado' })).toBeChecked()
    await user.tab()
    const note = within(dlg).getByRole('textbox', { name: 'Nota' })
    expect(note).toHaveFocus()
    expect(note).toHaveAttribute('maxLength', '2000')
    await user.keyboard('Riesgo asumido')
    await user.tab()
    const save = within(dlg).getByRole('button', { name: 'Guardar' })
    expect(save).toHaveFocus()
    expect(save.className).not.toContain('btn-primary')
    await user.keyboard('{Enter}')
    await waitFor(async () => expect(await putBodies(fn)).toEqual([{ finding_ids: [1], estado: 'aceptado', nota: 'Riesgo asumido' }]))
    expect(await screen.findByText('Estado guardado.')).toBeInTheDocument()
  })

  it('inherited badge and revert', async () => {
    const inherited = mk(1, { estado: 'aceptado', heredado: true, origen_audit_id: 2, origen_audit_nombre: 'Auditoría Q1', nota: 'ok' })
    const orphan = mk(2, { estado: 'corregido', heredado: true, hallazgo: 'Hallazgo 2' })
    const fn = mockFetch(routes([inherited, orphan], [{ method: 'PUT', path: '/api/audits/3/triage', body: { updated: 1 } }]))
    const user = userEvent.setup()
    renderAt('/audits/3/findings?vista=lista&f=1')
    const dlg = await screen.findByRole('dialog')
    const table = screen.getByRole('table')
    const badges = within(table).getAllByText('Heredado')
    expect(badges[0].closest('[title]')).toHaveAttribute('title', 'Heredado de Auditoría Q1')
    expect(badges[1].closest('[title]')).toHaveAttribute('title', 'Heredado de una auditoría anterior')
    expect(within(table).getByText('Aceptado')).toBeInTheDocument()
    expect(within(dlg).getByText('Heredado de Auditoría Q1')).toBeInTheDocument()
    await user.click(within(dlg).getByRole('button', { name: 'Revertir' }))
    await waitFor(async () => expect(await putBodies(fn)).toEqual([{ finding_ids: [1], estado: 'abierto' }]))
  })

  it('reappeared notice', async () => {
    mockFetch(routes([mk(1, { reaparecido_de: { audit_id: 2, nombre: 'Auditoría Q1' } }), mk(2)]))
    renderAt('/audits/3/findings?f=1')
    const dlg = await screen.findByRole('dialog')
    expect(within(dlg).getByRole('note')).toHaveTextContent('Reapareció (marcado corregido en Auditoría Q1)')
  })

  it('objeto shown in panel and grouped row', async () => {
    mockFetch(routes([mk(1, { objeto: 'Gi1/0/1' }), mk(2, { objeto: '' })]))
    const user = userEvent.setup()
    renderAt('/audits/3/findings?f=1')
    let dlg = await screen.findByRole('dialog')
    expect(within(dlg).getByText('Objeto')).toBeInTheDocument()
    expect(within(dlg).getByText('Gi1/0/1')).toBeInTheDocument()
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await user.click(screen.getByRole('button', { expanded: false }))
    const [row1, row2] = screen.getAllByRole('button', { name: /^sw-core/ })
    expect(row1).toHaveTextContent('sw-core · Gi1/0/1')
    expect(row1).toHaveTextContent('Hallazgo 1')
    expect(row2).toHaveTextContent('Hallazgo 2')
    expect(row2).not.toHaveTextContent('·')
    await user.click(row2)
    dlg = await screen.findByRole('dialog')
    expect(within(dlg).queryByText('Objeto')).not.toBeInTheDocument()
  })

  it('objeto shown as secondary text in list view', async () => {
    mockFetch(routes([mk(1, { objeto: 'Gi1/0/1' })]))
    renderAt('/audits/3/findings?vista=lista')
    const row = (await screen.findByText('Hallazgo 1')).closest('tr')!
    expect(within(row).getByText('Gi1/0/1')).toBeInTheDocument()
  })

  it('batch action clears selection and keeps focus', async () => {
    let marked = false
    const all = [mk(1), mk(2), mk(3, { regla_id: 'INT-002', hallazgo: 'Hallazgo 3' })]
    const fn = mockFetch(
      routes(() => (marked ? all.filter((f) => f.id === 3) : all), [
        { method: 'PUT', path: '/api/audits/3/triage', body: () => ((marked = true), { updated: 2 }) },
      ]),
    )
    const user = userEvent.setup()
    renderAt('/audits/3/findings?vista=lista')
    await screen.findByText('Hallazgo 1')
    expect(screen.queryByRole('region', { name: 'Acciones en lote' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('checkbox', { name: 'Seleccionar Hallazgo 1' }))
    const bar = screen.getByRole('region', { name: 'Acciones en lote' })
    expect(within(bar).getByText('1 seleccionado')).toBeInTheDocument()
    await user.click(screen.getByRole('checkbox', { name: 'Seleccionar Hallazgo 2' }))
    expect(within(bar).getByText('2 seleccionados')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await user.type(within(bar).getByRole('textbox', { name: 'Nota (opcional)' }), 'Revisado')
    await user.click(within(bar).getByRole('button', { name: 'Falso positivo' }))
    await waitFor(async () => expect(await putBodies(fn)).toEqual([{ finding_ids: [1, 2], estado: 'falso_positivo', nota: 'Revisado' }]))
    await waitFor(() => expect(screen.queryByText('Hallazgo 1')).not.toBeInTheDocument())
    expect(screen.queryByText('Hallazgo 2')).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Acciones en lote' })).not.toBeInTheDocument()
    const heading = screen.getByRole('heading', { name: '1 hallazgo' })
    expect(heading).toHaveAttribute('tabindex', '-1')
    expect(document.activeElement).toBe(heading)
    expect(await screen.findByText('2 hallazgos actualizados')).toBeInTheDocument()
  })

  it('panel save that removes the finding closes the panel and focuses results', async () => {
    let marked = false
    const all = [mk(1), mk(2)]
    mockFetch(
      routes(() => (marked ? all.filter((f) => f.id === 2) : all), [
        { method: 'PUT', path: '/api/audits/3/triage', body: () => ((marked = true), { updated: 1 }) },
      ]),
    )
    const user = userEvent.setup()
    renderAt('/audits/3/findings?vista=lista&f=1')
    const dlg = await screen.findByRole('dialog')
    await user.click(within(dlg).getByRole('radio', { name: 'Falso positivo' }))
    await user.click(within(dlg).getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.getByTestId('loc').textContent).toBe('/audits/3/findings?vista=lista')
    const heading = screen.getByRole('heading', { name: '1 hallazgo' })
    expect(document.activeElement).toBe(heading)
    expect(await screen.findByText('Estado guardado.')).toBeInTheDocument()
  })

  it('empty vigentes after triaging everything is not "no findings"', async () => {
    mockFetch(routes([], [{ path: '/api/audits/3', body: auditBody(0, 2, 0) }]))
    const user = userEvent.setup()
    renderAt('/audits/3/findings')
    expect(await screen.findByText('No hay hallazgos que coincidan con los filtros.')).toBeInTheDocument()
    expect(screen.queryByText('Esta auditoría no tiene hallazgos.')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Ver todos' }))
    expect(screen.getByTestId('loc').textContent).toBe('/audits/3/findings?estado=todos')
  })

  it('empty non-default estado offers a way back', async () => {
    mockFetch(routes([], [{ path: '/api/audits/3', body: auditBody(3, 0, 0) }]))
    const user = userEvent.setup()
    renderAt('/audits/3/findings?estado=aceptado')
    expect(await screen.findByText('No hay hallazgos que coincidan con los filtros.')).toBeInTheDocument()
    expect(screen.queryByText('Esta auditoría no tiene hallazgos.')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ver todos' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Limpiar filtros' }))
    expect(screen.getByTestId('loc').textContent).toBe('/audits/3/findings')
  })

  it('audit with zero findings in total keeps "no findings"', async () => {
    mockFetch(routes([], [{ path: '/api/audits/3', body: auditBody(0, 0, 0) }]))
    renderAt('/audits/3/findings')
    expect(await screen.findByText('Esta auditoría no tiene hallazgos.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Ver todos' })).not.toBeInTheDocument()
  })

  it('empty states in english', async () => {
    localStorage.setItem(LANG_KEY, 'en')
    mockFetch(routes([], [{ path: '/api/audits/3', body: auditBody(0, 1, 0) }]))
    renderAt('/audits/3/findings')
    expect(await screen.findByText('No findings match the filters.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'View all' })).toBeInTheDocument()
  })

  it('select all visible and group checkbox in rule view', async () => {
    const fn = mockFetch(
      routes([mk(1), mk(2), mk(3, { regla_id: 'INT-002', criticidad: 'Baja' })], [
        { method: 'PUT', path: '/api/audits/3/triage', body: { updated: 2 } },
      ]),
    )
    const user = userEvent.setup()
    renderAt('/audits/3/findings')
    await user.click(await screen.findByRole('checkbox', { name: 'Seleccionar los hallazgos visibles de SEC-001' }))
    const bar = screen.getByRole('region', { name: 'Acciones en lote' })
    expect(within(bar).getByText('2 seleccionados')).toBeInTheDocument()
    await user.click(screen.getByRole('checkbox', { name: 'Seleccionar todo lo visible' }))
    expect(within(bar).getByText('3 seleccionados')).toBeInTheDocument()
    await user.click(within(bar).getByRole('button', { name: 'Reabrir' }))
    await waitFor(async () => expect(await putBodies(fn)).toEqual([{ finding_ids: [1, 2, 3], estado: 'abierto', nota: null }]))
  })
})

function auditBody(finding_count: number, descartados: number, heredados: number) {
  return {
    id: 3, nombre: 'Auditoría 3', cliente: 'Demo Corp', fecha: '2026-12-03T10:00:00', descripcion: '', estado: 'completado',
    device_count: 4, finding_count, client_id: 1, previous_audit_id: 2, heredados, descartados,
  }
}

function renderLayout(audit: Record<string, unknown>) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  mockFetch([{ path: '/api/audits/3', body: audit }])
  return render(
    <QueryClientProvider client={client}>
      <LanguageProvider>
        <MemoryRouter initialEntries={['/audits/3/summary']}>
          <Routes>
            <Route path="/audits/:id" element={<AuditLayout />}>
              <Route path="summary" element={<div />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </LanguageProvider>
    </QueryClientProvider>,
  )
}

const audit = (heredados: number, descartados: number) => ({
  id: 3, nombre: 'Auditoría 3', cliente: 'Demo Corp', fecha: '2026-12-03T10:00:00', descripcion: '', estado: 'completado',
  device_count: 4, finding_count: 2, client_id: 1, previous_audit_id: 2, heredados, descartados,
})

describe('contadores de triage en el encabezado', () => {
  it('header shows heredados and descartados counts with plural', async () => {
    const cases: [string, number, string, string][] = [
      ['es', 1, '1 heredado', '1 descartado'],
      ['es', 2, '2 heredados', '2 descartados'],
      ['en', 1, '1 inherited finding', '1 dismissed finding'],
      ['en', 2, '2 inherited findings', '2 dismissed findings'],
    ]
    for (const [lang, n, inh, disc] of cases) {
      localStorage.setItem(LANG_KEY, lang)
      const { unmount } = renderLayout(audit(n, n))
      const link = await screen.findByRole('link', { name: inh })
      // solo los heredados de toda la auditoría (incluidos los falsos positivos heredados)
      expect(link).toHaveAttribute('href', '/audits/3/findings?estado=todos&heredado=1')
      expect(link).toHaveClass('inline-flex', 'min-h-6')
      const discLink = screen.getByRole('link', { name: disc })
      expect(discLink).toHaveAttribute('href', '/audits/3/findings?estado=falso_positivo')
      expect(discLink).toHaveClass('inline-flex', 'min-h-6')
      unmount()
      vi.unstubAllGlobals()
    }
  })

  it('hides counts when zero', async () => {
    renderLayout(audit(0, 0))
    await screen.findByRole('heading', { name: 'Auditoría 3' })
    expect(screen.queryByText(/heredado/)).not.toBeInTheDocument()
    expect(screen.queryByText(/descartado/)).not.toBeInTheDocument()
  })
})
