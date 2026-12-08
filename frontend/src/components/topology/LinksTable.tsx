import { useMemo } from 'react'
import { Link } from 'react-router'
import type { components } from '../../api/schema'
import { valueLabel } from '../../i18n/labels'
import { useLang, useT } from '../../i18n/LanguageProvider'
import { findingsHref } from '../../pages/findings/useFindingsParams'
import { critColor } from '../../ui/colors'
import { DataTable, type Column } from '../table/DataTable'
import { riskBadge } from './viewStyles'

type Topology = components['schemas']['TopologyGraph']
type TopoNode = components['schemas']['TopoNode']
type TopoLink = components['schemas']['TopoLink']

interface Row {
  id: string
  origen: string
  origenNode: TopoNode | undefined
  puerto_origen: string
  destino: string
  destinoNode: TopoNode | undefined
  puerto_destino: string
  medio: string
  estado: string
  incidencias: number
  severidad: string
}

function linkState(l: TopoLink): TopoLink['source_status'] {
  if (l.source_status === 'down' || l.target_status === 'down') return 'down'
  return l.source_status === 'up' && l.target_status === 'up' ? 'up' : 'unknown'
}

/** Alternativa accesible al mapa: un enlace por fila, con su conteo de incidencias y la severidad máxima. */
export function LinksTable({ data, auditId }: { data: Topology; auditId: number }) {
  const dict = useT()
  const t = dict.topology
  const { lang } = useLang()

  const rows: Row[] = useMemo(() => {
    const byId = new Map(data.nodes.map((n) => [n.id, n]))
    return data.links.map((l) => {
      const counts: Record<string, number> = {}
      for (const i of l.issues) counts[i.criticidad] = (counts[i.criticidad] ?? 0) + 1
      const top = riskBadge(counts)
      return {
        id: l.id,
        origen: byId.get(l.source)?.hostname ?? l.source,
        origenNode: byId.get(l.source),
        puerto_origen: l.source_port,
        destino: byId.get(l.target)?.hostname ?? l.target,
        destinoNode: byId.get(l.target),
        puerto_destino: l.target_port,
        medio: t.detail.mediums[l.medium],
        estado: t.detail.status[linkState(l)],
        incidencias: l.issues.length,
        severidad: top?.criticidad ?? '',
      }
    })
  }, [data, t])

  const host = (n: TopoNode | undefined, fallback: string) =>
    !n ? fallback : n.audited && n.device_id != null ? (
      <Link to={findingsHref(auditId, { device: n.device_id })} className="focus-ring rounded underline">
        {n.hostname}
      </Link>
    ) : (
      n.hostname
    )

  const columns: Column<Row>[] = [
    { key: 'origen', label: t.linksTable.source, render: (r) => host(r.origenNode, r.origen) },
    { key: 'puerto_origen', label: t.linksTable.sourcePort },
    { key: 'destino', label: t.linksTable.target, render: (r) => host(r.destinoNode, r.destino) },
    { key: 'puerto_destino', label: t.linksTable.targetPort },
    { key: 'medio', label: t.linksTable.medium },
    { key: 'estado', label: t.linksTable.status },
    {
      key: 'incidencias',
      label: t.linksTable.issues,
      render: (r) =>
        r.incidencias === 0 ? (
          t.linksTable.none
        ) : (
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="h-2 w-2 rounded-full" style={{ background: critColor(r.severidad) }} />
            {t.linksTable.issuesCell(r.incidencias, valueLabel('criticidad', r.severidad, lang))}
          </span>
        ),
    },
  ]

  return <DataTable rows={rows} columns={columns} storageKey="topology-links" exportName={t.linksTable.exportName} rowKey={(r) => r.id} />
}
