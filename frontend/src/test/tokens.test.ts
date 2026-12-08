import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, sep } from 'node:path'
import { describe, expect, it } from 'vitest'
import { BTN_PRIMARY_TEXT, CRIT, NOC, OK, TOKENS } from '../ui/colors'

const css = readFileSync('src/index.css', 'utf8')
const html = readFileSync('index.html', 'utf8')

describe('tokens', () => {
  it('cada valor de TOKENS aparece literal en index.css', () => {
    expect(css).toContain(`--color-bg: ${TOKENS.bg}`)
    expect(css).toContain(`--color-surface: ${TOKENS.surface}`)
    expect(css).toContain(`--color-surface-raised: ${TOKENS.surfaceRaised}`)
    expect(css).toContain(`--color-text: ${TOKENS.text}`)
    expect(css).toContain(`--color-text-muted: ${TOKENS.textMuted}`)
    expect(css).toContain(`--color-text-faint: ${TOKENS.textFaint}`)
    expect(css).toContain(`--color-accent: ${TOKENS.accent}`)
    expect(css).toContain(`--color-border: ${TOKENS.border}`)
    expect(css).toContain(`--color-border-strong: ${TOKENS.borderStrong}`)
    expect(css).toContain(`--color-border-input: ${TOKENS.borderInput}`)
  })

  it('el body no pinta cuadrícula ni degradados', () => {
    expect(css).not.toMatch(/body::before/)
    expect(css).toMatch(/body\s*{[^}]*background:\s*var\(--color-bg\)/)
  })

  it('existe la utilidad noc-frame con los valores NOC', () => {
    expect(css).toContain('@utility noc-frame')
    for (const v of Object.values(NOC)) expect(css).toContain(v)
  })

  it('cada valor de CRIT aparece literal en index.css', () => {
    expect(css).toContain(`--color-crit-alta: ${CRIT.Alta}`)
    expect(css).toContain(`--color-crit-media: ${CRIT.Media}`)
    expect(css).toContain(`--color-crit-baja: ${CRIT.Baja}`)
    expect(css).toContain(`--color-crit-otra: ${CRIT.otra}`)
  })

  it('OK aparece literal en index.css', () => {
    expect(css).toContain(`--color-ok: ${OK}`)
  })

  it('respeta prefers-reduced-motion', () => {
    expect(css).toContain('prefers-reduced-motion: reduce')
    const block = css.slice(css.indexOf('prefers-reduced-motion: reduce'))
    expect(block).toMatch(/animation-duration:\s*0s\s*!important/)
    expect(block).toMatch(/transition-duration:\s*0s\s*!important/)
  })

  it('el texto del botón primario coincide con el CSS', () => {
    expect(css).toContain(`--color-btn-primary-text: ${BTN_PRIMARY_TEXT}`)
  })

  it('index.html no usa localStorage ni class="dark"', () => {
    expect(html).not.toContain('localStorage')
    expect(html).not.toContain('class="dark"')
  })

  it('index.css no define la variante dark ni :root.dark', () => {
    expect(css).not.toContain('@custom-variant dark')
    expect(css).not.toMatch(/:root\.dark|\.dark\s/)
  })

  it('ningún .tsx de src/ conserva restos del modo claro', () => {
    // Excluye src/test/ y cualquier carpeta __tests__ (pueden citar estas cadenas en aserciones negativas).
    const walk = (dir: string): string[] =>
      readdirSync(dir).flatMap((n) => {
        const f = join(dir, n)
        if (statSync(f).isDirectory()) return n === '__tests__' || f.split(sep).join('/') === 'src/test' ? [] : walk(f)
        return f.endsWith('.tsx') ? [f] : []
      })
    const files = walk('src')
    expect(files.length).toBeGreaterThan(10)
    const bad = /dark:|ThemeToggle|bg-white(?!\/)|bg-slate-50|bg-slate-100/
    const offenders = files.filter((f) => bad.test(readFileSync(f, 'utf8')))
    expect(offenders).toEqual([])
  })

  it('btn-* combinado con glass-* conserva fondo, borde y radio del botón', () => {
    for (const v of ['primary', 'secondary', 'danger']) {
      expect(css).toMatch(new RegExp(String.raw`\.btn-${v}:is\(\.glass-panel, \.glass-panel-interactive\)\s*\{[^}]*background:[^}]*border[^}]*border-radius`))
    }
  })
})

describe('animaciones de entrada', () => {
  it('.na-page-in y .na-dialog-in no usan fill-mode both/forwards (dejarían transform y romperían position: fixed)', () => {
    const rules = { '.na-page-in': /\.na-page-in\s*\{([^}]*)\}/.exec(css), '.na-dialog-in': /\.na-dialog-in\s*\{([^}]*)\}/.exec(css) }
    for (const [cls, rule] of Object.entries(rules)) {
      expect(rule, cls).not.toBeNull()
      expect(rule![1]).toMatch(/animation:[^;]*\bbackwards\b/)
      expect(rule![1]).not.toMatch(/\b(?:both|forwards)\b/)
    }
  })
})
