import { Link } from 'react-router'
import { useDeviceDetail } from '../../api/hooks'
import type { components } from '../../api/schema'
import type { Dict } from '../../i18n/en'
import { valueLabel, type Lang } from '../../i18n/labels'
import { useLang, useT } from '../../i18n/LanguageProvider'
import { CRIT, critColor } from '../../ui/colors'
import { SeverityBadge } from '../../ui/SeverityBadge'
import { findingsHref } from '../../pages/findings/useFindingsParams'
import { statusColor } from './viewStyles'

type TopoNode = components['schemas']['TopoNode']
type TopoLink = components['schemas']['TopoLink']
type FindingOut = components['schemas']['FindingOut']

export type Selection = { kind: 'node'; node: TopoNode } | { kind: 'link'; link: TopoLink } | null

/** `label` es la clave de criticidad tal como la guarda la API (español); se muestra con `severityLabel`. */
export const SEVERITY_ORDER: { label: string; color: string }[] = [
  { label: 'Crítica', color: CRIT.Alta },
  { label: 'Alta', color: CRIT.Alta },
  { label: 'Media', color: CRIT.Media },
  { label: 'Baja', color: CRIT.Baja },
]

function severityLabel(key: string, d: Dict, lang: Lang): string {
  return key === 'Crítica' ? d.topology.detail.severities.critica : valueLabel('criticidad', key, lang)
}

/** SeverityBadge solo conoce Alta/Media/Baja: «Crítica» se pinta con el color de Alta (como antes). */
const badgeValue = (key: string) => (key === 'Crítica' ? 'Alta' : key)

const dashOf =(v: string | null | undefined, empty: string) => (v && v.trim() !== '' ? v : empty)

function groupFindings(findings: FindingOut[]) {
  const known = new Set(SEVERITY_ORDER.map((s) => s.label))
  const groups = SEVERITY_ORDER.map((s) => ({ ...s, items: findings.filter((f) => f.criticidad === s.label) }))
  const other = findings.filter((f) => !known.has(f.criticidad))
  if (other.length) groups.push({ label: other[0].criticidad, color: critColor(other[0].criticidad), items: other })
  return groups.filter((g) => g.items.length > 0)
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-2 text-sm">
      <dt className="text-text-muted">{label}</dt>
      <dd className="text-right">{value}</dd>
    </div>
  )
}

