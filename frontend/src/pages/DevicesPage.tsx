import { useState } from 'react'
import { useParams } from 'react-router'
import { useDevices } from '../api/hooks'
import { DataTable, type Column } from '../components/table/DataTable'
import { useLang, useT } from '../i18n/LanguageProvider'
import { valueLabel } from '../i18n/labels'

type Device = NonNullable<ReturnType<typeof useDevices>['data']>[number]

const KEYS = ['hostname', 'hostname_original', 'plataforma', 'tipo_equipo', 'confianza_hostname', 'fuente_hostname', 'evidencia_hostname'] as const


export function DevicesPage() {
  const dict = useT()
  const { lang } = useLang()
  const t = dict.devices
  const columns: Column<Device>[] = KEYS.map((key) => ({
    key,
    label: t.columns[key],
    render: (d) =>
      key === 'evidencia_hostname' ? (
        <span title={d.evidencia_hostname}>{d.evidencia_hostname}</span>
      ) : key === 'confianza_hostname' ? (
        valueLabel('confianza', String(d[key] ?? ''), lang)
      ) : key === 'fuente_hostname' ? (
        valueLabel('fuente_hostname', String(d[key] ?? ''), lang)
      ) : (
        String(d[key] ?? '')
      ),
  }))
  const auditId = Number(useParams().id)
  const { data, isLoading, isError } = useDevices(auditId)
  const [filter, setFilter] = useState('')

  if (isError) return <p role="alert">{t.loadError}</p>
  if (isLoading || !data) return <p role="status">{dict.app.loading}</p>

  const needle = filter.trim().toLowerCase()
  const rows = needle ? data.filter((d) => d.hostname.toLowerCase().includes(needle)) : data

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-xl font-semibold">{t.title}</h2>
      <input
        type="search"
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
        placeholder={t.filterPlaceholder}
        aria-label={t.filterPlaceholder}
        className="field w-72 text-sm"
      />
      <DataTable rows={rows} columns={columns} storageKey="devices" exportName={t.exportName} />
    </section>
  )
}
