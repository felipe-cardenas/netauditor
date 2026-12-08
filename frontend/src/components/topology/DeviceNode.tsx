import { Handle, Position, type NodeProps } from '@xyflow/react'
import type { ReactElement } from 'react'
import { Link } from 'react-router'
import type { components } from '../../api/schema'
import { valueLabel } from '../../i18n/labels'
import { useLang, useT } from '../../i18n/LanguageProvider'
import { ApIcon } from './icons/ApIcon'
import { FirewallIcon } from './icons/FirewallIcon'
import { RouterIcon } from './icons/RouterIcon'
import { SwitchL2Icon } from './icons/SwitchL2Icon'
import { SwitchL3Icon } from './icons/SwitchL3Icon'
import { UnknownIcon } from './icons/UnknownIcon'
import { WlcIcon } from './icons/WlcIcon'
import { findingsHref } from '../../pages/findings/useFindingsParams'
import { critColor } from '../../ui/colors'
import { riskBadge, type ViewMode } from './viewStyles'

type TopoNode = components['schemas']['TopoNode']

export interface DeviceNodeData extends Record<string, unknown> {
  node: TopoNode
  view: ViewMode
  auditId: number
}

const ICONS: Record<TopoNode['type'], () => ReactElement> = {
  router: () => <RouterIcon />,
  switch_l2: () => <SwitchL2Icon />,
  switch_l3: () => <SwitchL3Icon />,
  firewall: () => <FirewallIcon />,
  wlc: () => <WlcIcon />,
  ap: () => <ApIcon />,
  unknown: () => <UnknownIcon />,
}

// Los manejadores se ubican en el centro del ícono para que el enlace sea una recta entre centros.
const centerHandle = { left: '50%', top: '50%', width: 1, height: 1, minWidth: 0, minHeight: 0, opacity: 0, border: 0 }

export function DeviceNode({ data }: NodeProps) {
  const { node, view, auditId } = data as DeviceNodeData
  const t = useT()
  const { lang } = useLang()
  const typeLabel = t.topology.types[node.type]
  const risk = view === 'audit' && node.audited ? riskBadge(node.findings) : null
  const halo = risk?.criticidad === 'Alta'
  return (
    <div
      aria-label={`${node.hostname} (${typeLabel})`}
      className="flex w-[120px] flex-col items-center text-text"
      style={{ opacity: node.audited ? 1 : 0.75 }}
    >
      <div className="relative" style={{ width: 58, height: 40 }}>
        {halo && (
          <svg
            data-testid="halo"
            width={64}
            height={64}
            viewBox="-32 -32 64 64"
            aria-hidden="true"
            className="pointer-events-none absolute"
            style={{ left: 29 - 32, top: 20 - 32 }}
          >
            <circle r={31} fill="#e02020" opacity={0.12} />
            <circle r={31} fill="none" stroke="#e02020" strokeWidth={1.2} strokeDasharray="3 3" />
          </svg>
        )}
        {ICONS[node.type]()}
        <Handle type="source" position={Position.Top} isConnectable={false} style={centerHandle} />
        <Handle type="target" position={Position.Top} isConnectable={false} style={centerHandle} />
        {risk && (
          <Link
            to={findingsHref(auditId, { device: node.device_id ?? undefined, criticidad: risk.criticidad })}
            aria-label={t.topology.riskBadge(risk.count, valueLabel('criticidad', risk.criticidad, lang))}
            className="nodrag nopan focus-ring absolute -top-3 left-11 flex h-6 min-w-6 items-center justify-center gap-1 rounded-full border border-border-strong bg-surface-raised px-1.5 text-[11px] font-semibold text-text tabular-nums"
            onClick={(e) => e.stopPropagation()}
          >
            <span aria-hidden="true" className="h-2 w-2 rounded-full" style={{ background: critColor(risk.criticidad) }} />
            {risk.count}
          </Link>
        )}
      </div>
      <div className="mt-0.5 text-center text-[13px] font-medium leading-tight">{node.hostname}</div>
      {view !== 'audit' && (
        <>
          <div className="text-center text-[11px] leading-tight text-text-muted">{node.model}</div>
          {node.platform && <div className="text-center text-[11px] leading-tight text-text-muted">{node.platform}</div>}
        </>
      )}
    </div>
  )
}
