// Modo demo (GitHub Pages): build estático sin backend. Las lecturas de la API se responden con
// el snapshot generado por scripts/build_demo_snapshot.py; las escrituras se rechazan (403).
import { getLang, type Lang } from '../i18n/labels'

export const IS_DEMO = import.meta.env.VITE_DEMO === '1'
export const RELEASES_URL = 'https://github.com/felipe-cardenas/netauditor/releases/latest'

type Snapshot = Record<string, unknown>
/** Entregable pregenerado: archivo bajo demo-data/, nombre de descarga y tipo MIME. */
type DemoFile = { path: string; filename: string; type: string }
type FindingLike ={ criticidad?: string; categoria?: string; device_id?: number; estado?: string }

/** URL de un archivo publicado junto a la demo (respeta la base de GitHub Pages). */
export function demoAsset(path: string): string {
  return `${import.meta.env.BASE_URL}${path}`
}

const FINDINGS = /^\/api\/audits\/\d+\/findings$/
const POSITIONS = /^\/api\/audits\/\d+\/topology\/positions$/
const PENDIENTES = new Set(['abierto', 'corregido'])

/** Mismo criterio que el backend (core/triage.py: matches_estado). */
export function matchesEstado(estado: string, filtro: string): boolean {
  if (filtro === 'todos') return true
  if (filtro === 'vigentes') return estado !== 'falso_positivo'
  if (filtro === 'pendientes') return PENDIENTES.has(estado)
  return estado === filtro
}

export function filterFindings(list: FindingLike[], q: URLSearchParams): FindingLike[] {
  const criticidad = q.get('criticidad')
  const categoria = q.get('categoria')
  const device = q.get('device_id')
  const estado = q.get('estado') ?? 'vigentes'
  return list.filter(
    (f) =>
      (!criticidad || f.criticidad === criticidad) &&
      (!categoria || f.categoria === categoria) &&
      (!device || f.device_id === Number(device)) &&
      matchesEstado(f.estado ?? 'abierto', estado),
  )
}

/** Clave del snapshot: ruta + query ordenada, sin `lang` (el idioma elige el archivo). */
export function snapshotKey(url: URL): string {
  const params = [...url.searchParams.entries()].filter(([k]) => k !== 'lang').sort(([a], [b]) => a.localeCompare(b))
  return params.length ? `${url.pathname}?${new URLSearchParams(params).toString()}` : url.pathname
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

export function createDemoFetch(realFetch: typeof fetch, load: (lang: Lang) => Promise<Snapshot>): typeof fetch {
  return async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = input instanceof Request ? input : new Request(input, init)
    const url = new URL(req.url, window.location.origin)
    if (!url.pathname.startsWith('/api/')) return realFetch(input, init)
    // Mover equipos en la topología es exploración: se acepta sin persistir (queda en la pestaña).
    if (req.method === 'PUT' && POSITIONS.test(url.pathname)) return new Response(null, { status: 204 })
    if (req.method !== 'GET') return json({ detail: 'demo' }, 403)
    const header = req.headers.get('Accept-Language') ?? url.searchParams.get('lang')
    const lang: Lang = header === 'en' ? 'en' : header === 'es' ? 'es' : getLang()
    const snap = await load(lang)
    if (FINDINGS.test(url.pathname)) {
      const all = snap[`${url.pathname}?estado=todos`]
      if (Array.isArray(all)) return json(filterFindings(all as FindingLike[], url.searchParams))
    }
    const key = snapshotKey(url)
    const files = (snap.__files__ ?? {}) as Record<string, DemoFile>
    if (Object.hasOwn(files, key)) {
      const f = files[key]
      const res = await realFetch(demoAsset(`demo-data/${f.path}`))
      if (!res.ok) return json({ detail: 'demo: no disponible' }, 404)
      return new Response(await res.arrayBuffer(), {
        status: 200,
        headers: {
          'Content-Type': f.type,
          'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(f.filename)}`,
        },
      })
    }
    return Object.hasOwn(snap, key) ? json(snap[key]) : json({ detail: 'demo: no disponible' }, 404)
  }
}

/** Instala el fetch de la demo; llamar antes de montar la app. */
export function installDemoFetch(): void {
  const realFetch = globalThis.fetch.bind(globalThis)
  const cache: Partial<Record<Lang, Promise<Snapshot>>> = {}
  const load = (lang: Lang) =>
    (cache[lang] ??= realFetch(demoAsset(`demo-data/${lang}.json`)).then((r) => r.json() as Promise<Snapshot>))
  globalThis.fetch = createDemoFetch(realFetch, load)
}
