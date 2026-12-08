import {
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  Panel,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  useViewport,
  type Edge,
  type Node,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useParams } from 'react-router'
import { useSavePositions, useSetLayer, useTopology, type Layer, type TopologyPositions } from '../api/hooks'
import type { components } from '../api/schema'
import { DetailPanel, type Selection } from '../components/topology/DetailPanel'
import { DeviceNode } from '../components/topology/DeviceNode'
import { IconDefs } from '../components/topology/icons/IconDefs'
import { computeExportFrame, exportPdf, exportPng, exportSvg } from '../components/topology/exportMap'
import { autoLayout } from '../components/topology/layout'
import { LayerMenu } from '../components/topology/LayerMenu'
import { LayerBands } from '../components/topology/LayerBands'
import { Legend } from '../components/topology/Legend'
import { LinkEdge } from '../components/topology/LinkEdge'
import { LinksTable } from '../components/topology/LinksTable'
import { useRovingToolbar } from '../components/topology/useRovingToolbar'
import { ViewSelector } from '../components/topology/ViewSelector'
import { loadMode, loadView, PORT_LABEL_MIN_ZOOM, saveMode, saveView, type TopologyMode, type ViewMode } from '../components/topology/viewStyles'
import { demoAsset, IS_DEMO } from '../demo/demo'
import { getLang, langQuery } from '../i18n/labels'
import { useT } from '../i18n/LanguageProvider'
import { ConfirmDialog } from '../ui/ConfirmDialog'

type Topology = components['schemas']['TopologyGraph']

const nodeTypes = { device: DeviceNode }
const edgeTypes = { link: LinkEdge }
const GRID = 200
const SAVE_DELAY_MS = 500
// Más margen arriba para que la barra de herramientas no tape la franja superior.
const FIT_OPTIONS = { padding: { top: '20%', right: '12%', bottom: '12%', left: '12%' }, duration: 250 } as const

/**
 * Las posiciones viven en un único estado, independiente de la vista:
 * cambiar de vista nunca mueve un equipo.
 */
