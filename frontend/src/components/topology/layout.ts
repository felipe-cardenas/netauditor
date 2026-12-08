import type { components } from '../../api/schema'

type TopoNode = components['schemas']['TopoNode']
type TopoLink = components['schemas']['TopoLink']
export type Positions = Record<string, { x: number; y: number }>

export const NODE_W = 120
export const NODE_H = 80

const PARTITION: Record<TopoNode['layer'], number> = { perimeter: 0, wan: 1, core: 2, distribution: 3, access: 4 }

/** Calcula posiciones con ELK (layered, hacia abajo). El módulo se carga bajo demanda. */
export async function autoLayout(nodes: TopoNode[], links: TopoLink[]): Promise<Positions> {
  if (nodes.length === 0) return {}
  const { default: ELK } = await import('elkjs/lib/elk.bundled.js')
  const ids = new Set(nodes.map((n) => n.id))
  const graph = {
    id: 'root',
    layoutOptions: {
      'elk.algorithm': 'layered',
      'elk.direction': 'DOWN',
      'elk.spacing.nodeNode': '60',
      'elk.layered.spacing.nodeNodeBetweenLayers': '90',
      'elk.partitioning.activate': 'true',
      // Sin esto ELK diseña cada componente aislado por separado e ignora las particiones entre ellos.
      'elk.separateConnectedComponents': 'false',
    },
    children: nodes.map((n) => ({
      id: n.id,
      width: NODE_W,
      height: NODE_H,
      layoutOptions: { 'elk.partitioning.partition': String(PARTITION[n.layer]) },
    })),
    edges: links
      .filter((l) => ids.has(l.source) && ids.has(l.target) && l.source !== l.target)
      .map((l) => ({ id: l.id, sources: [l.source], targets: [l.target] })),
  }
  const res = await new ELK().layout(graph)
  return Object.fromEntries((res.children ?? []).map((c) => [c.id, { x: c.x ?? 0, y: c.y ?? 0 }]))
}
