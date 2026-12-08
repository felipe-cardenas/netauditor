/** Valores idénticos a las variables `--color-*` de `src/index.css` (los verifica tokens.test.ts). */
export const TOKENS = {
  bg: '#0a0b0d',
  surface: '#111214',
  surfaceRaised: '#16181c',
  text: '#ededef',
  textMuted: '#a1a1aa',
  textFaint: '#8a8a93',
  accent: '#22d3ee',
  border: '#ffffff10',
  borderStrong: '#ffffff1c',
  borderInput: '#66666f',
} as const

/** Firma NOC: solo se aplica mediante la utilidad `noc-frame` (marcos de topología, hero, login). */
export const NOC = { from: '#0e1a2c', to: '#0a0f18', grid: '#22d3ee0b' } as const

export const CRIT: Record<'Alta' | 'Media' | 'Baja' | 'otra', string> = {
  Alta: '#f87171',
  Media: '#f59e0b',
  Baja: '#60a5fa',
  otra: '#cbd5e1',
}

export function critColor(c: string): string {
  return c === 'Alta' || c === 'Media' || c === 'Baja' ? CRIT[c] : CRIT.otra
}

/** Texto del botón primario; debe cumplir AA sobre el cian de acento. */
export const BTN_PRIMARY_TEXT = '#04141a'

/** Verde de "correcto" (cobertura alta, mejoras). */
export const OK = '#34d399'
