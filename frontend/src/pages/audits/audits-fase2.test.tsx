import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../../App'
import { en } from '../../i18n/en'
import { LANG_KEY } from '../../i18n/labels'
import { LanguageProvider } from '../../i18n/LanguageProvider'
import { mockFetch, renderApp } from '../../test/helpers'
import { ToastProvider } from '../../ui/Toast'
import { AuditsPage } from '../AuditsPage'
import { cancel, flushAll, installPageHideFlush, isPending, schedule, subscribe } from './pendingDeletes'

const t = en.audits
const cancelLabel = en.ui.cancel
const mk = (id: number, nombre: string, cliente: string, fecha: string, finding_count: number) => ({
  id, nombre, cliente, fecha, descripcion: '', estado: 'completado', device_count: 2, finding_count,
})
const AUDITS = [
  mk(1, 'Beta Sede', 'Acme', '2026-10-01T10:00:00', 9),
  mk(2, 'Alfa Core', 'Zeta Corp', '2026-12-01T10:00:00', 3),
  mk(3, 'Gamma Edge', 'Acme', '2026-11-01T10:00:00', 5),
]

function setup(extra: { method?: string; path: string; status?: number; body?: unknown }[] = []) {
  const fetchMock = mockFetch([{ path: '/api/audits', body: AUDITS }, ...extra])
  const user = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) })
  renderApp(
    <LanguageProvider>
      <ToastProvider>
        <AuditsPage />
      </ToastProvider>
    </LanguageProvider>,
  )
  return { fetchMock, user }
}

// Las filas de encabezado de grupo (fase 3) no tienen celdas: se omiten junto con la cabecera de la tabla.
const names = () =>
  screen
    .getAllByRole('row')
    .filter((r) => within(r).queryAllByRole('cell').length > 0)
    .map((r) => within(r).getAllByRole('cell')[0].textContent)
const deleteCalls = (fm: ReturnType<typeof mockFetch>) =>
  fm.mock.calls.filter(([i, init]) => ((i instanceof Request ? i.method : init?.method) ?? 'GET') === 'DELETE')

async function deleteVia(user: ReturnType<typeof userEvent.setup>, nombre: string) {
  await user.click(await screen.findByRole('button', { name: t.menuLabel(nombre) }))
  await user.click(screen.getByRole('menuitem', { name: t.delete }))
  await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: t.delete }))
}

// Se prueba en inglés: la guardia de i18n impide importar el diccionario es fuera de i18n/ y test/.
beforeEach(() => {
  localStorage.setItem(LANG_KEY, 'en')
  vi.useFakeTimers({ shouldAdvanceTime: true })
})
afterEach(() => {
  flushAll()
  vi.useRealTimers()
  localStorage.clear()
})

