import { screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { en } from '../i18n/en'
import { LANG_KEY } from '../i18n/labels'
import { LanguageProvider } from '../i18n/LanguageProvider'
import { mockFetch, renderApp } from '../test/helpers'
import { HomePage } from './HomePage'

// Literales en español (la guardia de i18n impide importar el diccionario es fuera de i18n/ y test/).
const es = {
  welcome: 'Aún no hay auditorías',
  cta: 'Nueva auditoría',
  recent: 'Auditorías recientes',
  attention: 'Requieren atención',
  nothingUrgent: 'Nada urgente',
  progress: 'Progreso por cliente',
  first: 'Primera auditoría',
}

const au = (id: number, nombre: string, cliente: string, extra: object = {}) => ({
  id, nombre, cliente, client_id: 1, previous_audit_id: null, fecha: `2026-12-0${id}T10:00:00`, descripcion: '',
  estado: 'completado', device_count: 2, finding_count: 3, descartados: 0, heredados: 0, ...extra,
})
const AUDITS = [1, 2, 3, 4, 5, 6].map((i) => au(i, `Sede ${i}`, 'ACME Corp'))
const DASH = {
  atencion: [{ audit: AUDITS[1], altas: 2 }],
  progreso_clientes: [
    { client_id: 1, nombre: 'ACME Corp', actual: AUDITS[1], anterior: AUDITS[0], abiertos_actual: 2, abiertos_anterior: 5 },
    { client_id: 2, nombre: 'Beta SA', actual: AUDITS[2], anterior: AUDITS[3], abiertos_actual: 7, abiertos_anterior: 4 },
    { client_id: 3, nombre: 'Gamma', actual: AUDITS[4], anterior: AUDITS[5], abiertos_actual: 4, abiertos_anterior: 4 },
    { client_id: 4, nombre: 'Delta', actual: AUDITS[5], anterior: null, abiertos_actual: 1, abiertos_anterior: null },
  ],
}

function wrap(audits: unknown[], dash: unknown) {
  mockFetch([
    { path: '/api/audits', body: audits },
    { path: '/api/dashboard', body: dash },
  ])
  return renderApp(
    <LanguageProvider>
      <HomePage />
    </LanguageProvider>,
  )
}

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
})

describe('Inicio como tablero', () => {
  it('empty db shows welcome only', async () => {
    const { container } = wrap([], { atencion: [], progreso_clientes: [] })
    expect(await screen.findByText(es.welcome)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: es.cta })).toHaveAttribute('href', '/audits/new')
    for (const n of [es.recent, es.attention, es.progress]) expect(screen.queryByText(n)).not.toBeInTheDocument()
    expect(container.querySelectorAll('.btn-primary')).toHaveLength(1)
  })

  it('shows the 5 most recent audits', async () => {
    wrap(AUDITS, DASH)
    const sec = (await screen.findByRole('region', { name: es.recent }))
    expect(within(sec).getAllByRole('link')).toHaveLength(5)
  })

  it('attention rows link to filtered findings', async () => {
    wrap(AUDITS, DASH)
    const sec = await screen.findByRole('region', { name: es.attention })
    const link = within(sec).getByRole('link')
    // pendientes = abierto + corregido: la lista tiene el mismo número que `altas` (spec §10.5)
    expect(link).toHaveAttribute('href', '/audits/2/findings?criticidad=Alta&estado=pendientes')
    expect(link).toHaveTextContent(/2\s*●?Alta/)
  })

  it('shows Nada urgente without attention rows', async () => {
    wrap(AUDITS, { ...DASH, atencion: [] })
    expect(await screen.findByText(es.nothingUrgent)).toBeInTheDocument()
  })

  it('client progress arrows have text', async () => {
    wrap(AUDITS, DASH)
    const sec = await screen.findByRole('region', { name: es.progress })
    const rows = within(sec).getAllByRole('link')
    expect(rows[0]).toHaveAttribute('href', '/progress?a=1&b=2')
    expect(rows[0]).toHaveTextContent('5 → 2')
    expect(rows[0]).toHaveTextContent('▼')
    expect(rows[0]).toHaveTextContent('baja')
    expect(rows[1]).toHaveTextContent('▲')
    expect(rows[1]).toHaveTextContent('sube')
    expect(rows[2]).toHaveTextContent('=')
    expect(rows[2]).toHaveTextContent('igual')
    expect(rows[3]).toHaveTextContent(es.first)
  })

  it('single primary button', async () => {
    const { container } = wrap(AUDITS, DASH)
    await screen.findByRole('region', { name: es.progress })
    expect(container.querySelectorAll('.btn-primary')).toHaveLength(1)
    expect(screen.getByRole('link', { name: es.cta })).toHaveAttribute('href', '/audits/new')
  })

  it('renders EN texts', async () => {
    localStorage.setItem(LANG_KEY, 'en')
    wrap(AUDITS, DASH)
    const sec = await screen.findByRole('region', { name: en.home.progress })
    expect(within(sec).getAllByRole('link')[0]).toHaveTextContent('down')
    expect(screen.getByRole('region', { name: en.home.attention })).toBeInTheDocument()
    expect(screen.getByText(en.home.firstAudit)).toBeInTheDocument()
  })

  it('trunca nombres largos sin espacios y conserva el título completo', async () => {
    const largo = 'Sede' + 'x'.repeat(116)
    wrap([au(1, largo, 'ACME Corp')], { atencion: [], progreso_clientes: [] })
    const el = (await screen.findAllByText(largo))[0]
    expect(el).toHaveClass('truncate', 'min-w-0')
    expect(el).toHaveAttribute('title', largo)
  })
})