function Canvas({ data, auditId }: { data: Topology; auditId: number }) {
  const t = useT()
  // Los callbacks memorizados leen el idioma vigente por ref, sin reconstruirse al cambiarlo.
  const tRef = useRef(t)
  useEffect(() => {
    tRef.current = t
  }, [t])
  const qc = useQueryClient()
  const [view, setView] = useState<ViewMode>(loadView)
  const [moved, setMoved] = useState<TopologyPositions>(() =>
    Object.fromEntries(data.nodes.flatMap((n) => (n.position ? [[n.id, n.position]] : []))),
  )
  const [hoveredEdge, setHoveredEdge] = useState<string | null>(null)
  // Dos indicadores independientes: el de carga solo lo limpia el efecto de carga, y el de reordenar solo relayout.
  const [loadBusy, setLoadBusy] = useState(false)
  const [relayoutCount, setRelayoutCount] = useState(0)
  const calculating = loadBusy || relayoutCount > 0
  const [error, setError] = useState<string | null>(null)
  const [menu, setMenu] = useState<{ x: number; y: number; nodeId: string } | null>(null)
  const [selected, setSelected] = useState<{ kind: 'node' | 'link'; id: string } | null>(null)
  const [exporting, setExporting] = useState(false)
  const flowRef = useRef<HTMLDivElement>(null)
  const toolbarRef = useRef<HTMLDivElement>(null)
  const roving = useRovingToolbar(toolbarRef)
  const { fitView, getNodes, getNodesBounds } = useReactFlow()
  // Zoom cuantizado: solo cambia al cruzar el umbral, así los enlaces no se redibujan en cada paso de zoom.
  const zoom = useViewport().zoom >= PORT_LABEL_MIN_ZOOM ? 1 : 0

  const movedRef = useRef(moved)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const save = useSavePositions(auditId)
  const saveRef = useRef(save.mutate)
  useEffect(() => {
    saveRef.current = save.mutate
  }, [save.mutate])
  const setLayer = useSetLayer(auditId)

  const applyPositions = useCallback((next: TopologyPositions) => {
    movedRef.current = next
    setMoved(next)
  }, [])

  // Un único temporizador compartido: cada cambio reinicia la espera de 500 ms.
  const flushSave = useCallback(() => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
    saveRef.current(movedRef.current, { onError: () => setError(tRef.current.topology.saveError) })
  }, [])
  const scheduleSave = useCallback(() => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(flushSave, SAVE_DELAY_MS)
  }, [flushSave])
  // Al desmontar se guarda lo pendiente: no se pierde ningún arrastre.
  useEffect(
    () => () => {
      if (timer.current) flushSave()
    },
    [flushSave],
  )

  // Guardas contra resultados tardíos: tras desmontar, o si otra petición de diseño empezó después.
  const mountedRef = useRef(true)
  const layoutReq = useRef(0)
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  // Reencuadra tras un diseño automático (nunca cuando todas las posiciones ya estaban guardadas).
  const fitViewRef = useRef(fitView)
  useEffect(() => {
    fitViewRef.current = fitView
  }, [fitView])
  const fitAfterLayout = useCallback(() => {
    requestAnimationFrame(() => {
      if (mountedRef.current) void fitViewRef.current(FIT_OPTIONS)
    })
  }, [])

  // Carga: si falta la posición de algún equipo se calcula el diseño y se conservan las guardadas.
  useEffect(() => {
    const missing = data.nodes.some((n) => !movedRef.current[n.id] && !n.position)
    if (!missing) {
      setLoadBusy(false)
      return
    }
    let cancelled = false
    const req = ++layoutReq.current
    setLoadBusy(true)
    autoLayout(data.nodes, data.links)
      .then((auto) => {
        if (cancelled || req !== layoutReq.current) return
        const merged: TopologyPositions = { ...auto }
        for (const n of data.nodes) {
          const saved = movedRef.current[n.id] ?? n.position
          if (saved) merged[n.id] = saved
        }
        applyPositions(merged)
        setError(null)
        scheduleSave()
        fitAfterLayout()
      })
      .catch(() => {
        if (!cancelled && req === layoutReq.current) setError(tRef.current.topology.layoutError)
      })
      .finally(() => {
        if (!cancelled) setLoadBusy(false)
      })
    return () => {
      cancelled = true
      setLoadBusy(false)
    }
  }, [data, applyPositions, scheduleSave, fitAfterLayout])

  const relayout = useCallback(
    async (topo: Topology) => {
      const req = ++layoutReq.current
      setRelayoutCount((c) => c + 1)
      try {
        const next = await autoLayout(topo.nodes, topo.links)
        if (!mountedRef.current || req !== layoutReq.current) return
        applyPositions(next)
        setError(null)
        scheduleSave()
        fitAfterLayout()
      } catch {
        if (mountedRef.current && req === layoutReq.current) setError(tRef.current.topology.layoutError)
      } finally {
        // Cada ejecución libera su propia reserva aunque su resultado ya no sea el vigente.
        if (mountedRef.current) setRelayoutCount((c) => c - 1)
      }
    },
    [applyPositions, scheduleSave, fitAfterLayout],
  )

  const closeMenu = useCallback(() => setMenu(null), [])

  const [confirmReorder, setConfirmReorder] = useState(false)
  const reorder = () => {
    setConfirmReorder(false)
    if (!calculating) void relayout(data)
  }

  const pickLayer = async (layer: Layer) => {
    const nodeId = menu?.nodeId
    setMenu(null)
    if (!nodeId || calculating) return
    try {
      // La mutación espera a que la consulta se vuelva a cargar antes de resolverse.
      await setLayer.mutateAsync({ nodeId, layer })
    } catch {
      setError(t.topology.layerMenu.error)
      return
    }
    if (view === 'layers') {
      const fresh = qc.getQueryData<Topology>(['topology', auditId])
      if (fresh) await relayout(fresh)
    }
  }

  const trackDrag = (dragged: Node[], persist: boolean) => {
    applyPositions({ ...movedRef.current, ...Object.fromEntries(dragged.map((d) => [d.id, d.position])) })
    if (persist) scheduleSave()
  }

  const positions = useMemo(() => {
    const cols = Math.max(1, Math.ceil(Math.sqrt(data.nodes.length)))
    return Object.fromEntries(
      data.nodes.map((n, i) => [
        n.id,
        moved[n.id] ?? n.position ?? { x: (i % cols) * GRID, y: Math.floor(i / cols) * GRID },
      ]),
    )
  }, [data, moved])

  const nodes: Node[] = useMemo(
    () =>
      data.nodes.map((n) => ({
        id: n.id,
        type: 'device',
        position: positions[n.id],
        data: { node: n, view, auditId },
      })),
    [data, positions, view, auditId],
  )
  const edges: Edge[] = useMemo(
    () =>
      data.links.map((l) => ({
        id: l.id,
        type: 'link',
        source: l.source,
        target: l.target,
        data: { link: l, view, zoom, hovered: hoveredEdge === l.id },
      })),
    [data, view, zoom, hoveredEdge],
  )
  const bandNodes = useMemo(
    () => data.nodes.map((n) => ({ layer: n.layer, x: positions[n.id].x, y: positions[n.id].y })),
    [data, positions],
  )

  // La selección se guarda por id y se resuelve contra los datos vigentes.
  const selection: Selection = useMemo(() => {
    if (!selected) return null
    if (selected.kind === 'node') {
      const node = data.nodes.find((n) => n.id === selected.id)
      return node ? { kind: 'node', node } : null
    }
    const link = data.links.find((l) => l.id === selected.id)
    return link ? { kind: 'link', link } : null
  }, [selected, data])
  const closePanel = useCallback(() => setSelected(null), [])
  useEffect(() => {
    if (!selected) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelected(null)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [selected])

  const runExport = async (fn: typeof exportPng, ext: string) => {
    const container = flowRef.current
    const viewportEl = container?.querySelector<HTMLElement>('.react-flow__viewport')
    if (!container || !viewportEl || exporting) return
    setExporting(true)
    setError(null)
    // Solo se marca el contenedor: oculta controles y barra, y fuerza colores claros sin tocar <html>.
    const host = container.parentElement ?? container
    host.classList.add('na-exporting')
    try {
      const frame = computeExportFrame(getNodesBounds(getNodes()))
      await fn(viewportEl, t.topology.exportFile(auditId, view, ext), frame)
    } catch {
      setError(t.topology.export.error)
    } finally {
      host.classList.remove('na-exporting')
      setExporting(false)
    }
  }

  const changeView = (v: ViewMode) => {
    setView(v)
    saveView(v)
  }

  return (
    <>
      <ConfirmDialog
        open={confirmReorder}
        title={t.topology.reorderTitle}
        body={t.topology.reorderConfirm}
        confirmLabel={t.topology.reorderAction}
        onConfirm={reorder}
        onCancel={() => setConfirmReorder(false)}
      />
      <div className="absolute bottom-2 left-2 z-10" data-export-hide>
        <Legend view={view} />
      </div>
      <div ref={flowRef} className="noc-frame absolute inset-0">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        nodesConnectable={false}
        nodesDraggable={!calculating}
        onNodeDrag={(_, __, dragged) => trackDrag(dragged, false)}
        onNodeDragStop={(_, __, dragged) => trackDrag(dragged, true)}
        onNodeContextMenu={(e, n) => {
          e.preventDefault()
          setMenu({ x: e.clientX, y: e.clientY, nodeId: n.id })
        }}
        onNodeClick={(_, n) => setSelected({ kind: 'node', id: n.id })}
        onEdgeClick={(_, e) => setSelected({ kind: 'link', id: e.id })}
        onPaneClick={() => {
          setMenu(null)
          setSelected(null)
        }}
        onEdgeMouseEnter={(_, e) => setHoveredEdge(e.id)}
        onEdgeMouseLeave={() => setHoveredEdge(null)}
        fitView
        minZoom={0.2}
        fitViewOptions={FIT_OPTIONS}
        proOptions={{ hideAttribution: true }}
      >
        {view === 'layers' && <LayerBands nodes={bandNodes} />}
        <Background
          variant={BackgroundVariant.Lines}
          gap={20}
          color="rgb(255 255 255 / .08)"
        />
        <Panel position="top-right" data-export-hide>
          <div
            ref={toolbarRef}
            role="toolbar"
            aria-label={t.topology.toolbarLabel}
            onFocus={roving.onFocus}
            onKeyDown={roving.onKeyDown}
            className="flex flex-wrap items-center justify-end gap-3"
          >
            <ViewSelector value={view} onChange={changeView} />
            <button
              type="button"
              onClick={() => !calculating && setConfirmReorder(true)}
              disabled={calculating}
              className="btn-secondary focus-ring disabled:opacity-50"
            >
              {t.topology.reorder}
            </button>
            <button type="button" onClick={() => void fitView(FIT_OPTIONS)} className="btn-secondary focus-ring">
              {t.topology.fit}
            </button>
            <details className="relative">
              <summary className="cursor-pointer btn-secondary focus-ring">{t.topology.export.menu}</summary>
              <div data-menu className="absolute top-full right-0 mt-1 flex w-36 flex-col glass-strong z-30 rounded-lg py-1 text-sm">
                {(
                  [
                    ['png', t.topology.export.png, exportPng],
                    ['svg', t.topology.export.svg, exportSvg],
                    ['pdf', t.topology.export.pdf, exportPdf],
                  ] as const
                ).map(([ext, label, fn]) => (
                  <button
                    key={ext}
                    type="button"
                    disabled={exporting}
                    onClick={(e) => {
                      e.currentTarget.closest('details')?.removeAttribute('open')
                      void runExport(fn, ext)
                    }}
                    className="focus-ring px-3 py-1 text-left hover:bg-white/10 disabled:opacity-50"
                  >
                    {label}
                  </button>
                ))}
                <a
                  href={
                    IS_DEMO
                      ? demoAsset(`demo-data/topologia-${auditId}-${getLang()}.vdx`)
                      : langQuery(`/api/audits/${auditId}/topology/export.vdx`)
                  }
                  download
                  className="focus-ring px-3 py-1 hover:bg-white/10"
                >
                  {t.topology.export.vdx}
                </a>
              </div>
            </details>
            {calculating && <span role="status" className="text-sm text-text-muted">{t.topology.calculating}</span>}
            {error && (
              <span role="alert" className="rounded bg-crit-alta/15 px-2 py-1 text-sm text-crit-alta">
                {error}
              </span>
            )}
          </div>
        </Panel>
        <Controls showInteractive={false} position="bottom-right" />
        <MiniMap pannable zoomable position="bottom-left" style={{ bottom: 56 }} />
      </ReactFlow>
      </div>
      <DetailPanel auditId={auditId} selection={selection} nodes={data.nodes} onClose={closePanel} />
      {menu && (
        <LayerMenu
          x={menu.x}
          y={menu.y}
          disabled={calculating}
          current={data.nodes.find((n) => n.id === menu.nodeId)?.layer ?? 'access'}
          onPick={(l) => void pickLayer(l)}
          onClose={closeMenu}
        />
      )}
    </>
  )
}