describe('lista de auditorías (fase 2)', () => {
  it('búsqueda filtra por nombre y cliente', async () => {
    const { user } = setup()
    await screen.findByText('Beta Sede')
    const box = screen.getByRole('searchbox', { name: t.searchLabel })
    await user.type(box, '  alfa ')
    expect(names()).toEqual(['Alfa Core'])
    await user.clear(box)
    await user.type(box, 'ACME')
    expect(names()).toHaveLength(2)
    await user.clear(box)
    await user.type(box, 'nada-que-coincida')
    expect(screen.getByText(t.noResults)).toBeInTheDocument()
  })

  it('orden por fecha (desc por defecto), nombre y hallazgos; aria-sort en el encabezado', async () => {
    const { user } = setup()
    await screen.findByText('Beta Sede')
    expect(names()).toEqual(['Alfa Core', 'Gamma Edge', 'Beta Sede'])
    const th = (n: string) => screen.getByRole('columnheader', { name: n })
    expect(th(t.columns.fecha)).toHaveAttribute('aria-sort', 'descending')
    await user.click(screen.getByRole('button', { name: t.columns.fecha }))
    expect(names()).toEqual(['Beta Sede', 'Gamma Edge', 'Alfa Core'])
    expect(th(t.columns.fecha)).toHaveAttribute('aria-sort', 'ascending')
    await user.click(screen.getByRole('button', { name: t.columns.nombre }))
    expect(names()).toEqual(['Alfa Core', 'Beta Sede', 'Gamma Edge'])
    expect(th(t.columns.nombre)).toHaveAttribute('aria-sort', 'ascending')
    expect(th(t.columns.fecha)).not.toHaveAttribute('aria-sort')
    await user.click(screen.getByRole('button', { name: t.columns.hallazgos }))
    expect(names()).toEqual(['Beta Sede', 'Gamma Edge', 'Alfa Core'])
    expect(th(t.columns.hallazgos)).toHaveAttribute('aria-sort', 'descending')
  })

  it('menú ⋯ con Abrir, Comparar con…, Editar, Eliminar; flechas y Esc', async () => {
    const { user } = setup()
    const trigger = await screen.findByRole('button', { name: t.menuLabel('Alfa Core') })
    expect(trigger).toHaveAttribute('aria-haspopup', 'menu')
    await user.click(trigger)
    const menu = screen.getByRole('menu')
    const items = within(menu).getAllByRole('menuitem')
    expect(items.map((i) => i.textContent)).toEqual([t.open, t.compareWith, t.edit, t.delete])
    expect(items[0]).toHaveAttribute('href', '/audits/2/summary')
    expect(items[1]).toHaveAttribute('href', '/progress?b=2')
    expect(items[0]).toHaveFocus()
    await user.keyboard('{ArrowDown}')
    expect(items[1]).toHaveFocus()
    await user.keyboard('{ArrowUp}{ArrowUp}')
    expect(items[3]).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).toBeNull()
    expect(trigger).toHaveFocus()
    await user.click(trigger)
    await user.click(document.body)
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('Eliminar pide ConfirmDialog; al confirmar la fila desaparece y el toast ofrece Deshacer', async () => {
    const { user, fetchMock } = setup()
    await user.click(await screen.findByRole('button', { name: t.menuLabel('Alfa Core') }))
    await user.click(screen.getByRole('menuitem', { name: t.delete }))
    expect(screen.getByRole('alertdialog')).toBeInTheDocument()
    expect(names()).toContain('Alfa Core')
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: t.delete }))
    expect(names()).not.toContain('Alfa Core')
    expect(screen.getByRole('button', { name: t.undo })).toBeInTheDocument()
    expect(deleteCalls(fetchMock)).toHaveLength(0)
  })

  it('foco: cancelar vuelve al ⋯ de la fila; confirmar no deja el foco en body', async () => {
    const { user } = setup()
    const trigger = await screen.findByRole('button', { name: t.menuLabel('Alfa Core') })
    await user.click(trigger)
    await user.click(screen.getByRole('menuitem', { name: t.delete }))
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: cancelLabel }))
    expect(trigger).toHaveFocus()
    await user.click(trigger)
    await user.click(screen.getByRole('menuitem', { name: t.delete }))
    await user.keyboard('{Escape}')
    expect(trigger).toHaveFocus()
    await deleteVia(user, 'Alfa Core')
    expect(document.body).not.toHaveFocus()
    expect(screen.getByRole('searchbox', { name: t.searchLabel })).toHaveFocus()
  })

  it('Deshacer restaura la fila y no llama a la API', async () => {
    const { user, fetchMock } = setup()
    await deleteVia(user, 'Alfa Core')
    await user.click(screen.getByRole('button', { name: t.undo }))
    expect(names()).toContain('Alfa Core')
    await act(async () => {
      await vi.advanceTimersByTimeAsync(6000)
    })
    expect(deleteCalls(fetchMock)).toHaveLength(0)
  })

  it('a los 5 s llama a DELETE una vez', async () => {
    const { user, fetchMock } = setup([{ method: 'DELETE', path: '/api/audits/2', status: 204 }])
    await deleteVia(user, 'Alfa Core')
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4900)
    })
    expect(deleteCalls(fetchMock)).toHaveLength(0)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200)
    })
    await waitFor(() => expect(deleteCalls(fetchMock)).toHaveLength(1))
    await act(async () => {
      await vi.advanceTimersByTimeAsync(6000)
    })
    expect(deleteCalls(fetchMock)).toHaveLength(1)
  })

  it('dos borrados: deshacer el segundo no afecta al primero', async () => {
    const { user, fetchMock } = setup([{ method: 'DELETE', path: '/api/audits/2', status: 204 }])
    await deleteVia(user, 'Alfa Core')
    await deleteVia(user, 'Beta Sede')
    expect(names()).toEqual(['Gamma Edge'])
    const undos = screen.getAllByRole('button', { name: t.undo })
    await user.click(undos[1])
    expect(names()).toEqual(['Gamma Edge', 'Beta Sede'])
    await act(async () => {
      await vi.advanceTimersByTimeAsync(6000)
    })
    const urls = deleteCalls(fetchMock).map(([i]) => (i instanceof Request ? new URL(i.url).pathname : String(i)))
    expect(urls).toEqual(['/api/audits/2'])
  })

  it('cambiar de ruta ejecuta los pendientes al instante', async () => {
    const fetchMock = mockFetch([
      { path: '/api/audits', body: AUDITS },
      { method: 'DELETE', path: '/api/audits/2', status: 204 },
    ])
    const user = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) })
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter initialEntries={['/audits']}>
          <LanguageProvider>
            <ToastProvider>
              <App />
            </ToastProvider>
          </LanguageProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    )
    await deleteVia(user, 'Alfa Core')
    expect(deleteCalls(fetchMock)).toHaveLength(0)
    await user.click(screen.getByRole('link', { name: en.nav.settings.label }))
    await waitFor(() => expect(deleteCalls(fetchMock)).toHaveLength(1))
    // El DELETE ya corrió: el aviso no puede seguir ofreciendo Deshacer.
    expect(screen.queryByRole('button', { name: en.audits.undo })).toBeNull()
  })

  it('con el puntero sobre el aviso, al ejecutarse el DELETE se cierra y no ofrece Deshacer', async () => {
    const { user, fetchMock } = setup([{ method: 'DELETE', path: '/api/audits/2', status: 204 }])
    await deleteVia(user, 'Alfa Core')
    await user.hover(screen.getByRole('button', { name: t.undo }))
    await act(async () => {
      await vi.advanceTimersByTimeAsync(6000)
    })
    expect(deleteCalls(fetchMock)).toHaveLength(1)
    expect(screen.queryByRole('button', { name: t.undo })).toBeNull()
  })
})

