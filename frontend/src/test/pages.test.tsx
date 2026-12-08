import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import App from '../App'
import { es } from '../i18n/es'
import { AuditsPage } from '../pages/AuditsPage'
import { NewAuditPage } from '../pages/NewAuditPage'
import { FakeWebSocket } from './FakeWebSocket'
import { mockFetch, renderApp } from './helpers'

const audit = {
  id: 3,
  nombre: 'Auditoría Sede Central',
  cliente: 'Cliente Demo',
  fecha: '2026-12-01T10:00:00',
  descripcion: '',
  estado: 'completada',
  device_count: 12,
  finding_count: 5,
}

async function submitValidForm() {
  const user = userEvent.setup()
  await user.type(screen.getByLabelText(es.newAudit.nombre), 'Mi auditoría')
  await user.upload(
    screen.getByLabelText(es.newAudit.zip),
    new File(['zip'], 'datos.zip', { type: 'application/zip' }),
  )
  await user.click(screen.getByRole('button', { name: es.newAudit.submit }))
}

describe('AuditsPage', () => {
  it('AuditsPage renders audits from API', async () => {
    mockFetch([{ path: '/api/audits', body: [audit] }])
    renderApp(<AuditsPage />)
    expect(await screen.findByText('Auditoría Sede Central')).toBeInTheDocument()
    expect(screen.getByText('Cliente Demo')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: es.audits.newAudit })).toHaveAttribute('href', '/audits/new')
    expect(screen.getByRole('link', { name: es.audits.open })).toHaveAttribute('href', '/audits/3/summary')
  })
})

describe('NewAuditPage', () => {
  it('NewAuditPage shows progress and navigates on done', async () => {
    const fetchMock = mockFetch([{ method: 'POST', path: '/api/audits', status: 202, body: { job_id: 'j1' } }])
    renderApp(<NewAuditPage />)
    await submitValidForm()

    await waitFor(() => expect(FakeWebSocket.instances).toHaveLength(1))
    const ws = FakeWebSocket.instances[0]
    expect(ws.url).toMatch(/^ws:\/\/[^/]+\/api\/jobs\/j1\/ws$/)
    expect(fetchMock).toHaveBeenCalled()

    act(() => ws.emit({ job_id: 'j1', status: 'running', progress: 40, message: 'Parseando', log: ['linea uno'] }))
    expect(await screen.findByRole('progressbar')).toHaveAttribute('aria-valuenow', '40')
    expect(screen.getByText('linea uno')).toBeInTheDocument()

    act(() => ws.emit({ job_id: 'j1', status: 'done', progress: 100, message: 'ok', audit_id: 7 }))
    expect(await screen.findByTestId('summary-page')).toBeInTheDocument()
  })

  it('NewAuditPage shows error message on error state', async () => {
    mockFetch([{ method: 'POST', path: '/api/audits', status: 202, body: { job_id: 'j2' } }])
    renderApp(<NewAuditPage />)
    await submitValidForm()
    await waitFor(() => expect(FakeWebSocket.instances).toHaveLength(1))
    act(() =>
      FakeWebSocket.instances[0].emit({
        job_id: 'j2',
        status: 'error',
        progress: 30,
        message: 'fallo',
        error: 'Archivo corrupto',
      }),
    )
    expect(await screen.findByRole('alert')).toHaveTextContent('Archivo corrupto')
    expect(screen.queryByTestId('summary-page')).not.toBeInTheDocument()
  })

  it('validates nombre and zip on the client without calling the API', async () => {
    const fetchMock = mockFetch([])
    renderApp(<NewAuditPage />)
    await userEvent.setup().click(screen.getByRole('button', { name: es.newAudit.submit }))
    expect(await screen.findByText(es.newAudit.errors.nombreRequired)).toBeInTheDocument()
    expect(screen.getByText(es.newAudit.errors.zipRequired)).toBeInTheDocument()
    // Solo se consulta la lista de clientes (GET); no se envía ninguna auditoría.
    expect(fetchMock.mock.calls.filter(([i]) => i instanceof Request && i.method !== 'GET')).toHaveLength(0)
  })

  it('shows Spanish messages for 413 and 422', async () => {
    mockFetch([{ method: 'POST', path: '/api/audits', status: 413, body: { detail: 'too big' } }])
    renderApp(<NewAuditPage />)
    await submitValidForm()
    expect(await screen.findByRole('alert')).toHaveTextContent(es.newAudit.errors.tooLarge)
  })

  it('shows Spanish message for 422', async () => {
    mockFetch([{ method: 'POST', path: '/api/audits', status: 422, body: { detail: 'bad zip' } }])
    renderApp(<NewAuditPage />)
    await submitValidForm()
    expect(await screen.findByRole('alert')).toHaveTextContent(es.newAudit.errors.invalid)
  })

  it('falls back to polling when the WebSocket errors', async () => {
    const fetchMock = mockFetch([
      { method: 'POST', path: '/api/audits', status: 202, body: { job_id: 'j3' } },
      { path: '/api/jobs/j3', body: { job_id: 'j3', status: 'done', progress: 100, message: '', audit_id: 9 } },
    ])
    renderApp(<NewAuditPage />)
    await submitValidForm()
    await waitFor(() => expect(FakeWebSocket.instances).toHaveLength(1))
    act(() => FakeWebSocket.instances[0].fail())
    await waitFor(() => expect(screen.getByTestId('summary-page')).toBeInTheDocument(), { timeout: 3000 })
    expect(fetchMock.mock.calls.length).toBeGreaterThan(1)
  })
})

