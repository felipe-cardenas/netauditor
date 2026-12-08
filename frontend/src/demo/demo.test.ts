import { createDemoFetch, filterFindings, matchesEstado, snapshotKey } from './demo'

const FINDINGS = [
  { id: 1, criticidad: 'Alta', categoria: 'Seguridad', device_id: 1, estado: 'abierto' },
  { id: 2, criticidad: 'Baja', categoria: 'STP', device_id: 2, estado: 'aceptado' },
  { id: 3, criticidad: 'Media', categoria: 'Seguridad', device_id: 1, estado: 'falso_positivo' },
  { id: 4, criticidad: 'Alta', categoria: 'Routing', device_id: 2, estado: 'corregido' },
]

const SNAP = {
  '/api/audits': [{ id: 1 }],
  '/api/audits/1/findings?estado=todos': FINDINGS,
  '/api/audits/1/findings/7/evidence?modo=contexto': { lineas: ['x'] },
}

function demoFetch() {
  const real = vi.fn(async () => new Response('static'))
  const load = vi.fn(async () => SNAP)
  return { f: createDemoFetch(real as unknown as typeof fetch, load), real, load }
}

const ids = (list: { id?: number }[]) => list.map((x) => x.id)

describe('matchesEstado (igual que el backend)', () => {
  it('vigentes excluye falsos positivos; pendientes = abierto + corregido', () => {
    expect(matchesEstado('falso_positivo', 'vigentes')).toBe(false)
    expect(matchesEstado('aceptado', 'vigentes')).toBe(true)
    expect(matchesEstado('corregido', 'pendientes')).toBe(true)
    expect(matchesEstado('aceptado', 'pendientes')).toBe(false)
    expect(matchesEstado('aceptado', 'todos')).toBe(true)
  })
})

describe('filterFindings', () => {
  it('por defecto aplica estado=vigentes', () => {
    expect(ids(filterFindings(FINDINGS, new URLSearchParams()) as { id: number }[])).toEqual([1, 2, 4])
  })
  it('combina criticidad, categoría, equipo y estado', () => {
    const q = new URLSearchParams({ criticidad: 'Alta', device_id: '2', estado: 'pendientes' })
    expect(ids(filterFindings(FINDINGS, q) as { id: number }[])).toEqual([4])
    const q2 = new URLSearchParams({ categoria: 'Seguridad', estado: 'todos' })
    expect(ids(filterFindings(FINDINGS, q2) as { id: number }[])).toEqual([1, 3])
  })
})

describe('snapshotKey', () => {
  it('ordena la query e ignora lang', () => {
    expect(snapshotKey(new URL('http://x/api/compare?b=2&lang=en&a=1'))).toBe('/api/compare?a=1&b=2')
    expect(snapshotKey(new URL('http://x/api/audits'))).toBe('/api/audits')
  })
})

describe('createDemoFetch', () => {
  it('responde lecturas desde el snapshot del idioma pedido', async () => {
    const { f, load } = demoFetch()
    const r = await f(new Request('http://localhost/api/audits', { headers: { 'Accept-Language': 'en' } }))
    expect(r.status).toBe(200)
    expect(await r.json()).toEqual([{ id: 1 }])
    expect(load).toHaveBeenCalledWith('en')
  })
  it('filtra hallazgos en el navegador', async () => {
    const { f } = demoFetch()
    const r = await f('http://localhost/api/audits/1/findings?criticidad=Alta')
    expect(ids(await r.json())).toEqual([1, 4])
  })
  it('rechaza escrituras con 403 y acepta mover equipos sin persistir', async () => {
    const { f } = demoFetch()
    expect((await f('http://localhost/api/audits/1/triage', { method: 'PUT', body: '{}' })).status).toBe(403)
    expect((await f('http://localhost/api/audits/1/topology/positions', { method: 'PUT', body: '{}' })).status).toBe(204)
  })
  it('sirve entregables pregenerados con su nombre de archivo', async () => {
    const real = vi.fn(async () => new Response('xlsx-bytes'))
    const snap = {
      __files__: {
        '/api/audits/1/export/xlsx?anonymize=true': { path: 'files/es-1.xlsx', filename: 'Auditoría Q4.xlsx', type: 'application/x' },
      },
    }
    const f = createDemoFetch(real as unknown as typeof fetch, async () => snap)
    const r = await f('http://localhost/api/audits/1/export/xlsx?anonymize=true')
    expect(r.status).toBe(200)
    expect(await r.text()).toBe('xlsx-bytes')
    expect(r.headers.get('content-disposition')).toContain(encodeURIComponent('Auditoría Q4.xlsx'))
    expect(String((real.mock.calls[0] as unknown[])[0])).toContain('demo-data/files/es-1.xlsx')
  })
  it('404 si la ruta no está en el snapshot y deja pasar lo que no es API', async () => {
    const { f, real } = demoFetch()
    expect((await f('http://localhost/api/rules/next-id?categoria=STP')).status).toBe(404)
    await f('http://localhost/demo-data/es.json')
    expect(real).toHaveBeenCalled()
  })
})
