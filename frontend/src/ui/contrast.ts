type Rgb = [number, number, number]

function parseHex(hex: string): Rgb {
  const h = hex.replace('#', '')
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as Rgb
}

function luminance([r, g, b]: Rgb): number {
  const lin = (v: number) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
}

/** Relación de contraste WCAG entre dos colores hex de 6 dígitos. */
export function contrastRatio(fg: string, bg: string): number {
  const [a, b] = [luminance(parseHex(fg)), luminance(parseHex(bg))]
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

function parseRgba(c: string): { rgb: Rgb; a: number } {
  const m = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)\s*(?:[/,]\s*([\d.]+)\s*)?\)$/i.exec(c.trim())
  if (m) return { rgb: [Number(m[1]), Number(m[2]), Number(m[3])], a: m[4] === undefined ? 1 : Number(m[4]) }
  const h = c.replace('#', '')
  return { rgb: parseHex(h), a: h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1 }
}

/** Compone un color translúcido (`rgb(r g b / a)` o hex de 8 dígitos) sobre un fondo opaco; devuelve hex. */
export function blend(fgRgba: string, bgHex: string): string {
  const { rgb, a } = parseRgba(fgRgba)
  const bg = parseHex(bgHex)
  return (
    '#' +
    rgb
      .map((v, i) => Math.round(v * a + bg[i] * (1 - a)).toString(16).padStart(2, '0'))
      .join('')
  )
}
