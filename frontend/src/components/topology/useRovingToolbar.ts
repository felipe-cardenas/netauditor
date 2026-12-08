import { useCallback, useEffect, useRef, type FocusEvent, type KeyboardEvent, type RefObject } from 'react'

const ITEMS = 'button:not([disabled]), summary'

/**
 * Tabulación en un solo punto para una barra de herramientas: Izquierda/Derecha/Inicio/Fin mueven el foco entre
 * sus botones. Los elementos dentro de `[data-menu]` (menús desplegables) quedan fuera del recorrido.
 */
export function useRovingToolbar(ref: RefObject<HTMLElement | null>) {
  const active = useRef<HTMLElement | null>(null)

  const items = useCallback(
    () => Array.from(ref.current?.querySelectorAll<HTMLElement>(ITEMS) ?? []).filter((e) => !e.closest('[data-menu]')),
    [ref],
  )

  const sync = useCallback(() => {
    const list = items()
    const current = active.current && list.includes(active.current) ? active.current : list[0]
    active.current = current ?? null
    for (const el of list) el.tabIndex = el === current ? 0 : -1
  }, [items])

  // Tras cada render, porque los botones pueden habilitarse o deshabilitarse (p. ej. Reordenar).
  useEffect(sync)

  const onFocus = (e: FocusEvent<HTMLElement>) => {
    if (items().includes(e.target as HTMLElement)) {
      active.current = e.target as HTMLElement
      sync()
    }
  }

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    const list = items()
    const i = list.indexOf(e.target as HTMLElement)
    if (i < 0) return
    const next =
      e.key === 'ArrowRight' ? (i + 1) % list.length
      : e.key === 'ArrowLeft' ? (i - 1 + list.length) % list.length
      : e.key === 'Home' ? 0
      : e.key === 'End' ? list.length - 1
      : -1
    if (next < 0) return
    e.preventDefault()
    list[next].focus()
  }

  return { onFocus, onKeyDown }
}
