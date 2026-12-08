import { describe, expect, it } from 'vitest'
import { CATEGORY_PALETTE } from '../components/charts/CategoryBar'
import { SEVERITY_ORDER } from '../components/topology/DetailPanel'
import { es } from '../i18n/es'
import { BTN_PRIMARY_TEXT, CRIT, OK, TOKENS, critColor } from '../ui/colors'
import { blend, contrastRatio } from '../ui/contrast'

describe('contraste WCAG AA', () => {
  const panel = TOKENS.surface

  it('texto y bordes de campo cumplen AA sobre el panel', () => {
    expect(contrastRatio(TOKENS.text, TOKENS.surface)).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio(TOKENS.textMuted, TOKENS.surface)).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio(TOKENS.textFaint, TOKENS.surface)).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio(TOKENS.borderInput, TOKENS.surface)).toBeGreaterThanOrEqual(3)
    expect(contrastRatio(BTN_PRIMARY_TEXT, TOKENS.accent)).toBeGreaterThanOrEqual(4.5)
  })

  it('las pastillas de criticidad cumplen 4,5:1', () => {
    for (const c of ['Alta', 'Media', 'Baja', 'otra'] as const)
      expect(contrastRatio(CRIT[c], blend(`${CRIT[c]}1f`, TOKENS.surface))).toBeGreaterThanOrEqual(4.5)
  })

  it('el verde OK cumple 4,5:1 sobre el panel', () => {
    expect(contrastRatio(OK, panel)).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio(OK, blend(`${OK}33`, panel))).toBeGreaterThanOrEqual(4.5)
  })

  it('utilidades de contraste y criticidad', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 0)
    expect(critColor('Desconocida')).toBe(CRIT.otra)
    expect(critColor('Alta')).toBe(CRIT.Alta)
  })
})

describe('contraste de etiquetas de gráficos, leyenda y panel de detalle', () => {
  const panel = TOKENS.surface
  const strong = TOKENS.surfaceRaised

  it('las etiquetas de valor de las barras van fuera de ellas, en TOKENS.text, sobre fondo/panel', () => {
    expect(contrastRatio(TOKENS.text, TOKENS.bg)).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio(TOKENS.text, panel)).toBeGreaterThanOrEqual(4.5)
  })

  it('el tono único de CATEGORY_PALETTE (acento) se distingue del panel (gráficos, 3:1)', () => {
    expect(CATEGORY_PALETTE).toEqual([TOKENS.accent])
    expect(contrastRatio(TOKENS.accent, panel)).toBeGreaterThanOrEqual(3)
    for (const c of CATEGORY_PALETTE) expect(contrastRatio(c, panel)).toBeGreaterThanOrEqual(3)
  })

  it('los colores de texto de la leyenda cumplen 4,5:1 sobre el panel de vidrio', () => {
    for (const c of [OK, CRIT.Alta, CRIT.Media, '#fb923c', '#cbd5e1', '#f87171', '#fbbf24']) {
      expect(contrastRatio(c, panel)).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('los colores de severidad del DetailPanel cumplen 4,5:1 y Baja es celeste', () => {
    for (const s of SEVERITY_ORDER) expect(contrastRatio(s.color, strong)).toBeGreaterThanOrEqual(4.5)
    expect(SEVERITY_ORDER.find((s) => s.label === es.topology.detail.severities.baja)?.color).toBe(CRIT.Baja)
    expect(SEVERITY_ORDER.find((s) => s.label === es.topology.detail.severities.critica)?.color).toBe(CRIT.Alta)
  })
})
