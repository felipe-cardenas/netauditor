import { useT } from '../i18n/LanguageProvider'
import { IS_DEMO, RELEASES_URL } from './demo'

/** Aviso fijo de la demo pública: datos ficticios, solo lectura y enlace de descarga. */
export function DemoBanner() {
  const t = useT().demo
  if (!IS_DEMO) return null
  return (
    <div role="note" className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-cyan-400/30 bg-cyan-400/10 px-4 py-2 text-sm">
      <span className="font-semibold text-cyan-300">{t.badge}</span>
      <span className="text-text-muted">{t.banner}</span>
      <a href={RELEASES_URL} target="_blank" rel="noreferrer" className="focus-ring ml-auto font-medium text-cyan-300 underline-offset-2 hover:underline">
        {t.download}
      </a>
    </div>
  )
}

/** Sustituye el formulario de carga en la demo (no hay backend que procese archivos). */
export function DemoUploadNotice() {
  const t = useT().demo
  return (
    <section className="mx-auto max-w-2xl rounded-lg border border-cyan-400/30 bg-cyan-400/10 p-6">
      <h1 className="mb-2 text-xl font-semibold">{t.uploadTitle}</h1>
      <p className="mb-4 text-sm text-text-muted">{t.uploadBody}</p>
      <a href={RELEASES_URL} target="_blank" rel="noreferrer" className="focus-ring inline-block rounded-lg bg-cyan-500 px-4 py-2 text-sm font-semibold text-black hover:bg-cyan-400">
        {t.download}
      </a>
    </section>
  )
}
