import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useT } from '../i18n/LanguageProvider'
import { CRIT } from './colors'

export interface ToastOptions {
  tone?: 'info' | 'error'
  action?: { label: string; onClick: () => void }
  durationMs?: number
}

interface ToastItem extends ToastOptions {
  id: number
  message: string
}

interface Timer {
  handle: ReturnType<typeof setTimeout> | undefined
  remaining: number
  startedAt: number
  hover: boolean
  focus: boolean
}

interface ToastApi {
  /** Muestra un aviso y devuelve su id (para poder cerrarlo con `dismiss`). */
  show: (message: string, opts?: ToastOptions) => number
  dismiss: (id: number) => void
}

// Sin provider, useToast devuelve este no-op (se compara por identidad para avisar en desarrollo).
const NOOP_API: ToastApi = { show: () => -1, dismiss: () => {} }
const Ctx = createContext<ToastApi>(NOOP_API)

const DEFAULT_DURATION_MS = 5000

export function ToastProvider({ children }: { children: ReactNode }) {
  const t = useT().ui
  const [items, setItems] = useState<ToastItem[]>([])
  const nextId = useRef(0)
  // Por toast: temporizador, tiempo restante y motivos de pausa (puntero / foco).
  const timers = useRef(new Map<number, Timer>())

  const dismiss = useCallback((id: number) => {
    clearTimeout(timers.current.get(id)?.handle)
    timers.current.delete(id)
    setItems((list) => list.filter((i) => i.id !== id))
  }, [])

  const arm = useCallback(
    (id: number, timer: Timer) => {
      timer.startedAt = Date.now()
      timer.handle = setTimeout(() => dismiss(id), timer.remaining)
    },
    [dismiss],
  )

  const show = useCallback(
    (message: string, opts: ToastOptions = {}) => {
      const id = nextId.current++
      setItems((list) => [...list, { ...opts, id, message }])
      const timer: Timer = { handle: undefined, remaining: opts.durationMs ?? DEFAULT_DURATION_MS, startedAt: 0, hover: false, focus: false }
      timers.current.set(id, timer)
      arm(id, timer)
      return id
    },
    [arm],
  )

  /** Pausa (guardando el tiempo restante) con puntero encima o foco dentro; reanuda al soltar ambos. */
  const setPause = useCallback(
    (id: number, reason: 'hover' | 'focus', on: boolean) => {
      const timer = timers.current.get(id)
      if (!timer) return
      const wasPaused = timer.hover || timer.focus
      timer[reason] = on
      const paused = timer.hover || timer.focus
      if (paused && !wasPaused) {
        clearTimeout(timer.handle)
        timer.remaining = Math.max(0, timer.remaining - (Date.now() - timer.startedAt))
      } else if (!paused && wasPaused) {
        arm(id, timer)
      }
    },
    [arm],
  )

  useEffect(() => {
    const map = timers.current
    return () => map.forEach((tm) => clearTimeout(tm.handle))
  }, [])

  const api = useMemo(() => ({ show, dismiss }), [show, dismiss])

  return (
    <Ctx.Provider value={api}>
      {children}
      {createPortal(
        <div role="status" aria-live="polite" aria-label={t.notice} className="fixed bottom-4 right-4 z-[60] flex flex-col gap-2">
          {items.map((i) => (
            <div
              key={i.id}
              className="glass-strong flex items-center gap-3 rounded-lg px-4 py-2 text-sm"
              style={i.tone === 'error' ? { borderColor: CRIT.Alta } : undefined}
              onPointerEnter={() => setPause(i.id, 'hover', true)}
              onPointerLeave={() => setPause(i.id, 'hover', false)}
              onFocus={() => setPause(i.id, 'focus', true)}
              onBlur={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setPause(i.id, 'focus', false)
              }}
            >
              <span>{i.message}</span>
              {i.action && (
                <button
                  type="button"
                  className="btn-ghost focus-ring"
                  onClick={() => {
                    i.action!.onClick()
                    dismiss(i.id)
                  }}
                >
                  {i.action.label}
                </button>
              )}
            </div>
          ))}
        </div>,
        document.body,
      )}
    </Ctx.Provider>
  )
}

let warnedNoProvider = false

/** Avisa una sola vez por módulo (solo en desarrollo) de que no hay ToastProvider. */
function warnNoProviderOnce() {
  if (!import.meta.env.DEV || warnedNoProvider) return
  warnedNoProvider = true
  console.warn('useToast se usa fuera de <ToastProvider>: los avisos no se mostrarán.')
}

export function useToast(): ToastApi {
  const api = useContext(Ctx)
  if (api === NOOP_API) warnNoProviderOnce()
  return api
}
