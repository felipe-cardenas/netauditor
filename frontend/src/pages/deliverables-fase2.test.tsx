import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LANG_KEY } from '../i18n/labels'
import { LanguageProvider } from '../i18n/LanguageProvider'
import { renderApp } from '../test/helpers'
import { ExportPage } from './ExportPage'

function mockExport(opts: { fail?: boolean } = {}) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL((input as Request).url, 'http://localhost')
      if (url.pathname === '/api/config/audit-profile') return new Response('nope', { status: 500 })
      if (opts.fail) return new Response('boom', { status: 500 })
      return new Response('data', { status: 200, headers: { 'content-disposition': 'attachment; filename="x.bin"' } })
    }),
  )
}
const render = () =>
  renderApp(
    <LanguageProvider>
      <ExportPage />
    </LanguageProvider>,
    { route: '/audits/7/export', path: '/audits/:id/export' },
  )
const card = (name: string | RegExp) => screen.getByRole('group', { name })

describe('Entregables', () => {
  beforeEach(() => {
    URL.createObjectURL = vi.fn(() => 'blob:x')
    URL.revokeObjectURL = vi.fn()
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    localStorage.clear()
  })

  it('tres tarjetas: Informe para el cliente (xlsx, único primario), Datos (json), Paquete para IA (md y zip)', () => {
    mockExport()
    render()
    expect(screen.getByRole('heading', { level: 2, name: 'Entregables' })).toBeInTheDocument()
    const informe = within(card('Informe para el cliente'))
    expect(informe.getByRole('button', { name: 'Exportar Excel' })).toHaveClass('btn-primary')
    expect(within(card('Datos')).getByRole('button', { name: 'Exportar JSON' })).toHaveClass('btn-secondary')
    const ia = within(card('Paquete para IA'))
    expect(ia.getByRole('button', { name: 'Exportar Markdown para IA' })).toHaveClass('btn-secondary')
    expect(ia.getByRole('button', { name: 'Exportar Paquete ZIP para IA' })).toHaveClass('btn-secondary')
    expect(document.querySelectorAll('.btn-primary')).toHaveLength(1)
    expect(document.querySelectorAll('.glass-panel').length).toBeGreaterThanOrEqual(3)
  })

  it('cada tarjeta describe su contenido', () => {
    mockExport()
    render()
    expect(within(card('Informe para el cliente')).getByText(/hallazgos priorizados/i)).toBeInTheDocument()
    expect(within(card('Datos')).getByText(/formato estructurado/i)).toBeInTheDocument()
    expect(within(card('Paquete para IA')).getByText(/analista externo o una IA/i)).toBeInTheDocument()
  })

  it('panel de privacidad lista lo que se anonimiza y contiene el interruptor', () => {
    mockExport()
    render()
    const panel = within(screen.getByRole('group', { name: 'Privacidad' }))
    for (const re of [/comunidades SNMP/i, /contraseñas/i, /enable secret/i, /TACACS/i, /RADIUS/i, /claves precompartidas/i]) {
      expect(panel.getByText(re)).toBeInTheDocument()
    }
    expect(panel.getByText(/palabras «password», «community», «psk»/)).toBeInTheDocument()
    expect(panel.getByText('No se enmascaran las direcciones IP ni los nombres de equipo.')).toBeInTheDocument()
    expect(
      panel.getByText(
        'La redacción se aplica a la evidencia de los hallazgos, a la evidencia de detección del hostname, a las limitaciones y a las notas de archivos descartados. El texto de las reglas (descripción, impacto, recomendación) no se modifica.',
      ),
    ).toBeInTheDocument()
    expect(panel.getByLabelText('Redactar información sensible antes de exportar')).toBeChecked()
  })

  it('éxito con role=status y error con role=alert', async () => {
    mockExport()
    render()
    await userEvent.click(screen.getByRole('button', { name: 'Exportar JSON' }))
    expect(await screen.findByRole('status')).toHaveTextContent('x.bin')
    vi.unstubAllGlobals()
    mockExport({ fail: true })
    await userEvent.click(screen.getByRole('button', { name: 'Exportar JSON' }))
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/^Error exportando JSON: /))
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('rótulos en inglés', () => {
    localStorage.setItem(LANG_KEY, 'en')
    mockExport()
    render()
    expect(screen.getByRole('heading', { level: 2, name: 'Deliverables' })).toBeInTheDocument()
    expect(within(card('Client report')).getByRole('button', { name: 'Export Excel' })).toHaveClass('btn-primary')
    expect(card('Data')).toBeInTheDocument()
    expect(card('AI package')).toBeInTheDocument()
    expect(within(card('Privacy')).getByText(/SNMP communities/i)).toBeInTheDocument()
  })
})
