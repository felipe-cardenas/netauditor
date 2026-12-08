import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ExportPage } from '../pages/ExportPage'
import { renderApp } from './helpers'

const FILES: Record<string, string> = {
  json: 'auditoria_consolidada_101500.json',
  xlsx: 'hallazgos_preliminares_101500.xlsx',
  md: 'resumen_auditoria_101500.md',
  zip: 'paquete_auditoria_completo.zip',
}

function mockExport(opts: { fail?: boolean; noHeader?: boolean; redact?: boolean } = {}) {
  const fn = vi.fn(async (input: RequestInfo | URL) => {
    const req = input as Request
    const url = new URL(req.url, 'http://localhost')
    if (url.pathname === '/api/config/audit-profile') {
      if (opts.redact === undefined) return new Response('nope', { status: 500 })
      return new Response(
        JSON.stringify({ analysis: { redact_sensitive: opts.redact, skip_invalid_files: true, parse_tech_support: false } }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      )
    }
    const fmt = url.pathname.split('/').pop() as string
    if (opts.fail) return new Response('boom', { status: 500 })
    const headers: Record<string, string> = { 'content-type': 'application/octet-stream' }
    if (!opts.noHeader) headers['content-disposition'] = `attachment; filename="${FILES[fmt]}"`
    return new Response('data', { status: 200, headers })
  })
  vi.stubGlobal('fetch', fn)
  return fn
}
const urlsOf = (m: ReturnType<typeof mockExport>) =>
  m.mock.calls.map((c) => new URL((c[0] as Request).url, 'http://localhost')).filter((u) => u.pathname.includes('/export/'))
const render = () => renderApp(<ExportPage />, { route: '/audits/7/export', path: '/audits/:id/export' })

describe('ExportPage', () => {
  beforeEach(() => {
    URL.createObjectURL = vi.fn(() => 'blob:x')
    URL.revokeObjectURL = vi.fn()
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('shows the title, four buttons and the checked anonymize box with the privacy panel', () => {
    mockExport()
    render()
    expect(screen.getByRole('heading', { name: 'Entregables' })).toBeInTheDocument()
    for (const n of ['Exportar JSON', 'Exportar Excel', 'Exportar Markdown para IA', 'Exportar Paquete ZIP para IA']) {
      expect(screen.getByRole('button', { name: n })).toBeInTheDocument()
    }
    const box = screen.getByLabelText('Redactar información sensible antes de exportar')
    expect(box).toBeChecked()
    expect(screen.getByText(/irreversible en la exportación/)).toBeInTheDocument()
  })

  it.each([
    ['Exportar JSON', 'json'],
    ['Exportar Excel', 'xlsx'],
    ['Exportar Markdown para IA', 'md'],
    ['Exportar Paquete ZIP para IA', 'zip'],
  ])('%s requests export/%s with anonymize=true and shows the filename', async (label, fmt) => {
    const m = mockExport()
    render()
    await userEvent.click(screen.getByRole('button', { name: label }))
    expect(await screen.findByRole('status')).toHaveTextContent(FILES[fmt])
    const u = urlsOf(m)[0]
    expect(u.pathname).toBe(`/api/audits/7/export/${fmt}`)
    expect(u.searchParams.get('anonymize')).toBe('true')
  })

  it('sends anonymize=false when the box is unchecked', async () => {
    const m = mockExport()
    render()
    await userEvent.click(screen.getByLabelText('Redactar información sensible antes de exportar'))
    await userEvent.click(screen.getByRole('button', { name: 'Exportar JSON' }))
    await screen.findByRole('status')
    expect(urlsOf(m)[0].searchParams.get('anonymize')).toBe('false')
  })

  it('initialises the anonymize box from the saved profile (redact_sensitive=false)', async () => {
    const m = mockExport({ redact: false })
    render()
    const box = screen.getByLabelText('Redactar información sensible antes de exportar')
    await waitFor(() => expect(box).not.toBeChecked())
    await userEvent.click(screen.getByRole('button', { name: 'Exportar JSON' }))
    await screen.findByRole('status')
    expect(urlsOf(m)[0].searchParams.get('anonymize')).toBe('false')
  })

  it('keeps a manual choice over the profile value', async () => {
    mockExport({ redact: false })
    render()
    const box = screen.getByLabelText('Redactar información sensible antes de exportar')
    await waitFor(() => expect(box).not.toBeChecked())
    await userEvent.click(box)
    expect(box).toBeChecked()
  })

  it('falls back to a default filename without Content-Disposition', async () => {
    mockExport({ noHeader: true })
    render()
    await userEvent.click(screen.getByRole('button', { name: 'Exportar Excel' }))
    expect(await screen.findByRole('status')).toHaveTextContent(/\.xlsx/)
  })

  it('disables the buttons while an export is in flight', async () => {
    let release: () => void = () => {}
    const gate = new Promise<void>((r) => (release = r))
    vi.stubGlobal('fetch', vi.fn(async () => {
      await gate
      return new Response('d', { status: 200, headers: { 'content-disposition': 'attachment; filename="a.json"' } })
    }))
    render()
    await userEvent.click(screen.getByRole('button', { name: 'Exportar JSON' }))
    expect(screen.getByRole('button', { name: 'Exportar Excel' })).toBeDisabled()
    release()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Exportar Excel' })).toBeEnabled())
  })

  it('shows the section 9 error message in an alert', async () => {
    mockExport({ fail: true })
    render()
    await userEvent.click(screen.getByRole('button', { name: 'Exportar Paquete ZIP para IA' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/^Error exportando paquete: /)
    expect(screen.queryByRole('status')).toBeNull()
  })
})

describe('ExportPage - vidrio', () => {
  it('los botones de formato son btn-primary/btn-secondary', async () => {
    mockExport({ redact: true })
    render()
    const zip = await screen.findByRole('button', { name: 'Exportar Paquete ZIP para IA' })
    expect(zip).toHaveClass('btn-secondary')
    expect(screen.getByRole('button', { name: 'Exportar JSON' })).toHaveClass('btn-secondary')
    expect(document.querySelectorAll('.btn-primary')).toHaveLength(1)
    expect(document.body.innerHTML).not.toMatch(/dark:|slate-|sky-/)
  })
})
