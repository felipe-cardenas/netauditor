// Borrados diferidos (deshacibles). Módulo sin React: estado global de pendientes con temporizador.

interface Pending {
  run: () => void
  timer: ReturnType<typeof setTimeout>
}

const pending = new Map<number, Pending>()
const listeners = new Set<() => void>()

function notify() {
  listeners.forEach((fn) => fn())
}

/** Programa `run` para dentro de `ms`; mientras tanto el id figura como pendiente. */
export function schedule(id: number, run: () => void, ms = 5000): void {
  const prev = pending.get(id)
  if (prev) clearTimeout(prev.timer)
  const timer = setTimeout(() => {
    pending.delete(id)
    notify()
    run()
  }, ms)
  pending.set(id, { run, timer })
  notify()
}

/** Cancela un pendiente (deshacer). Devuelve false si ya no existía. */
export function cancel(id: number): boolean {
  const p = pending.get(id)
  if (!p) return false
  clearTimeout(p.timer)
  pending.delete(id)
  notify()
  return true
}

/** Ejecuta ya todos los pendientes. */
export function flushAll(): void {
  const items = [...pending.values()]
  items.forEach((p) => clearTimeout(p.timer))
  pending.clear()
  if (items.length) notify()
  items.forEach((p) => p.run())
}

export function isPending(id: number): boolean {
  return pending.has(id)
}

export function subscribe(fn: () => void): () => void {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

/** Al cerrar la pestaña no hay tiempo de esperar: envía los DELETE con keepalive y vacía los pendientes. */
export function installPageHideFlush(baseUrl: string): () => void {
  const onHide = () => {
    const ids = [...pending.keys()]
    pending.forEach((p) => clearTimeout(p.timer))
    pending.clear()
    ids.forEach((id) => {
      void globalThis.fetch(`${baseUrl}/api/audits/${id}`, { method: 'DELETE', keepalive: true })
    })
  }
  window.addEventListener('pagehide', onHide)
  return () => window.removeEventListener('pagehide', onHide)
}
