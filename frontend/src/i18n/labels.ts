export type Lang = 'es' | 'en'

export const LANG_KEY = 'netauditor.lang'

/** Idioma guardado; 'es' si no hay, es inválido o localStorage no está disponible. Usable fuera de React. */
export function getLang(): Lang {
  try {
    const v = localStorage.getItem(LANG_KEY)
    return v === 'en' ? 'en' : 'es'
  } catch {
    return 'es'
  }
}

/** Añade Accept-Language con el idioma actual. */
export function withLang(req: Request): Request {
  req.headers.set('Accept-Language', getLang())
  return req
}

/** Añade ?lang= (o &lang=) a una URL relativa o absoluta, para enlaces que no pueden llevar cabeceras. */
export function langQuery(url: string): string {
  return `${url}${url.includes('?') ? '&' : '?'}lang=${getLang()}`
}

export type LabelDomain = 'criticidad' | 'categoria' | 'confianza' | 'capa' | 'fuente_hostname'

const EN: Record<Exclude<LabelDomain, 'fuente_hostname'>, Record<string, string>> = {
  criticidad: { Alta: 'High', Media: 'Medium', Baja: 'Low' },
  confianza: { Alta: 'High', Media: 'Medium', Baja: 'Low' },
  categoria: {
    Seguridad: 'Security',
    Interfaces: 'Interfaces',
    STP: 'STP',
    Routing: 'Routing',
    Hardware: 'Hardware',
    Inventario: 'Inventory',
    Monitoreo: 'Monitoring',
    Wireless: 'Wireless',
  },
  capa: { Perímetro: 'Perimeter', WAN: 'WAN', Núcleo: 'Core', Distribución: 'Distribution', Acceso: 'Access' },
}

/** Etiquetas de `fuente_hostname` (ids internos del detector) por idioma. */
const FUENTE: Record<Lang, Record<string, string>> = {
  es: {
    _from_hostname_command: 'Comando hostname',
    _from_prompt_pattern: 'Prompt del equipo',
    _from_uptime_line: 'Línea de uptime',
    _from_syslog_header: 'Cabecera syslog',
    _from_config_line: 'Línea de configuración',
    _from_banner: 'Banner',
    prompt_fallback: 'Prompt del equipo',
    filename_hint: 'Nombre de archivo',
    filename_fallback: 'Nombre de archivo',
  },
  en: {
    _from_hostname_command: 'Hostname command',
    _from_prompt_pattern: 'Device prompt',
    _from_uptime_line: 'Uptime line',
    _from_syslog_header: 'Syslog header',
    _from_config_line: 'Config line',
    _from_banner: 'Banner',
    prompt_fallback: 'Device prompt',
    filename_hint: 'File name',
    filename_fallback: 'File name',
  },
}

/** Etiqueta visible de un valor clave (la clave en español no cambia); desconocida → la misma clave. */
export function valueLabel(domain: LabelDomain, key: string, lang: Lang): string {
  if (domain === 'fuente_hostname') {
    const table = FUENTE[lang]
    if (Object.hasOwn(table, key)) return table[key]
    return key.replace(/^_+/, '')
  }
  const table = EN[domain]
  // confianza_hostname se guarda en minúsculas (alta/media/baja)
  const wanted = key.toLowerCase()
  const known = Object.keys(table).find((k) => k.toLowerCase() === wanted)
  if (lang === 'es') return domain === 'confianza' && known !== undefined ? known : key
  return known === undefined ? key : table[known]
}

const LOCALES: Record<Lang, string> = { es: 'es-CL', en: 'en-US' }

/** Fecha y hora legibles según el idioma; si no es una fecha válida devuelve el texto tal cual. */
export function formatDate(iso: string, lang: Lang): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return new Intl.DateTimeFormat(LOCALES[lang], { dateStyle: 'medium', timeStyle: 'short' }).format(d)
}
