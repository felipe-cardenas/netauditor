import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LANG_KEY } from '../i18n/labels'
import { LanguageProvider } from '../i18n/LanguageProvider'
import { FakeWebSocket } from '../test/FakeWebSocket'
import { mockFetch } from '../test/helpers'
import { ToastProvider } from '../ui/Toast'
import { AuditsPage } from './AuditsPage'
import { ComparePage } from './ComparePage'
import { CoveragePage } from './CoveragePage'
import { ExportPage } from './ExportPage'
import { FindingsPage } from './FindingsPage'
import { HomePage } from './HomePage'
import { NewAuditPage } from './NewAuditPage'
import { SummaryPage } from './SummaryPage'

// La guardia de i18n impide importar el diccionario es fuera de i18n/ y test/: se detecta el español por palabras propias.
const SPANISH = /\b(Resumen|Hallazgos?|Cobertura|Entregables|Nueva auditor[ií]a|Auditor[ií]as|Equipos?|Criticidad|Eliminar|Exportar|Descargar|Iniciar|Cargando|Buscar|Cerrar|Deshacer|Nombre|Archivo|Completitud|Comparar|Progreso|Sin datos|Copiado|Privacidad|Pendiente|Hecho|Detenido|En curso|Etapas|Avisos|Extraer|Analizar|Clasificar|Separar|Evaluar|Calcular|Completado|Impacto|Recomendaci[oó]n|Motivo|Confianza|Validaci[oó]n|Salida|Idioma|Acciones|Anonimizar|Ver)\b/

const LONG = 'Sede-' + 'x'.repeat(195)
const audit = { id: 3, nombre: 'Demo audit', cliente: 'Demo Client', fecha: '2026-12-01T10:00:00', descripcion: '', estado: 'completada', device_count: 2, finding_count: 3 }
const longAudit = { ...audit, id: 4, nombre: LONG }
const finding = {
  id: 1, audit_id: 3, device_id: 1, hostname: 'sw-core', regla_id: 'SEC-001', categoria: 'Security', subcategoria: 'Telnet',
  criticidad: 'Alta', hallazgo: 'Telnet enabled', impacto: 'Impact', evidencia: '', comando_origen: 'show run',
  recomendacion: 'Fix it', confianza: 'Alta', requiere_validacion_manual: false, motivo_validacion: '', regla_origen: '',
}
const routes = [
  { path: '/api/audits', body: [audit, longAudit] },
  { path: '/api/audits/3', body: audit },
  {
    path: '/api/audits/3/summary',
    body: {
      audit, total_equipos: 2, total_hallazgos: 3, por_criticidad: { Alta: 1, Media: 2, Baja: 0 },
      por_categoria: [{ categoria: 'Security', cantidad: 3 }],
      top_equipos: [{ hostname: 'sw-core', device_id: 1, cantidad: 3, por_criticidad: { Alta: 1, Media: 2, Baja: 0 } }],
      top_reglas: [{ regla_id: 'SEC-001', hallazgo: 'Telnet enabled', criticidad: 'Alta', equipos: 1, cantidad: 3 }],
      completitud: 80, limitaciones: [],
    },
  },
  {
    path: '/api/audits/3/coverage',
    body: {
      global: { porcentaje: 50, encontrados: 1, total: 2 },
      equipos: [{ device_id: 1, hostname: 'sw-core', porcentaje: 50, comandos: [{ comando: 'show run', encontrado: true, confianza: 'alta' }] }],
      faltantes: [{ plataforma: 'ios', comandos: ['show vlan'], equipos: ['sw-core'], reglas_sin_evaluar: [] }],
    },
  },
  { path: '/api/audits/3/findings', body: [finding] },
  { path: '/api/audits/3/devices', body: [] },
  { path: '/api/config/audit-profile', body: { rules: {}, analysis: { redact_sensitive: true, skip_invalid_files: false, parse_tech_support: false }, coverage: { expected_commands: [] } } },
]

function renderAt(ui: React.ReactElement, route: string, path = '*') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <LanguageProvider>
        <ToastProvider>
          <MemoryRouter initialEntries={[route]}>
            <Routes>
              <Route path={path} element={ui} />
            </Routes>
          </MemoryRouter>
        </ToastProvider>
      </LanguageProvider>
    </QueryClientProvider>,
  )
}

/** Texto visible más los atributos accesibles (aria-label, title, placeholder), que también se leen. */
function visibleStrings(): string[] {
  const out = [document.body.textContent ?? '']
  for (const el of document.body.querySelectorAll('[aria-label],[title],[placeholder]')) {
    for (const a of ['aria-label', 'title', 'placeholder']) {
      const v = el.getAttribute(a)
      if (v && v !== LONG) out.push(v)
    }
  }
  return out
}
const expectNoSpanish = () => expect(visibleStrings().map((t) => t.match(SPANISH)?.[0]).filter(Boolean)).toEqual([])