function NodeDetail({ auditId, node }: { auditId: number; node: TopoNode }) {
  const d = useT()
  const { lang } = useLang()
  const t = d.topology.detail
  const dash = (v: string | null | undefined) => dashOf(v, t.empty)
  const detail = useDeviceDetail(auditId, node.audited ? node.device_id : null)
  const layer = d.topology.layers[node.layer] + (node.layer_overridden ? ` (${t.layerManual})` : '')

  return (
    <>
      <h3 className="text-base font-semibold">{node.hostname}</h3>
      <dl className="space-y-1">
        {node.audited && <Row label={t.model} value={dash(node.model)} />}
        <Row label={t.platform} value={dash(node.platform)} />
        {node.audited && <Row label={t.type} value={d.topology.types[node.type]} />}
        {node.audited && <Row label={t.layer} value={layer} />}
      </dl>
      {!node.audited && <p className="text-sm">{t.notAudited}</p>}
      {node.audited && detail.isLoading && <p>{t.loading}</p>}
      {node.audited && detail.isError && <p role="alert">{t.loadError}</p>}
      {detail.data && (
        <>
          <section>
            <h4 className="mb-1 text-sm font-semibold">{t.interfaces}</h4>
            {detail.data.interfaces.length === 0 ? (
              <p className="text-sm">{t.noInterfaces}</p>
            ) : (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr>
                    {Object.values(t.interfaceColumns).map((c) => (
                      <th key={c} className="pr-2 font-medium">
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {detail.data.interfaces.map((i) => (
                    <tr key={i.id} className="border-t border-border">
                      <td className="pr-2">{dash(i.nombre)}</td>
                      <td className="pr-2">{dash(i.estado_oper)}</td>
                      <td className="pr-2">{dash(i.speed)}</td>
                      <td className="pr-2">{dash(i.duplex)}</td>
                      <td className="pr-2">{dash(i.vlan)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
          <section>
            <h4 className="mb-1 text-sm font-semibold">{t.findings}</h4>
            {node.device_id != null && (
              <Link to={findingsHref(auditId, { device: node.device_id })} className="focus-ring mb-1 inline-block rounded text-sm underline">
                {t.viewFindings}
              </Link>
            )}
            {detail.data.findings.length === 0 && <p className="text-sm">{t.noFindings}</p>}
            {groupFindings(detail.data.findings).map((g) => (
              <div key={g.label} className="mb-2" data-testid={`findings-${g.label}`}>
                <h5 className="flex items-center gap-2 text-sm font-semibold">
                  <SeverityBadge value={badgeValue(g.label)} label={severityLabel(g.label, d, lang)} />
                  <span className="tabular-nums">({g.items.length})</span>
                </h5>
                <ul className="space-y-1">
                  {g.items.map((f) => (
                    <li key={f.id} className="text-sm">
                      <p>{f.hallazgo}</p>
                      {f.recomendacion && (
                        <p className="text-xs text-text-muted">
                          {t.recommendation}: {f.recomendacion}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </section>
        </>
      )}
    </>
  )
}

function LinkDetail({ link, nodes }: { link: TopoLink; nodes: TopoNode[] }) {
  const d = useT()
  const { lang } = useLang()
  const t = d.topology.detail
  const dash = (v: string | null | undefined) => dashOf(v, t.empty)
  const hostname = (id: string) => nodes.find((n) => n.id === id)?.hostname ?? id
  const ends = [
    { host: hostname(link.source), port: link.source_port, status: link.source_status },
    { host: hostname(link.target), port: link.target_port, status: link.target_status },
  ]
  return (
    <>
      <h3 className="text-base font-semibold">{t.link}</h3>
      {ends.map((e, i) => (
        <p key={i} className="text-sm">
          <span className="font-medium">{t.endpoint} {i + 1}:</span> {e.host} · {dash(e.port)} ·{' '}
          <span style={{ color: statusColor(e.status) }}>{t.status[e.status]}</span>
        </p>
      ))}
      <dl className="space-y-1">
        <Row label={t.medium} value={t.mediums[link.medium]} />
        <Row label={t.bundle} value={dash(link.bundle)} />
        <Row label={t.origin} value={dash(link.origin)} />
      </dl>
      <section>
        <h4 className="mb-1 text-sm font-semibold">{t.issues}</h4>
        {link.issues.length === 0 && <p className="text-sm">{t.noIssues}</p>}
        <ul className="space-y-1">
          {link.issues.map((i) => (
            <li key={`${i.finding_id}-${i.side}`} className="text-sm">
              <SeverityBadge value={badgeValue(i.criticidad)} label={severityLabel(i.criticidad, d, lang)} /> {i.texto}
            </li>
          ))}
        </ul>
      </section>
    </>
  )
}

export function DetailPanel({
  auditId,
  selection,
  nodes = [],
  onClose,
}: {
  auditId: number
  selection: Selection
  /** Nodos del mapa, para mostrar hostnames en los extremos de un enlace. */
  nodes?: TopoNode[]
  onClose?: () => void
}) {
  const t = useT().topology.detail
  if (!selection) return null
  return (
    <aside
      aria-label={t.title}
      data-export-hide
      className="absolute top-0 right-0 bottom-0 z-20 w-[360px] space-y-3 overflow-y-auto glass-strong p-3 text-text"
    >
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label={t.close}
          className="absolute top-2 right-2 focus-ring rounded px-2 text-lg leading-none hover:bg-white/10"
        >
          ×
        </button>
      )}
      {selection.kind === 'node' ? (
        <NodeDetail key={selection.node.id} auditId={auditId} node={selection.node} />
      ) : (
        <LinkDetail link={selection.link} nodes={nodes} />
      )}
    </aside>
  )
}
