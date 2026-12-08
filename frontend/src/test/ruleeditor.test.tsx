import { render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { RuleEditor } from '../components/rules/RuleEditor'
import { mockFetch, type MockRoute } from './helpers'

const EXISTING = {
  id: 'SEC-001', enabled: true, categoria: 'Seguridad', subcategoria: 'SNMP', criticidad: 'Alta',
  descripcion: 'Telnet habilitado', impacto: 'Riesgo', recomendacion: 'Usar SSH', confianza: 'Alta',
  requiere_validacion_manual: false, motivo_validacion: '',
  condicion: { tipo: 'regex', comando: 'show running-config', patron: 'telnet' },
}

function setup(rule: typeof EXISTING | null, routes: MockRoute[] = []) {
  const m = mockFetch([
    ...routes,
    { method: 'POST', path: '/api/rules/validate-pattern', body: { valid: true, error: null } },
  ])
  const onClose = vi.fn()
  const onSaved = vi.fn()
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <RuleEditor rule={rule} onClose={onClose} onSaved={onSaved} />
    </QueryClientProvider>,
  )
  return { m, onClose, onSaved, user: userEvent.setup() }
}
const calls = (m: ReturnType<typeof mockFetch>, method: string, path: string) =>
  m.mock.calls.filter((c) => (c[0] as Request).method === method && new URL((c[0] as Request).url).pathname === path)
