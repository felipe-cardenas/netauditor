import { describe, expect, it } from 'vitest'
import type { components } from '../../../api/schema'
import { autoLayout } from '../layout'

type TopoNode = components['schemas']['TopoNode']
type TopoLink = components['schemas']['TopoLink']

const mk = (id: string, layer: TopoNode['layer']): TopoNode => ({
  id,
  hostname: id,
  type: 'switch_l3',
  model: '',
  platform: '',
  layer,
  layer_overridden: false,
  audited: true,
  device_id: null,
  findings: {},
  position: null,
})
const lk = (id: string, source: string, target: string): TopoLink => ({
  id,
  source,
  target,
  source_port: 'Gi0/1',
  target_port: 'Gi0/2',
  source_status: 'up',
  target_status: 'up',
  medium: 'copper',
  bundle: null,
  origin: 'cdp',
  issues: [],
})

describe('autoLayout', () => {
  const nodes = [mk('fw', 'perimeter'), mk('core', 'core'), mk('dist', 'distribution'), mk('acc', 'access')]
  const links = [lk('1', 'fw', 'core'), lk('2', 'core', 'dist'), lk('3', 'dist', 'acc')]

  it('autoLayout returns a position for every node', async () => {
    const pos = await autoLayout(nodes, links)
    expect(Object.keys(pos).sort()).toEqual(['acc', 'core', 'dist', 'fw'])
    for (const p of Object.values(pos)) {
      expect(Number.isFinite(p.x)).toBe(true)
      expect(Number.isFinite(p.y)).toBe(true)
    }
  })

  it('autoLayout puts perimeter nodes above access nodes', async () => {
    const pos = await autoLayout(nodes, links)
    expect(pos.fw.y).toBeLessThan(pos.acc.y)
    expect(pos.fw.y).toBeLessThan(pos.core.y)
    expect(pos.core.y).toBeLessThan(pos.dist.y)
    expect(pos.dist.y).toBeLessThan(pos.acc.y)
  })

  it('keeps layer order even when links go against it, and ignores dangling links', async () => {
    const pos = await autoLayout(nodes, [lk('1', 'acc', 'fw'), lk('2', 'fw', 'ghost')])
    expect(pos.fw.y).toBeLessThan(pos.acc.y)
  })

  it('orders layers even for nodes with no links at all', async () => {
    const pos = await autoLayout([mk('a', 'access'), mk('b', 'perimeter'), mk('c', 'core')], [])
    expect(pos.b.y).toBeLessThan(pos.c.y)
    expect(pos.c.y).toBeLessThan(pos.a.y)
  })

  it('returns empty for no nodes', async () => {
    expect(await autoLayout([], [])).toEqual({})
  })

  it('100 nodes layout under 1500 ms', async () => {
    const layers: TopoNode['layer'][] = ['perimeter', 'wan', 'core', 'distribution', 'access']
    const ns = Array.from({ length: 100 }, (_, i) => mk(`n${i}`, layers[Math.min(4, Math.floor(i / 20))]))
    const ls: TopoLink[] = []
    for (let i = 1; i < 100; i++) ls.push(lk(`a${i}`, `n${Math.floor(i / 2)}`, `n${i}`))
    for (let i = 0; ls.length < 150; i++) ls.push(lk(`b${i}`, `n${(i * 7) % 100}`, `n${(i * 13 + 5) % 100}`))
    await autoLayout(ns.slice(0, 3), []) // calienta la carga diferida del módulo
    const t0 = performance.now()
    const pos = await autoLayout(ns, ls)
    const ms = performance.now() - t0
    expect(Object.keys(pos)).toHaveLength(100)
    expect(ms).toBeLessThan(1500)
  })
})