describe('pendingDeletes', () => {
  it('schedule/cancel/isPending/subscribe', () => {
    const run = vi.fn()
    const fn = vi.fn()
    const off = subscribe(fn)
    schedule(7, run)
    expect(isPending(7)).toBe(true)
    expect(fn).toHaveBeenCalled()
    expect(cancel(7)).toBe(true)
    expect(cancel(7)).toBe(false)
    vi.advanceTimersByTime(6000)
    expect(run).not.toHaveBeenCalled()
    off()
  })

  it('flushAll ejecuta ya todos los pendientes', () => {
    const a = vi.fn()
    const b = vi.fn()
    schedule(1, a)
    schedule(2, b)
    flushAll()
    expect(a).toHaveBeenCalledTimes(1)
    expect(b).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(6000)
    expect(a).toHaveBeenCalledTimes(1)
  })

  it('pagehide envía DELETE con keepalive', () => {
    const fm = mockFetch([])
    const run = vi.fn()
    const off = installPageHideFlush('http://x')
    schedule(4, run)
    window.dispatchEvent(new Event('pagehide'))
    expect(fm).toHaveBeenCalledWith('http://x/api/audits/4', { method: 'DELETE', keepalive: true })
    expect(isPending(4)).toBe(false)
    vi.advanceTimersByTime(6000)
    expect(run).not.toHaveBeenCalled()
    off()
  })
})