describe('NewAuditPage job lifecycle', () => {
  it('resubmit after error shows no stale error and stays disabled until terminal', async () => {
    let n = 0
    mockFetch([{ method: 'POST', path: '/api/audits', status: 202, body: () => ({ job_id: `j${++n}` }) }])
    renderApp(<NewAuditPage />)
    await submitValidForm()
    await waitFor(() => expect(FakeWebSocket.instances).toHaveLength(1))
    act(() => FakeWebSocket.instances[0].emit({ job_id: 'j1', status: 'error', progress: 5, message: '', error: 'Primer fallo' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Primer fallo')

    await userEvent.setup().click(screen.getByRole('button', { name: es.newAudit.submit }))
    await waitFor(() => expect(FakeWebSocket.instances).toHaveLength(2))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: es.newAudit.submit })).toBeDisabled()

    act(() => FakeWebSocket.instances[1].emit({ job_id: 'j2', status: 'error', progress: 5, message: '', error: 'Segundo fallo' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Segundo fallo')
    expect(screen.getByRole('button', { name: es.newAudit.submit })).toBeEnabled()
  })

  it('done without audit_id shows an alert and does not navigate', async () => {
    mockFetch([{ method: 'POST', path: '/api/audits', status: 202, body: { job_id: 'j4' } }])
    renderApp(<NewAuditPage />)
    await submitValidForm()
    await waitFor(() => expect(FakeWebSocket.instances).toHaveLength(1))
    act(() => FakeWebSocket.instances[0].emit({ job_id: 'j4', status: 'done', progress: 100, message: '', audit_id: null }))
    expect(await screen.findByRole('alert')).toHaveTextContent(es.newAudit.doneNoAudit)
    expect(screen.queryByTestId('summary-page')).not.toBeInTheDocument()
  })
})

describe('sin modo claro', () => {
  it('la pantalla de inicio no ofrece un botón de modo claro/oscuro', () => {
    mockFetch([])
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter initialEntries={['/']}>
          <App />
        </MemoryRouter>
      </QueryClientProvider>,
    )
    expect(screen.queryByRole('button', { name: /modo (claro|oscuro)/i })).not.toBeInTheDocument()
  })
})