beforeEach(() => mockFetch(routes))
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  localStorage.clear()
})

describe('Fase 2: Inicio, nombres largos e inglés', () => {
  it('Inicio renderiza con marco NOC y acceso a Nueva auditoría', async () => {
    mockFetch([
      { path: '/api/audits', body: [] },
      { path: '/api/dashboard', body: { atencion: [], progreso_clientes: [] } },
    ])
    const { container } = renderAt(<HomePage />, '/')
    expect(container.querySelector('.noc-frame')).not.toBeNull()
    const link = await screen.findByRole('link', { name: 'Nueva auditoría' })
    expect(link).toHaveAttribute('href', '/audits/new')
  })

  it('nombre de auditoría de 200 caracteres: clases de truncado, title y tabla con scroll (el desborde real se mide en E2E)', async () => {
    window.innerWidth = 768
    renderAt(<AuditsPage />, '/audits')
    const cell = await screen.findByTitle(LONG)
    expect(cell).toHaveClass('truncate')
    expect(cell).toHaveClass('block')
    // La celda limita su ancho y la tabla desplaza horizontalmente en lugar de desbordar la página.
    expect(cell.closest('td')?.className).toMatch(/max-w-/)
    expect(cell.closest('table')?.parentElement).toHaveClass('overflow-x-auto')
  })

  const views: [string, () => React.ReactElement, string, string, string][] = [
    ['Summary', () => <SummaryPage />, '/audits/3/summary', '/audits/:id/summary', 'Telnet enabled'],
    ['Findings', () => <FindingsPage />, '/audits/3/findings', '/audits/:id/findings', 'Telnet enabled'],
    ['Coverage', () => <CoveragePage />, '/audits/3/coverage', '/audits/:id/coverage', 'sw-core'],
    ['Deliverables', () => <ExportPage />, '/audits/3/export', '/audits/:id/export', 'Export Excel'],
    ['Progress', () => <ComparePage />, '/compare', '/compare', 'Demo audit'],
    ['NewAudit', () => <NewAuditPage />, '/audits/new', '/audits/new', 'New Audit'],
    ['Audits', () => <AuditsPage />, '/audits', '/audits', 'Demo audit'],
  ]
  it.each(views)('vista %s en inglés sin textos en español', async (_n, make, route, path, anchor) => {
    localStorage.setItem(LANG_KEY, 'en')
    renderAt(make(), route, path)
    await waitFor(() => expect(screen.getAllByText(new RegExp(anchor)).length).toBeGreaterThan(0))
    expectNoSpanish()
  })

  it('panel de detalle del hallazgo, en inglés', async () => {
    localStorage.setItem(LANG_KEY, 'en')
    renderAt(<FindingsPage />, '/audits/3/findings?vista=lista&f=1', '/audits/:id/findings')
    const panel = await screen.findByRole('dialog')
    expect(within(panel).getByText('Recommendation')).toBeInTheDocument()
    expectNoSpanish()
  })

  it('privacidad y aviso de copiado, en inglés', async () => {
    localStorage.setItem(LANG_KEY, 'en')
    renderAt(<ExportPage />, '/audits/3/export', '/audits/:id/export')
    expect(await screen.findByRole('group', { name: 'Privacy' })).toBeInTheDocument()
    expectNoSpanish()
    cleanup()
    const user = userEvent.setup()
    renderAt(<CoveragePage />, '/audits/3/coverage', '/audits/:id/coverage')
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn().mockResolvedValue(undefined) }, configurable: true })
    await user.click((await screen.findAllByRole('button', { name: 'Copy' }))[0])
    expect(await screen.findByText('Copied')).toBeInTheDocument()
    expectNoSpanish()
  })

  it('etapas del procesamiento con un trabajo en curso, en inglés', async () => {
    localStorage.setItem(LANG_KEY, 'en')
    mockFetch([{ method: 'POST', path: '/api/audits', status: 202, body: { job_id: 'j1' } }])
    renderAt(<NewAuditPage />, '/audits/new', '/audits/new')
    const user = userEvent.setup()
    await user.type(screen.getByLabelText('Name'), 'My audit')
    await user.upload(screen.getByLabelText('ZIP file'), new File(['zip'], 'data.zip', { type: 'application/zip' }))
    await user.click(screen.getByRole('button', { name: /Start/ }))
    await waitFor(() => expect(FakeWebSocket.instances.length).toBeGreaterThan(0))
    act(() => FakeWebSocket.instances[0].emit({ job_id: 'j1', status: 'running', progress: 40, message: 'x' }))
    const list = await screen.findByRole('list', { name: /stages/i })
    expect(within(list).getAllByRole('listitem')).toHaveLength(7)
    expectNoSpanish()
  })
})