export function TopologyPage() {
  const t = useT()
  const { id } = useParams()
  const { data, isLoading, isError } = useTopology(Number(id))
  const [mode, setMode] = useState<TopologyMode>(loadMode)
  const changeMode = (m: TopologyMode) => {
    setMode(m)
    saveMode(m)
  }

  if (isLoading) return <p>{t.app.loading}</p>
  if (isError || !data) return <p role="alert">{t.topology.loadError}</p>

  return (
    <div className="flex h-[calc(100vh-16rem)] flex-col gap-2">
      <div role="group" aria-label={t.topology.mode.label} className="inline-flex self-start glass-panel overflow-hidden text-sm">
        {(['map', 'table'] as const).map((m) => (
          <button
            key={m}
            type="button"
            aria-pressed={mode === m}
            onClick={() => changeMode(m)}
            className={'focus-ring px-3 py-1 ' + (mode === m ? 'bg-accent text-btn-primary-text' : 'text-text hover:bg-white/10')}
          >
            {t.topology.mode[m]}
          </button>
        ))}
      </div>
      {mode === 'table' ? (
        <section className="min-h-0 flex-1 overflow-auto text-text">
          <LinksTable data={data} auditId={Number(id)} />
        </section>
      ) : (
        <section className="relative min-h-0 flex-1 glass-panel text-text">
          {/* Degradados compartidos por todos los íconos: se definen una sola vez por página. */}
          <svg width={0} height={0} style={{ position: 'absolute' }} aria-hidden="true">
            <IconDefs />
          </svg>
          {data.links.length === 0 && (
            <p className="absolute top-12 left-1/2 z-10 -translate-x-1/2 rounded bg-crit-media/15 px-3 py-1 text-sm text-crit-media">
              {t.topology.noLinks}
            </p>
          )}
          <ReactFlowProvider>
            <Canvas key={id} data={data} auditId={Number(id)} />
          </ReactFlowProvider>
        </section>
      )}
    </div>
  )
}
