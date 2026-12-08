import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from '../api/client'
import { HEADER_LABELS, HEADER_TOOLTIPS } from '../i18n/columns'
import { HEADER_LABELS_EN, HEADER_TOOLTIPS_EN } from '../i18n/columns.en'
import { en } from '../i18n/en'
import { es } from '../i18n/es'
import { formatDate, getLang, langQuery, valueLabel, withLang } from '../i18n/labels'
import { LanguageProvider, useColumns, useLang, useRuleText, useT } from '../i18n/LanguageProvider'
import { ruleText } from '../i18n/rules'
import { COMPARISON_OPS_EN, COND_DESCS_EN, COND_TYPES_EN, PARSED_OPS_EN, THRESHOLD_OPS_EN, ruleTextEn } from '../i18n/rules.en'
import { COMPARISON_OPS, COND_DESCS, COND_TYPES, PARSED_OPS, THRESHOLD_OPS } from '../i18n/rules'

function Probe() {
  const t = useT()
  const { lang, setLang } = useLang()
  const cols = useColumns()
  const rt = useRuleText()
  return (
    <div>
      <span data-testid="home">{t.nav.global[0].label}</span>
      <span data-testid="lang">{lang}</span>
      <span data-testid="col">{cols.HEADER_LABELS.criticidad}</span>
      <span data-testid="rule">{rt.ruleText.cancel}</span>
      <button onClick={() => setLang('en')}>en</button>
    </div>
  )
}

function setup() {
  const qc = new QueryClient()
  const spy = vi.spyOn(qc, 'invalidateQueries')
  render(
    <QueryClientProvider client={qc}>
      <LanguageProvider>
        <Probe />
      </LanguageProvider>
    </QueryClientProvider>,
  )
  return spy
}

afterEach(() => {
  document.documentElement.lang = ''
})

describe('LanguageProvider', () => {
  it('sin localStorage usa es y fija <html lang>', () => {
    setup()
    expect(screen.getByTestId('home').textContent).toBe(es.nav.global[0].label)
    expect(document.documentElement.lang).toBe('es')
  })

  it('setLang("en") cambia textos, guarda, actualiza html e invalida consultas', () => {
    const spy = setup()
    act(() => screen.getByText('en').click())
    expect(screen.getByTestId('home').textContent).toBe('Home')
    expect(screen.getByTestId('col').textContent).toBe('Severity')
    expect(screen.getByTestId('rule').textContent).toBe('Cancel')
    expect(localStorage.getItem('netauditor.lang')).toBe('en')
    expect(document.documentElement.lang).toBe('en')
    expect(spy).toHaveBeenCalled()
  })

  it('lee el idioma guardado al montar', () => {
    localStorage.setItem('netauditor.lang', 'en')
    setup()
    expect(screen.getByTestId('lang').textContent).toBe('en')
  })
})

describe('getLang / cabecera', () => {
  it('valor inválido o localStorage roto devuelve es', () => {
    localStorage.setItem('netauditor.lang', 'fr')
    expect(getLang()).toBe('es')
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied')
    })
    expect(getLang()).toBe('es')
    vi.restoreAllMocks()
  })

  it('withLang y langQuery usan el idioma actual', () => {
    localStorage.setItem('netauditor.lang', 'en')
    expect(withLang(new Request('http://x/api')).headers.get('Accept-Language')).toBe('en')
    expect(langQuery('/a?b=1')).toBe('/a?b=1&lang=en')
    expect(langQuery('/a')).toBe('/a?lang=en')
  })

  it('api.GET lleva Accept-Language', async () => {
    localStorage.setItem('netauditor.lang', 'en')
    const fn = vi.fn(async () => new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } }))
    vi.stubGlobal('fetch', fn)
    await api.GET('/api/audits')
    const req = (fn.mock.calls[0] as unknown as [Request])[0]
    expect(req.headers.get('Accept-Language')).toBe('en')
  })
})

describe('etiquetas', () => {
  it('valueLabel traduce con el glosario y respeta claves desconocidas', () => {
    expect(valueLabel('criticidad', 'Alta', 'en')).toBe('High')
    expect(valueLabel('categoria', 'Inventario', 'en')).toBe('Inventory')
    expect(valueLabel('capa', 'Núcleo', 'en')).toBe('Core')
    expect(valueLabel('confianza', 'Media', 'en')).toBe('Medium')
    expect(valueLabel('criticidad', 'Rara', 'en')).toBe('Rara')
    expect(valueLabel('criticidad', 'Alta', 'es')).toBe('Alta')
  })

  it('formatDate usa Intl por idioma', () => {
    const iso = '2026-03-05T14:30:00Z'
    expect(formatDate(iso, 'en')).toBe(new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso)))
    expect(formatDate(iso, 'es')).toBe(new Intl.DateTimeFormat('es-CL', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso)))
    expect(formatDate('no-fecha', 'en')).toBe('no-fecha')
  })
})

function shape(a: unknown, b: unknown, path: string): void {
  if (typeof a === 'function') {
    expect(typeof b, path).toBe('function')
    return
  }
  if (Array.isArray(a)) {
    expect(Array.isArray(b), path).toBe(true)
    expect((b as unknown[]).length, `${path}.length`).toBe(a.length)
    a.forEach((x, i) => shape(x, (b as unknown[])[i], `${path}[${i}]`))
    return
  }
  if (a && typeof a === 'object') {
    expect(b && typeof b === 'object', path).toBeTruthy()
    expect(Object.keys(b as object).sort(), path).toEqual(Object.keys(a).sort())
    for (const k of Object.keys(a)) shape((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], `${path}.${k}`)
    return
  }
  expect(typeof b, path).toBe(typeof a)
}

describe('paridad es/en', () => {
  it('es y en tienen las mismas claves y longitudes', () => shape(es, en, 'dict'))
  it('nav conserva rutas e iconos', () => {
    expect(en.nav.global.map((i) => [i.to, i.icon])).toEqual(es.nav.global.map((i) => [i.to, i.icon]))
    expect(en.nav.audit.map((i) => [i.to, i.icon])).toEqual(es.nav.audit.map((i) => [i.to, i.icon]))
  })
  it('claves de findings y config (categorías/niveles) siguen siendo las españolas', () => {
    expect(en.findings.categorias).toEqual(es.findings.categorias)
    expect(en.findings.criticidades).toEqual(es.findings.criticidades)
    expect(en.config.modules.map((m) => m.key)).toEqual(es.config.modules.map((m) => m.key))
  })
  it('columns y rules tienen la misma forma', () => {
    shape(HEADER_LABELS, HEADER_LABELS_EN, 'labels')
    shape(HEADER_TOOLTIPS, HEADER_TOOLTIPS_EN, 'tooltips')
    shape(ruleText, ruleTextEn, 'ruleText')
    shape(COND_TYPES, COND_TYPES_EN, 'condTypes')
    shape(COND_DESCS, COND_DESCS_EN, 'condDescs')
    shape(PARSED_OPS, PARSED_OPS_EN, 'parsed')
    shape(THRESHOLD_OPS, THRESHOLD_OPS_EN, 'threshold')
    shape(COMPARISON_OPS, COMPARISON_OPS_EN, 'comparison')
    // los valores técnicos (value) no se traducen
    expect(COND_TYPES_EN.map((c) => c.value)).toEqual(COND_TYPES.map((c) => c.value))
    expect(PARSED_OPS_EN.map((o) => o.value)).toEqual(PARSED_OPS.map((o) => o.value))
  })
})
