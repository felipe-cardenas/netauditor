import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { describe, expect, it } from 'vitest'
import App from '../App'
import { AuditLayout } from '../components/layout/AuditLayout'
import { LanguageProvider } from '../i18n/LanguageProvider'
import { LANG_KEY } from '../i18n/labels'
import { es } from '../i18n/es'
import { mockFetch } from './helpers'

const audit = {
  id: 3,
  nombre: 'Auditoría Sede Central',
  cliente: 'Cliente Demo',
  fecha: '2026-12-01T10:00:00',
  descripcion: '',
  estado: 'completado',
  device_count: 8,
  finding_count: 5,
}

function renderLayout(body: object) {
  mockFetch([{ path: '/api/audits/3', body }])
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <LanguageProvider>
        <MemoryRouter initialEntries={['/audits/3/stub']}>
          <Routes>
            <Route path="/audits/:id" element={<AuditLayout />}>
              <Route path="stub" element={<p>stub</p>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </LanguageProvider>
    </QueryClientProvider>,
  )
}

function renderApp(route: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <LanguageProvider>
        <MemoryRouter initialEntries={[route]}>
          <App />
        </MemoryRouter>
      </LanguageProvider>
    </QueryClientProvider>,
  )
}

describe('marco: encabezado de auditoría', () => {
  it('no muestra cliente vacío ni paréntesis', async () => {
    const { container } = renderLayout({ ...audit, cliente: '' })
    const crumbs = await screen.findByRole('navigation', { name: es.layout.breadcrumb })
    // Sin cliente: solo la raíz y la auditoría actual (última miga).
    expect(crumbs).toHaveTextContent(`Auditorías/${audit.nombre}`)
    expect(container.textContent).not.toContain('Cliente:')
    expect(container.textContent).not.toContain('()')
  })

  it('muestra nombre como h1, estado y nº de equipos', async () => {
    renderLayout({ ...audit, client_id: 1, previous_audit_id: 2 })
    expect(await screen.findByRole('heading', { level: 1, name: audit.nombre })).toHaveAttribute('title', audit.nombre)
    expect(screen.getByText('Completada')).toBeInTheDocument()
    expect(screen.getByText('8 equipos')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: es.layout.compareWithPrevious })).toHaveAttribute('href', '/progress?a=2&b=3')
    expect(screen.getByRole('link', { name: es.layout.exportReport })).toHaveAttribute('href', '/audits/3/export')
  })

  it('muestra "8 devices" en inglés', async () => {
    localStorage.setItem(LANG_KEY, 'en')
    try {
      renderLayout(audit)
      expect(await screen.findByText('8 devices')).toBeInTheDocument()
    } finally {
      localStorage.removeItem(LANG_KEY)
    }
  })

  it('hay un único botón/enlace primario en la vista de auditoría', async () => {
    const { container } = renderLayout(audit)
    await screen.findByRole('heading', { level: 1 })
    expect(container.querySelectorAll('.btn-primary')).toHaveLength(1)
  })
})

describe('marco: acción de exportar', () => {
  it('en /export solo hay un primario dentro de main (la página lo posee)', async () => {
    mockFetch([{ path: '/api/audits/3', body: audit }])
    renderApp('/audits/3/export')
    await screen.findByRole('heading', { level: 1, name: audit.nombre })
    const main = screen.getByRole('main')
    expect(within(main).queryByRole('link', { name: es.layout.exportReport })).not.toBeInTheDocument()
    expect(main.querySelectorAll('.btn-primary')).toHaveLength(1)
  })

  it('en /summary el encabezado ofrece Exportar informe', async () => {
    mockFetch([{ path: '/api/audits/3', body: audit }])
    renderApp('/audits/3/summary')
    const main = screen.getByRole('main')
    expect(await within(main).findByRole('link', { name: es.layout.exportReport })).toHaveAttribute('href', '/audits/3/export')
  })
})

describe('marco: barra lateral y salto', () => {
  it('la barra lateral tiene noc-frame y el acceso Nueva auditoría', () => {
    mockFetch([])
    renderApp('/')
    const nav = screen.getByRole('navigation', { name: es.nav.label })
    expect(nav).toHaveClass('noc-frame')
    expect(within(nav).getByRole('link', { name: 'Nueva auditoría' })).toHaveAttribute('href', '/audits/new')
  })

  it('el enlace Saltar al contenido es el primero y enfoca main', async () => {
    mockFetch([])
    const { container } = renderApp('/')
    const skip = screen.getByRole('link', { name: es.app.skipToContent })
    expect(skip).toHaveAttribute('href', '#main')
    expect(container.querySelector('a, button, input, [tabindex="0"]')).toBe(skip)
    await userEvent.setup().click(skip)
    expect(screen.getByRole('main')).toHaveFocus()
  })
})