const goCondition = (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole('tab', { name: /Condición/ }))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('RuleEditor', () => {
  it('shows three tabs and only the fields of the chosen condition type', async () => {
    const { user } = setup(null)
    expect(screen.getAllByRole('tab')).toHaveLength(3)
    await goCondition(user)
    expect(screen.getByLabelText('Comando')).toBeInTheDocument()
    expect(screen.getByLabelText('Patrón')).toBeInTheDocument()
    expect(screen.queryByLabelText('Sección')).toBeNull()
    expect(screen.queryByLabelText('Umbral')).toBeNull()

    await user.selectOptions(screen.getByLabelText('Tipo de condición'), 'Comparar con umbral numérico')
    expect(screen.queryByLabelText('Patrón')).toBeNull()
    expect(screen.getByLabelText('Sección')).toBeInTheDocument()
    expect(screen.getByLabelText('Campo')).toBeInTheDocument()
    expect(screen.getByLabelText('Umbral')).toBeInTheDocument()
    expect(screen.queryByLabelText('Valor esperado')).toBeNull()
    expect(screen.getByText(/Función interna: threshold/)).toBeInTheDocument()

    await user.selectOptions(screen.getByLabelText('Tipo de condición'), 'Evaluar campo estructurado')
    expect(screen.getByLabelText('Valor esperado')).toBeInTheDocument()
    expect(screen.queryByLabelText('Umbral')).toBeNull()

    await user.selectOptions(screen.getByLabelText('Tipo de condición'), 'Comparar dos campos')
    expect(screen.getByLabelText('Campo A')).toBeInTheDocument()
    expect(screen.getByLabelText('Campo B')).toBeInTheDocument()
  })

  it('shows the operator help for the selected operator', async () => {
    const { user } = setup(null)
    await goCondition(user)
    await user.selectOptions(screen.getByLabelText('Tipo de condición'), 'Evaluar campo estructurado')
    await user.selectOptions(screen.getByLabelText('Operador'), 'Contiene el texto')
    expect(screen.getByText(/Operador: contains/)).toBeInTheDocument()
  })

  it('Generar ID fills the field using the category', async () => {
    const { user, m } = setup(null, [{ path: '/api/rules/next-id', body: { id: 'INT-044' } }])
    await user.selectOptions(screen.getByLabelText('Categoría'), 'Interfaces')
    await user.click(screen.getByRole('button', { name: 'Generar ID' }))
    await waitFor(() => expect(screen.getByLabelText('ID de regla')).toHaveValue('INT-044'))
    expect(new URL((calls(m, 'GET', '/api/rules/next-id')[0][0] as Request).url).searchParams.get('categoria')).toBe('Interfaces')
  })

  it('validates the pattern live after 300 ms', async () => {
    const { user } = setup(null, [{ method: 'POST', path: '/api/rules/validate-pattern', body: { valid: false, error: 'unterminated' } }])
    await goCondition(user)
    await user.type(screen.getByLabelText('Patrón'), '(')
    expect(await screen.findByText('✗ unterminated')).toBeInTheDocument()
  })

  it('shows ✓ Patrón válido for a valid pattern', async () => {
    const { user } = setup(null)
    await goCondition(user)
    await user.type(screen.getByLabelText('Patrón'), 'abc')
    expect(await screen.findByText('✓ Patrón válido')).toBeInTheDocument()
  })

  it('an invalid pattern blocks Guardar with the verbatim message', async () => {
    const { user, m } = setup(null, [{ method: 'POST', path: '/api/rules/validate-pattern', body: { valid: false, error: 'bad escape' } }])
    await user.type(screen.getByLabelText('ID de regla'), 'SEC-900')
    await user.click(screen.getByRole('tab', { name: /Descripción/ }))
    await user.type(screen.getByLabelText('Descripción'), 'Algo')
    await goCondition(user)
    await user.type(screen.getByLabelText('Patrón'), '\\q')
    await user.click(screen.getByRole('button', { name: 'Guardar Regla' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Patrón regex inválido: bad escape')
    expect(calls(m, 'POST', '/api/rules')).toHaveLength(0)
    expect(calls(m, 'PUT', '/api/rules/SEC-900')).toHaveLength(0)
  })

  it('requires id and description', async () => {
    const { user } = setup(null)
    await user.click(screen.getByRole('button', { name: 'Guardar Regla' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('El campo ID es obligatorio.')
    await user.type(screen.getByLabelText('ID de regla'), 'SEC-900')
    await user.click(screen.getByRole('button', { name: 'Guardar Regla' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('La descripción es obligatoria.')
  })

  it('creates a new rule with POST and relevant condition keys only', async () => {
    const saved = { ...EXISTING, id: 'SEC-900' }
    const { user, m, onSaved } = setup(null, [{ method: 'POST', path: '/api/rules', status: 201, body: saved }])
    await user.type(screen.getByLabelText('ID de regla'), 'SEC-900')
    await user.click(screen.getByRole('tab', { name: /Descripción/ }))
    await user.type(screen.getByLabelText('Descripción'), 'Telnet habilitado')
    await goCondition(user)
    await user.type(screen.getByLabelText('Patrón'), 'telnet')
    await user.click(screen.getByRole('button', { name: 'Guardar Regla' }))
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    const body = await (calls(m, 'POST', '/api/rules')[0][0] as Request).clone().json()
    expect(body).toMatchObject({ id: 'SEC-900', enabled: true, categoria: 'Seguridad', criticidad: 'Media', confianza: 'Media', descripcion: 'Telnet habilitado' })
    expect(body.condicion).toEqual({ tipo: 'regex', comando: 'show running-config', patron: 'telnet' })
  })

  it('edits an existing rule with PUT, keeps the id read-only and shows backend errors', async () => {
    const { user, m } = setup(EXISTING, [{ method: 'PUT', path: '/api/rules/SEC-001', status: 422, body: { detail: 'Regla inválida: x' } }])
    expect(screen.getByLabelText('ID de regla')).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Guardar Regla' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Regla inválida: x')
    expect(calls(m, 'PUT', '/api/rules/SEC-001')).toHaveLength(1)
  })

  it('shows the reason field only when manual validation is required', async () => {
    const { user } = setup(null)
    await user.click(screen.getByRole('tab', { name: /Descripción/ }))
    expect(screen.queryByLabelText('Motivo')).toBeNull()
    await user.click(screen.getByLabelText('Requiere revisión antes de incluir en el informe'))
    expect(screen.getByLabelText('Motivo')).toBeInTheDocument()
  })

  it('resets the operator to a valid one when the condition type changes', async () => {
    const { user, m } = setup(null, [{ method: 'POST', path: '/api/rules', status: 201, body: {} }])
    await user.type(screen.getByLabelText('ID de regla'), 'SEC-901')
    await user.click(screen.getByRole('tab', { name: /Descripción/ }))
    await user.type(screen.getByLabelText('Descripción'), 'X')
    await goCondition(user)
    await user.selectOptions(screen.getByLabelText('Tipo de condición'), 'Evaluar campo estructurado')
    await user.selectOptions(screen.getByLabelText('Operador'), 'Contiene el texto')
    await user.selectOptions(screen.getByLabelText('Tipo de condición'), 'Comparar con umbral numérico')
    expect(screen.getByLabelText('Operador')).toHaveValue('gt')
    await user.click(screen.getByRole('button', { name: 'Guardar Regla' }))
    await waitFor(() => expect(calls(m, 'POST', '/api/rules')).toHaveLength(1))
    const body = await (calls(m, 'POST', '/api/rules')[0][0] as Request).clone().json()
    expect(body.condicion.operator).toBe('gt')
  })

  it('keeps the operator when it is valid for the new type', async () => {
    const { user } = setup(null)
    await goCondition(user)
    await user.selectOptions(screen.getByLabelText('Tipo de condición'), 'Evaluar campo estructurado')
    await user.selectOptions(screen.getByLabelText('Operador'), 'Es distinto de')
    await user.selectOptions(screen.getByLabelText('Tipo de condición'), 'Comparar dos campos')
    expect(screen.getByLabelText('Operador')).toHaveValue('neq')
  })

  it('lets the threshold be cleared and rejects an empty one on save', async () => {
    const { user } = setup(EXISTING)
    await goCondition(user)
    await user.selectOptions(screen.getByLabelText('Tipo de condición'), 'Comparar con umbral numérico')
    const input = screen.getByLabelText('Umbral')
    await user.clear(input)
    expect(input).toHaveValue(null)
    await user.click(screen.getByRole('button', { name: 'Guardar Regla' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('El umbral debe ser un entero entre 0 y 9999999.')
  })

  it('Escape closes the dialog', async () => {
    const { user, onClose } = setup(null)
    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalled()
  })
})

describe('RuleEditor - vidrio', () => {
  it('diálogo glass-strong, campos con field y botones btn-*', async () => {
    const { user } = setup(EXISTING)
    expect(screen.getByRole('dialog')).toHaveClass('glass-strong')
    expect(screen.getByRole('button', { name: 'Cancelar' })).toHaveClass('btn-secondary')
    expect(screen.getByRole('button', { name: 'Guardar Regla' })).toHaveClass('btn-primary')
    for (const cb of screen.getAllByRole('checkbox')) expect(cb).toHaveClass('focus-ring')
    for (const el of [...screen.getAllByRole('combobox'), ...screen.getAllByRole('textbox')]) expect(el).toHaveClass('field')
    await goCondition(user)
    for (const el of screen.getAllByRole('textbox')) expect(el).toHaveClass('field')
    expect(document.body.innerHTML).not.toMatch(/dark:|slate-|bg-white/)
  })
})

describe('RuleEditor - portal', () => {
  it('el diálogo se monta directamente en document.body', () => {
    setup(null)
    expect(screen.getByRole('dialog').parentElement?.parentElement).toBe(document.body)
  })
})
