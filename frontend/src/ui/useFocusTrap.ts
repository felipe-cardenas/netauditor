import { useEffect, type RefObject } from 'react'

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

/** Trampas activas; solo la última (diálogo más interno) maneja Tab. */
const stack: HTMLElement[] = []

/** Atrapa Tab/Shift+Tab dentro de `ref` mientras `active`, y devuelve el foco al elemento previo al cerrar. */
export function useFocusTrap(ref: RefObject<HTMLElement | null>, active: boolean): void {
  useEffect(() => {
    const el = ref.current
    if (!active || !el) return
    stack.push(el)
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const items = () => Array.from(el.querySelectorAll<HTMLElement>(FOCUSABLE))
    if (!el.contains(document.activeElement)) (items()[0] ?? el).focus()

    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || stack[stack.length - 1] !== el) return
      const list = items()
      if (list.length === 0) {
        e.preventDefault()
        el.focus()
        return
      }
      const first = list[0]!
      const last = list[list.length - 1]!
      const current = document.activeElement
      if (e.shiftKey && (current === first || !el.contains(current))) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && (current === last || !el.contains(current))) {
        e.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      stack.splice(stack.indexOf(el), 1)
      if (previous?.isConnected) previous.focus()
    }
  }, [ref, active])
}
