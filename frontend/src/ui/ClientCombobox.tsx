import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { useClients } from '../api/hooks'
import { useT } from '../i18n/LanguageProvider'

export type ClientValue = { client_id: number } | { nuevo: string } | null

/**
 * Misma normalización que el backend: recorta, colapsa espacios internos y pliega mayúsculas.
 * Aproximación de `casefold()` con `toLowerCase()` (no cubre p. ej. «ß» → «ss»); conserva los acentos.
 */
export function normClient(s: string): string {
  return s.trim().replace(/\s+/g, ' ').toLowerCase()
}

export interface ClientComboboxProps {
  value: ClientValue
  onChange: (v: ClientValue) => void
  id: string
  invalid?: boolean
  describedBy?: string
  disabled?: boolean
  /** true mientras hay texto escrito sin confirmar (ni opción elegida ni coincidencia exacta). */
  onPendingChange?: (pending: boolean) => void
  onBlur?: () => void
}

/** Combobox WAI-ARIA con lista: elige un cliente existente o crea uno nuevo con el texto escrito. */
export function ClientCombobox({ value, onChange, id, invalid, describedBy, disabled, onPendingChange, onBlur }: ClientComboboxProps) {
  const t = useT().clients
  const clients = useClients().data
  const listId = useId()
  const [text, setText] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const touched = useRef(false)
  const hintId = useId()

  // Hasta que el usuario escribe, el texto refleja el valor recibido (p. ej. cliente actual de una auditoría).
  const shown = value === null ? '' : 'client_id' in value ? (clients?.find((c) => c.id === value.client_id)?.nombre ?? '') : value.nuevo
  useEffect(() => {
    if (!touched.current) setText(shown)
  }, [shown])

  const q = normClient(text)
  const pending = q !== '' && value === null
  useEffect(() => {
    onPendingChange?.(pending)
  }, [pending, onPendingChange])
  const matches = useMemo(() => (clients ?? []).filter((c) => normClient(c.nombre).includes(q)), [clients, q])
  const exact = (clients ?? []).find((c) => normClient(c.nombre) === q)
  const canCreate = q !== '' && !exact
  const count = matches.length + (canCreate ? 1 : 0)
  const optId = (i: number) => `${listId}-opt-${i}`

  const pickClient = (i: number) => {
    const c = matches[i]
    if (!c) return
    touched.current = true
    setText(c.nombre)
    onChange({ client_id: c.id })
    setOpen(false)
    setActive(-1)
  }
  const pickCreate = () => {
    touched.current = true
    const nuevo = text.trim().replace(/\s+/g, ' ')
    setText(nuevo)
    onChange({ nuevo })
    setOpen(false)
    setActive(-1)
  }
  const pick = (i: number) => (i < matches.length ? pickClient(i) : pickCreate())

  const onInput = (v: string) => {
    touched.current = true
    setText(v)
    setOpen(true)
    setActive(-1)
    const n = normClient(v)
    const hit = (clients ?? []).find((c) => normClient(c.nombre) === n)
    // El texto es un borrador: solo una coincidencia exacta o vaciar el campo confirman un valor.
    onChange(hit ? { client_id: hit.id } : null)
  }

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      if (!open) setOpen(true)
      else if (count > 0) setActive((a) => (a + 1) % count)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      if (!open) setOpen(true)
      else if (count > 0) setActive((a) => (a <= 0 ? count - 1 : a - 1))
    } else if (e.key === 'Enter' && open) {
      e.preventDefault()
      if (active >= 0) pick(active)
      else setOpen(false)
    } else if (e.key === 'Escape' && open) {
      // No cierra el diálogo que lo contenga: solo la lista.
      e.stopPropagation()
      setOpen(false)
      setActive(-1)
    }
  }

  const showList = open && count > 0
  return (
    <div className="relative">
      <input
        id={id}
        type="text"
        role="combobox"
        autoComplete="off"
        aria-autocomplete="list"
        aria-expanded={showList}
        aria-controls={listId}
        aria-activedescendant={showList && active >= 0 ? optId(active) : undefined}
        aria-invalid={invalid ? true : undefined}
        aria-describedby={[describedBy, value && 'nuevo' in value ? hintId : undefined].filter(Boolean).join(' ') || undefined}
        className="field w-full"
        placeholder={t.placeholder}
        value={text}
        disabled={disabled}
        onChange={(e) => onInput(e.target.value)}
        onBlur={() => {
          onBlur?.()
          setOpen(false)
          setActive(-1)
        }}
        onKeyDown={onKeyDown}
      />
      {value && 'nuevo' in value && (
        <p id={hintId} className="mt-1 text-xs text-text-muted">
          {t.willCreate(value.nuevo)}
        </p>
      )}
      <ul
        id={listId}
        role="listbox"
        aria-label={t.listLabel}
        hidden={!showList}
        className="glass-strong absolute z-40 mt-1 max-h-56 w-full overflow-auto rounded-lg p-1"
      >
        {showList &&
          matches.map((c, i) => (
            <li
              key={c.id}
              id={optId(i)}
              role="option"
              aria-selected={active === i}
              // mousedown no debe quitar el foco del input: la selección se hace en onClick.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pickClient(i)}
              className={`cursor-pointer rounded px-3 py-1.5 text-sm ${active === i ? 'bg-white/15' : 'hover:bg-white/10'}`}
            >
              {c.nombre}
            </li>
          ))}
        {showList && canCreate && (
          <li
            id={optId(matches.length)}
            role="option"
            aria-selected={active === matches.length}
            onMouseDown={(e) => e.preventDefault()}
            onClick={pickCreate}
            className={`cursor-pointer rounded px-3 py-1.5 text-sm ${active === matches.length ? 'bg-white/15' : 'hover:bg-white/10'}`}
          >
            {t.create(text.trim().replace(/\s+/g, ' '))}
          </li>
        )}
      </ul>
    </div>
  )
}
