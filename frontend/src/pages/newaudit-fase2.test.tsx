import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it } from 'vitest'
import { en } from '../i18n/en'
import { LanguageProvider } from '../i18n/LanguageProvider'
import { FakeWebSocket } from '../test/FakeWebSocket'
import { mockFetch, renderApp } from '../test/helpers'
import { NewAuditPage, STAGE_THRESHOLDS, stageIndex } from './NewAuditPage'

// Literales en español (la guardia de i18n impide importar el diccionario es fuera de i18n/ y test/)
const es = {
  newAudit: {
    nombre: 'Nombre',
    zip: 'Archivo ZIP',
    submit: 'Iniciar Procesamiento',
    stagesLabel: 'Etapas del procesamiento',
    stages: ['Extraer archivos', 'Clasificar archivos', 'Separar comandos', 'Analizar salidas', 'Evaluar reglas', 'Calcular cobertura', 'Completado'],
    stageState: { done: 'Hecho', current: 'En curso', pending: 'Pendiente', stopped: 'Detenido' },
    errors: { cancelled: 'La auditoría fue cancelada.' },
  },
}

async function startJob(jobId = 'j1') {
  mockFetch([{ method: 'POST', path: '/api/audits', status: 202, body: { job_id: jobId } }])
  return jobId
}

async function submitValidForm(label: { nombre: string; zip: string; submit: string }) {
  const user = userEvent.setup()
  await user.type(screen.getByLabelText(label.nombre), 'Mi auditoría')
  await user.upload(screen.getByLabelText(label.zip), new File(['zip'], 'datos.zip', { type: 'application/zip' }))
  await user.click(screen.getByRole('button', { name: label.submit }))
  await waitFor(() => expect(FakeWebSocket.instances.length).toBeGreaterThan(0))
}

const stagesOf = () => within(screen.getByRole('list', { name: es.newAudit.stagesLabel })).getAllByRole('listitem')

afterEach(() => localStorage.clear())

describe('stageIndex', () => {
  it('stageIndex: 0→-1, 5→0, 54→2, 55→3, 100→6', () => {
    expect(STAGE_THRESHOLDS).toEqual([5, 15, 40, 55, 70, 85, 100])
    expect(stageIndex(0)).toBe(-1)
    expect(stageIndex(4)).toBe(-1)
    expect(stageIndex(5)).toBe(0)
    expect(stageIndex(54)).toBe(2)
    expect(stageIndex(55)).toBe(3)
    expect(stageIndex(100)).toBe(6)
  })
})

describe('NewAuditPage etapas', () => {
  it('no se renderiza el bloque estático de flujo', () => {
    mockFetch([])
    renderApp(<NewAuditPage />)
    expect(screen.queryByText('Flujo de la Aplicación')).not.toBeInTheDocument()
    expect(screen.queryByText('Resultados')).not.toBeInTheDocument()
    expect(screen.queryByRole('list', { name: es.newAudit.stagesLabel })).not.toBeInTheDocument()
  })

  it('etapas con estado hecho/en curso/pendiente por ícono y texto', async () => {
    await startJob()
    renderApp(<NewAuditPage />)
    await submitValidForm(es.newAudit)
    act(() => FakeWebSocket.instances[0].emit({ job_id: 'j1', status: 'running', progress: 40, message: 'x' }))
    const items = await waitFor(() => {
      const l = stagesOf()
      expect(l).toHaveLength(7)
      return l
    })
    expect(items[0]).toHaveTextContent(es.newAudit.stages[0])
    expect(items[0]).toHaveTextContent(es.newAudit.stageState.done)
    expect(items[0]).toHaveTextContent('✓')
    expect(items[2]).toHaveTextContent(es.newAudit.stageState.done)
    expect(items[3]).toHaveTextContent(es.newAudit.stages[3])
    expect(items[3]).toHaveTextContent(es.newAudit.stageState.current)
    expect(items[3]).toHaveTextContent('●')
    expect(items[3]).toHaveAttribute('aria-current', 'step')
    expect(items[4]).toHaveTextContent(es.newAudit.stageState.pending)
    expect(items[4]).toHaveTextContent('○')
  })

  it('región aria-live anuncia la etapa en curso', async () => {
    await startJob()
    renderApp(<NewAuditPage />)
    await submitValidForm(es.newAudit)
    act(() => FakeWebSocket.instances[0].emit({ job_id: 'j1', status: 'running', progress: 55, message: 'x' }))
    const live = await screen.findByTestId('stage-live')
    expect(live).toHaveAttribute('aria-live', 'polite')
    await waitFor(() => expect(live).toHaveTextContent(es.newAudit.stages[4]))
    expect(live).not.toHaveTextContent('%')
  })

  it('etapas en inglés', async () => {
    localStorage.setItem('netauditor.lang', 'en')
    mockFetch([{ method: 'POST', path: '/api/audits', status: 202, body: { job_id: 'j1' } }])
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <LanguageProvider>
          <MemoryRouter>
            <NewAuditPage />
          </MemoryRouter>
        </LanguageProvider>
      </QueryClientProvider>,
    )
    await submitValidForm(en.newAudit)
    act(() => FakeWebSocket.instances[0].emit({ job_id: 'j1', status: 'running', progress: 15, message: 'x' }))
    const list = await screen.findByRole('list', { name: en.newAudit.stagesLabel })
    const items = within(list).getAllByRole('listitem')
    expect(items[0]).toHaveTextContent('Extract files')
    expect(items[0]).toHaveTextContent('Done')
    expect(items[1]).toHaveTextContent('Classify files')
    expect(items[2]).toHaveTextContent('Split commands')
    expect(items[2]).toHaveTextContent('In progress')
    expect(items[6]).toHaveTextContent('Completed')
    expect(items[6]).toHaveTextContent('Pending')
  })

  it.each([
    ['error', { error: 'Archivo corrupto' }, 'Archivo corrupto'],
    ['cancelled', {}, es.newAudit.errors.cancelled],
  ])('%s: mensaje con role=alert y la etapa en que se detuvo', async (status, extra, text) => {
    await startJob()
    renderApp(<NewAuditPage />)
    await submitValidForm(es.newAudit)
    act(() => FakeWebSocket.instances[0].emit({ job_id: 'j1', status, progress: 55, message: '', ...extra }))
    expect(await screen.findByRole('alert')).toHaveTextContent(text)
    const items = stagesOf()
    expect(items[4]).toHaveTextContent('✗')
    expect(items[4]).toHaveTextContent(es.newAudit.stageState.stopped)
    expect(items[3]).toHaveTextContent(es.newAudit.stageState.done)
    expect(items[5]).toHaveTextContent(es.newAudit.stageState.pending)
  })

  it('región aria-live siempre montada y resumen del log con objetivo >= 24 px', async () => {
    await startJob()
    renderApp(<NewAuditPage />)
    expect(screen.getByTestId('stage-live')).toHaveTextContent('')
    await submitValidForm(es.newAudit)
    act(() => FakeWebSocket.instances[0].emit({ job_id: 'j1', status: 'running', progress: 5, message: 'x', log: ['l1'] }))
    const summary = await screen.findByText('Registro detallado')
    expect(summary.tagName).toBe('SUMMARY')
    expect(summary).toHaveClass('min-h-6')
  })
})
