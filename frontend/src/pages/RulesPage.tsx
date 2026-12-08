import { RulesTable } from '../components/rules/RulesTable'
import { useT } from '../i18n/LanguageProvider'

export function RulesPage() {
  const t = useT()
  return (
    <section className="mx-auto flex max-w-4xl flex-col gap-4">
      <h1 className="text-xl font-semibold">{t.config.tabs.rules}</h1>
      <RulesTable />
    </section>
  )
}
