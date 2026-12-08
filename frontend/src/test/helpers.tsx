import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import type { ReactElement } from 'react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { vi } from 'vitest'

export interface MockRoute {
  method?: string
  path: string
  status?: number
  body?: unknown | (() => unknown)
}

/** Sustituye fetch por un mock que responde según método y ruta. Devuelve el mock. */
export function mockFetch(routes: MockRoute[]) {
  const fn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = input instanceof Request ? input : null
    const url = new URL(req ? req.url : String(input), 'http://localhost')
    const method = (req?.method ?? init?.method ?? 'GET').toUpperCase()
    const hit = routes.find((r) => (r.method ?? 'GET') === method && r.path === url.pathname)
    if (!hit) return new Response('not found', { status: 404 })
    const status = hit.status ?? 200
    if (status === 204) return new Response(null, { status })
    return new Response(JSON.stringify(typeof hit.body === 'function' ? hit.body() : (hit.body ?? {})), {
      status,
      headers: { 'content-type': 'application/json' },
    })
  })
  vi.stubGlobal('fetch', fn)
  return fn
}

/** Destino de prueba de los drill-down: muestra ruta y query para poder verificarlos. */
function FindingsProbe() {
  const l = useLocation()
  return <div data-testid="findings-page">{`${l.pathname}${l.search}`}</div>
}

export function renderApp(ui: ReactElement, opts: { route?: string; path?: string } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[opts.route ?? '/']}>
        <Routes>
          <Route path={opts.path ?? '*'} element={ui} />
          <Route path="/audits/:id/summary" element={<div data-testid="summary-page">SUMMARY</div>} />
          <Route path="/audits/:id/devices" element={<div data-testid="devices-page">DEVICES</div>} />
          <Route path="/audits/:id/findings" element={<FindingsProbe />} />
          <Route path="/audits/:id/coverage" element={<div data-testid="coverage-page">COVERAGE</div>} />
          <Route path="/audits/:id/topology" element={<div data-testid="topology-page">TOPOLOGY</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}
