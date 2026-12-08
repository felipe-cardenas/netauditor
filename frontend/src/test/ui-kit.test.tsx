import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useRef, useState, type ReactElement } from 'react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LANG_KEY } from '../i18n/labels'
import { LanguageProvider } from '../i18n/LanguageProvider'
import { Chip } from '../ui/Chip'
import { ConfirmDialog } from '../ui/ConfirmDialog'
import { KpiCard, SeverityBar } from '../ui/KpiCard'
import { SeverityBadge } from '../ui/SeverityBadge'
import { StatusBadge } from '../ui/StatusBadge'
import { useFocusTrap } from '../ui/useFocusTrap'
import { ToastProvider, useToast } from '../ui/Toast'

afterEach(() => localStorage.removeItem(LANG_KEY))

function wrap(ui: ReactElement, lang?: 'en') {
  if (lang) localStorage.setItem(LANG_KEY, lang)
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <LanguageProvider>
        <ToastProvider>
          <MemoryRouter>{ui}</MemoryRouter>
        </ToastProvider>
      </LanguageProvider>
    </QueryClientProvider>,
  )
}

describe('kit de componentes base', () => {
  it('SeverityBadge muestra la etiqueta traducida', () => {
    wrap(<SeverityBadge value="Alta" />, 'en')
    expect(screen.getByText('High')).toBeInTheDocument()
  })

  it('StatusBadge traduce y no depende solo del color', () => {
    const { container, unmount } = wrap(<StatusBadge estado="interrumpido" />)
    expect(screen.getByText('Interrumpida')).toBeInTheDocument()
    expect(container.querySelector('[aria-hidden="true"]')).not.toBeNull()
    unmount()
    wrap(<StatusBadge estado="interrumpido" />, 'en')
    expect(screen.getByText('Interrupted')).toBeInTheDocument()
  })

  it('SeverityBar expone los conteos como texto', () => {
    wrap(<SeverityBar counts={{ Alta: 20, Media: 53, Baja: 40 }} />)
    expect(screen.getByRole('img', { name: /20.*53.*40/ })).toBeInTheDocument()
  })

  it('ConfirmDialog atrapa el foco y Escape cancela', async () => {
    const user = userEvent.setup()
    const onCancel = vi.fn()
    function Host() {
      const [open, setOpen] = useState(false)
      return (
        <>
          <button onClick={() => setOpen(true)}>abrir</button>
          <ConfirmDialog
            open={open}
            title="¿Eliminar?"
            confirmLabel="Eliminar"
            danger
            onConfirm={() => setOpen(false)}
            onCancel={() => {
              onCancel()
              setOpen(false)
            }}
          />
        </>
      )
    }
    wrap(<Host />)
    const opener = screen.getByRole('button', { name: 'abrir' })
    await user.click(opener)
    const dialog = screen.getByRole('alertdialog')
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    const cancel = screen.getByRole('button', { name: 'Cancelar' })
    const confirm = screen.getByRole('button', { name: 'Eliminar' })
    expect(cancel).toHaveFocus()
    await user.tab()
    expect(confirm).toHaveFocus()
    await user.tab()
    expect(cancel).toHaveFocus()
    await user.tab({ shift: true })
    expect(confirm).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(onCancel).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(opener).toHaveFocus()
  })

  it('useToast anuncia en una región aria-live y ejecuta la acción', async () => {
    const user = userEvent.setup()
    const onClick = vi.fn()
    function Host() {
      const { show } = useToast()
      return <button onClick={() => show('Eliminada', { action: { label: 'Deshacer', onClick } })}>go</button>
    }
    wrap(<Host />)
    await user.click(screen.getByRole('button', { name: 'go' }))
    const region = screen.getByRole('status')
    expect(region).toHaveAttribute('aria-live', 'polite')
    expect(region).toHaveTextContent('Eliminada')
    await user.click(screen.getByRole('button', { name: 'Deshacer' }))
    expect(onClick).toHaveBeenCalled()
  })

  it('useFocusTrap enfoca el contenedor sin focusables y Tab no escapa', async () => {
    const user = userEvent.setup()
    function Empty() {
      const ref = useRef<HTMLDivElement>(null)
      useFocusTrap(ref, true)
      return <div ref={ref} tabIndex={-1} role="dialog" aria-label="vacío">cargando</div>
    }
    wrap(<><button>fuera</button><Empty /></>)
    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveFocus()
    await user.tab()
    expect(dialog).toHaveFocus()
    await user.tab({ shift: true })
    expect(dialog).toHaveFocus()
  })

  it('el botón de quitar del Chip cumple el tamaño mínimo de objetivo', () => {
    wrap(<Chip onRemove={() => {}}>x</Chip>)
    const btn = screen.getByRole('button', { name: 'Quitar' })
    expect(btn).toHaveClass('min-h-6', 'min-w-6')
  })
})

describe('revisión final Fase 1', () => {
  it('KpiCard usa números tabulares y conserva los hijos accesibles en modo botón', () => {
    wrap(
      <KpiCard label="Hallazgos" value={42} onClick={() => {}}>
        <SeverityBar counts={{ Alta: 1, Media: 2, Baja: 3 }} />
      </KpiCard>,
    )
    expect(screen.getByText('42')).toHaveClass('tabular-nums')
    expect(screen.getByRole('img', { name: /Alta: 1/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Hallazgos/ })).toBeInTheDocument()
  })

  it('ConfirmDialog enlaza aria-describedby con el cuerpo solo si hay cuerpo', () => {
    const { unmount } = wrap(
      <ConfirmDialog open title="T" body="Cuerpo largo" confirmLabel="OK" onConfirm={() => {}} onCancel={() => {}} />,
    )
    const dlg = screen.getByRole('alertdialog')
    const id = dlg.getAttribute('aria-describedby')
    expect(id).toBeTruthy()
    expect(document.getElementById(id!)).toHaveTextContent('Cuerpo largo')
    unmount()
    wrap(<ConfirmDialog open title="T" confirmLabel="OK" onConfirm={() => {}} onCancel={() => {}} />)
    expect(screen.getByRole('alertdialog')).not.toHaveAttribute('aria-describedby')
  })

  it('StatusBadge trata claves heredadas del prototipo como estado desconocido', () => {
    wrap(<StatusBadge estado="constructor" />)
    expect(screen.getByText('constructor')).toBeInTheDocument()
  })
})
