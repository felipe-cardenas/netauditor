import { useEffect, useMemo, useRef, useState } from 'react'
import { useT } from '../../i18n/LanguageProvider'
import { LEVELS } from '../../i18n/rules'
import { SeverityBadge } from '../../ui/SeverityBadge'
import { TriageBadge } from '../../ui/TriageBadge'
import type { useFindings } from '../../api/hooks'

type Finding = NonNullable<ReturnType<typeof useFindings>['data']>[number]

interface Group {
  regla_id: string
  criticidad: string
  titulo: string
  findings: Finding[]
  devices: number
}

const rank = (c: string) => {
  const i = (LEVELS as readonly string[]).indexOf(c)
  return i === -1 ? LEVELS.length : i
}

/** Agrupa por regla; orden: severidad (Alta, Media, Baja) y luego regla_id. */
export function groupByRule(findings: Finding[]): Group[] {
  const map = new Map<string, Group & { hosts: Set<string> }>()
  for (const f of findings) {
    let g = map.get(f.regla_id)
    if (!g) {
      g = { regla_id: f.regla_id, criticidad: f.criticidad, titulo: f.hallazgo, findings: [], devices: 0, hosts: new Set() }
      map.set(f.regla_id, g)
    }
    if (rank(f.criticidad) < rank(g.criticidad)) g.criticidad = f.criticidad
    g.findings.push(f)
    g.hosts.add(f.hostname)
  }
  return [...map.values()]
    .map(({ hosts, ...g }) => ({ ...g, devices: hosts.size }))
    .sort((a, b) => rank(a.criticidad) - rank(b.criticidad) || a.regla_id.localeCompare(b.regla_id, undefined, { numeric: true }))
}

/** Casilla de grupo: marcada si están todos, indeterminada si solo algunos. */
function GroupCheckbox({ ids, selected, label, onToggle }: { ids: number[]; selected: ReadonlySet<number>; label: string; onToggle: (ids: number[], on: boolean) => void }) {
  const ref = useRef<HTMLInputElement>(null)
  const n = ids.filter((id) => selected.has(id)).length
  const all = n === ids.length && n > 0
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = n > 0 && !all
  }, [n, all])
  return <input ref={ref} type="checkbox" aria-label={label} checked={all} onChange={() => onToggle(ids, !all)} className="focus-ring ml-3 shrink-0" />
}

export interface FindingGroupsProps {
  findings: Finding[]
  /** Regla que se muestra siempre expandida (p. ej. la del filtro `regla`). */
  forceOpen?: string
  onOpen: (f: Finding) => void
  selected: ReadonlySet<number>
  onToggleMany: (ids: number[], on: boolean) => void
}

export function FindingGroups({ findings, forceOpen, onOpen, selected, onToggleMany }: FindingGroupsProps) {
  const t = useT().findings
  const groups = useMemo(() => groupByRule(findings), [findings])
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set())
  const toggle = (id: string) =>
    setOpen((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  return (
    <ul className="glass-panel divide-y divide-border">
      {groups.map((g) => {
        const expanded = open.has(g.regla_id) || forceOpen === g.regla_id
        const panelId = `grp-${g.regla_id}`
        return (
          <li key={g.regla_id}>
            <div className="flex items-center">
              <GroupCheckbox ids={g.findings.map((f) => f.id)} selected={selected} label={t.selectGroup(g.regla_id)} onToggle={onToggleMany} />
              <button
                type="button"
                aria-expanded={expanded}
                aria-controls={panelId}
                onClick={() => toggle(g.regla_id)}
                className="focus-ring flex min-h-8 min-w-0 flex-1 items-center gap-3 px-3 py-1.5 text-left text-sm"
              >
                <span aria-hidden="true" className="w-3 text-text-muted">{expanded ? '▾' : '▸'}</span>
                <SeverityBadge value={g.criticidad} />
                <span className="font-mono text-xs">{g.regla_id}</span>
                <span className="flex-1 truncate">{g.titulo}</span>
                <span className="tabular-nums text-text-muted">{t.group.summary(g.devices, g.findings.length)}</span>
              </button>
            </div>
            {expanded && (
              <ul id={panelId} className="border-t border-border bg-bg/40">
                {g.findings.map((f) => (
                  <li key={f.id}>
                    <button
                      type="button"
                      onClick={() => onOpen(f)}
                      className="focus-ring flex min-h-8 w-full items-center gap-3 py-1 pr-3 pl-10 text-left text-sm"
                    >
                      <span className="w-56 shrink-0 truncate font-mono text-xs">
                        <span>{f.hostname}</span>
                        {f.objeto !== '' && <span className="text-text-muted">{` · ${f.objeto}`}</span>}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-text-muted">{f.hallazgo}</span>
                      <TriageBadge estado={f.estado} heredado={f.heredado} origen={f.origen_audit_nombre} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </li>
        )
      })}
    </ul>
  )
}
