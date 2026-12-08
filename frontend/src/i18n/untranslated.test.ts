import { describe, expect, it } from 'vitest'
import { en } from './en'
import { es } from './es'

// Guardia: una cadena de `en` idéntica a la de `es` es una traducción olvidada si tiene caracteres solo españoles
// (á é í ó ú ñ ¿ ¡) o palabras/terminaciones españolas habituales (heurística: sin, con, para, ción, dad, ado...).
const SPANISH_ONLY = /[áéíóúñ¿¡ÁÉÍÓÚÑ]|\b(sin|con|para|por|del|los|las|una?|el|la|se|de)\b|ción\b|dad\b|ado\b|ada\b/i
// Claves de datos del backend que se muestran igual en ambos idiomas (se traducen aparte con valueLabel).
const ALLOW_PREFIX = ['findings.categorias[', 'findings.criticidades[']

function leaves(node: unknown, path: string, out: Map<string, string>) {
  if (typeof node === 'string') out.set(path, node)
  else if (Array.isArray(node)) node.forEach((v, i) => leaves(v, `${path}[${i}]`, out))
  else if (node && typeof node === 'object') for (const [k, v] of Object.entries(node)) leaves(v, path ? `${path}.${k}` : k, out)
}

export function untranslated(a: unknown, b: unknown): string[] {
  const ea = new Map<string, string>()
  const eb = new Map<string, string>()
  leaves(a, '', ea)
  leaves(b, '', eb)
  const bad: string[] = []
  for (const [path, s] of eb) if (ea.get(path) === s && SPANISH_ONLY.test(s) && !ALLOW_PREFIX.some((p) => path.startsWith(p))) bad.push(`${path}: ${s}`)
  return bad
}

describe('traducciones al inglés', () => {
  it('ninguna cadena de en es idéntica a es', () => {
    expect(untranslated(es, en)).toEqual([])
  })
  it('detecta una cadena sin traducir', () => {
    expect(untranslated({ a: { b: 'Sección' } }, { a: { b: 'Sección' } })).toEqual(['a.b: Sección'])
    expect(untranslated({ a: 'Sección' }, { a: 'Section' })).toEqual([])
  })
})

describe('plurales de los grupos de hallazgos', () => {
  it('singular con 1 y plural con más de 1, en ambos idiomas', () => {
    expect(es.findings.group.summary(1, 1)).toBe('1 equipo · 1 hallazgo')
    expect(es.findings.group.summary(2, 3)).toBe('2 equipos · 3 hallazgos')
    expect(en.findings.group.summary(1, 1)).toBe('1 device · 1 finding')
    expect(en.findings.group.summary(2, 3)).toBe('2 devices · 3 findings')
    expect(es.findings.group.devicesCount(1)).toBe('1 equipo')
    expect(en.findings.group.findingsCount(0)).toBe('0 findings')
  })
})
