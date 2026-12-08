import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import { LANG_KEY, valueLabel } from '../i18n/labels'
import { LanguageProvider, useLang } from '../i18n/LanguageProvider'
import { AuditsPage } from '../pages/AuditsPage'
import { FindingsPage } from '../pages/FindingsPage'
import { mockFetch, renderApp } from './helpers'

afterEach(() => localStorage.clear())

const audit = (id: number, estado: string) => ({
  id, nombre: `Aud ${id}`, cliente: 'Cliente Demo', fecha: '2026-12-01T10:00:00', descripcion: '',
  estado, device_count: 1, finding_count: 1,
})

describe('estado de auditoría', () => {
  it('se traduce en inglés y respeta valores desconocidos', async () => {
    localStorage.setItem(LANG_KEY, 'en')
    mockFetch([{ path: '/api/audits', body: [audit(1, 'completado'), audit(2, 'error'), audit(3, 'pendiente'), audit(4, 'raro')] }])
    renderApp(
      <LanguageProvider>
        <AuditsPage />
      </LanguageProvider>,
    )
    expect(await screen.findByText('Completed')).toBeInTheDocument()
    expect(screen.getByText('Pending')).toBeInTheDocument()
    expect(screen.getByText('raro')).toBeInTheDocument()
    expect(screen.queryByText('completado')).toBeNull()
  })

  it('en español muestra el estado traducido', async () => {
    mockFetch([{ path: '/api/audits', body: [audit(1, 'completado')] }])
    renderApp(
      <LanguageProvider>
        <AuditsPage />
      </LanguageProvider>,
    )
    expect(await screen.findByText('Completada')).toBeInTheDocument()
  })
})

describe('confianza en minúsculas', () => {
  it('valueLabel traduce alta/media/baja', () => {
    expect(valueLabel('confianza', 'alta', 'en')).toBe('High')
    expect(valueLabel('confianza', 'media', 'en')).toBe('Medium')
    expect(valueLabel('confianza', 'baja', 'en')).toBe('Low')
    expect(valueLabel('confianza', 'alta', 'es')).toBe('Alta')
    expect(valueLabel('confianza', 'otra', 'en')).toBe('otra')
  })
})

function Switch() {
  const { setLang } = useLang()
  return <button onClick={() => setLang('en')}>to-en</button>
}

describe('panel de detalle de hallazgos', () => {
  it('se retraduce al cambiar de idioma', async () => {
    const f = {
      id: 7, audit_id: 3, device_id: 1, hostname: 'sw-1', regla_id: 'R-1', categoria: 'Seguridad', subcategoria: 's',
      criticidad: 'Alta', hallazgo: 'Hallazgo X', impacto: '', evidencia: '', comando_origen: 'show run',
      recomendacion: '', confianza: 'Alta', requiere_validacion_manual: false, motivo_validacion: '', regla_origen: '',
    }
    mockFetch([
      { path: '/api/audits/3/findings', body: [f] },
      { path: '/api/audits/3/findings/7/evidence', body: { hostname: 'sw-1', comando: 'show run', encontrado_salida: true, mensaje: null, lineas: [] } },
    ])
    const user = userEvent.setup()
    renderApp(
      <LanguageProvider>
        <Switch />
        <FindingsPage />
      </LanguageProvider>,
      { route: '/audits/3/x?f=7', path: '/audits/:id/x' },
    )
    const panel = await screen.findByRole('dialog', { name: 'Hallazgo X' })
    expect(panel).toHaveTextContent('Recomendación')
    await act(async () => {
      await user.click(screen.getByText('to-en'))
    })
    await waitFor(() => expect(panel).toHaveTextContent('Recommendation'))
  })
})
