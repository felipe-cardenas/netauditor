import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { withLang } from '../i18n/labels'
import { ApiError, api, type components } from './client'
import type { paths } from './schema'

export type JobState = components['schemas']['JobState']
export type Layer = components['schemas']['LayerIn']['layer']
export type TopologyPositions = Record<string, { x: number; y: number }>

const TERMINAL: ReadonlyArray<JobState['status']> = ['done', 'error', 'cancelled']
export const isTerminal = (s: JobState['status']) => TERMINAL.includes(s)

export function useAudits() {
  return useQuery({
    queryKey: ['audits'],
    queryFn: async () => {
      const { data, response } = await api.GET('/api/audits')
      if (!data) throw new ApiError(response.status)
      return data
    },
  })
}

export function useAudit(id: number, enabled = true) {
  return useQuery({
    enabled,
    queryKey: ['audit', id],
    queryFn: async () => {
      const { data, response } = await api.GET('/api/audits/{audit_id}', { params: { path: { audit_id: id } } })
      if (!data) throw new ApiError(response.status)
      return data
    },
  })
}

export function useDeleteAudit() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: number) => {
      const { response } = await api.DELETE('/api/audits/{audit_id}', { params: { path: { audit_id: id } } })
      if (!response.ok) throw new ApiError(response.status)
    },
    onSuccess: (_d, id) => {
      qc.removeQueries({ queryKey: ['audit', id] })
      return qc.invalidateQueries({ queryKey: ['audits'] })
    },
  })
}

export function useCreateAudit() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (form: FormData): Promise<{ job_id: string }> => {
      // multipart: el navegador fija el Content-Type con el boundary; el cuerpo se envía tal cual.
      const res = await globalThis.fetch(withLang(new Request(`${window.location.origin}/api/audits`, { method: 'POST', body: form })))
      if (!res.ok) throw new ApiError(res.status)
      return (await res.json()) as { job_id: string }
    },
    onSuccess: () => Promise.all([qc.invalidateQueries({ queryKey: ['audits'] }), qc.invalidateQueries({ queryKey: ['clients'] })]),
  })
}

export type ClientOut = components['schemas']['ClientOut']
export type AuditPatch = components['schemas']['AuditPatch']

export function useClients() {
  return useQuery({
    queryKey: ['clients'],
    queryFn: async () => {
      const { data, response } = await api.GET('/api/clients')
      if (!data) throw new ApiError(response.status)
      return data
    },
  })
}

export function useCreateClient() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (nombre: string) => {
      const { data, response } = await api.POST('/api/clients', { body: { nombre } })
      if (!data) throw new ApiError(response.status)
      return data
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['clients'] }),
  })
}

/** Renombra un cliente; 409 si ya existe otro con ese nombre. Refresca clientes y auditorías (muestran el nombre). */
export function useRenameClient() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (v: { id: number; nombre: string }) => {
      const { data, response } = await api.PATCH('/api/clients/{client_id}', {
        params: { path: { client_id: v.id } },
        body: { nombre: v.nombre },
      })
      if (!data) throw new ApiError(response.status)
      return data
    },
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: ['clients'] }),
        qc.invalidateQueries({ queryKey: ['audits'] }),
        qc.invalidateQueries({ queryKey: ['audit'] }),
      ]),
  })
}

export function usePatchAudit() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (v: { id: number; body: AuditPatch }) => {
      const { data, response } = await api.PATCH('/api/audits/{audit_id}', {
        params: { path: { audit_id: v.id } },
        body: v.body,
      })
      if (!data) throw new ApiError(response.status)
      return data
    },
    onSuccess: (_d, v) =>
      Promise.all([
        qc.invalidateQueries({ queryKey: ['clients'] }),
        qc.invalidateQueries({ queryKey: ['audits'] }),
        qc.invalidateQueries({ queryKey: ['audit', v.id] }),
      ]),
  })
}

function jobSocketUrl(jobId: string): string {
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
  return `${proto}//${window.location.host}/api/jobs/${encodeURIComponent(jobId)}/ws`
}

/** Sigue un job por WebSocket; si falla antes de un estado terminal, sondea cada 1 s. */
export function useJob(jobId: string | null): JobState | null {
  const [state, setState] = useState<{ jobId: string; job: JobState } | null>(null)
  const terminal = useRef(false)

  useEffect(() => {
    if (!jobId) return
    terminal.current = false
    let ws: WebSocket | null = null
    let timer: ReturnType<typeof setInterval> | null = null
    let disposed = false

    const apply = (s: JobState) => {
      if (disposed) return
      setState({ jobId, job: s })
      if (isTerminal(s.status)) {
        terminal.current = true
        if (timer) clearInterval(timer)
        timer = null
      }
    }

    const startPolling = () => {
      if (timer || terminal.current || disposed) return
      const tick = async () => {
        try {
          const { data } = await api.GET('/api/jobs/{job_id}', { params: { path: { job_id: jobId } } })
          if (data) apply(data)
        } catch {
          /* se reintenta en el siguiente ciclo */
        }
      }
      void tick()
      timer = setInterval(() => void tick(), 1000)
    }

    try {
      ws = new WebSocket(jobSocketUrl(jobId))
      ws.onmessage = (ev) => {
        try {
          apply(JSON.parse(String(ev.data)) as JobState)
        } catch {
          /* mensaje ilegible: se ignora */
        }
      }
      ws.onerror = startPolling
      ws.onclose = () => {
        if (!terminal.current) startPolling()
      }
    } catch {
      startPolling()
    }

    return () => {
      disposed = true
      if (timer) clearInterval(timer)
      if (ws) {
        ws.onmessage = ws.onerror = ws.onclose = null
        ws.close()
      }
    }
  }, [jobId])

  // El estado va asociado a su jobId: al cambiar de job nunca se ve el estado del anterior.
  return jobId && state?.jobId === jobId ? state.job : null
}

export function useTopology(auditId: number) {
  return useQuery({
    queryKey: ['topology', auditId],
    queryFn: async () => {
      const { data, response } = await api.GET('/api/audits/{audit_id}/topology', {
        params: { path: { audit_id: auditId } },
      })
      if (!data) throw new ApiError(response.status)
      return data
    },
  })
}

export function useSavePositions(auditId: number) {
  return useMutation({
    mutationFn: async (positions: TopologyPositions) => {
      const { response } = await api.PUT('/api/audits/{audit_id}/topology/positions', {
        params: { path: { audit_id: auditId } },
        body: { positions },
      })
      if (!response.ok) throw new ApiError(response.status)
    },
  })
}

export function useSetLayer(auditId: number) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (v: { nodeId: string; layer: Layer }) => {
      const { response } = await api.PUT('/api/audits/{audit_id}/topology/layers/{node_id}', {
        params: { path: { audit_id: auditId, node_id: v.nodeId } },
        body: { layer: v.layer },
      })
      if (!response.ok) throw new ApiError(response.status)
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['topology', auditId] }),
  })
}

export function useDeviceDetail(auditId: number, deviceId: number | null) {
  return useQuery({
    queryKey: ['device', auditId, deviceId],
    enabled: deviceId !== null,
    queryFn: async () => {
      const { data, response } = await api.GET('/api/audits/{audit_id}/devices/{device_id}', {
        params: { path: { audit_id: auditId, device_id: deviceId as number } },
      })
      if (!data) throw new ApiError(response.status)
      return data
    },
  })
}

export type EvidenceMode = 'contexto' | 'completo'

export function useEvidence(auditId: number, findingId: number, modo: EvidenceMode) {
  return useQuery({
    queryKey: ['evidence', auditId, findingId, modo],
    retry: false,
    // Conserva el resultado previo solo al alternar modo del mismo hallazgo.
    placeholderData: (prev, prevQuery) =>
      prevQuery && prevQuery.queryKey[1] === auditId && prevQuery.queryKey[2] === findingId ? prev : undefined,
    queryFn: async () => {
      const { data, response } = await api.GET('/api/audits/{audit_id}/findings/{finding_id}/evidence', {
        params: { path: { audit_id: auditId, finding_id: findingId }, query: { modo } },
      })
      if (!data) throw new ApiError(response.status)
      return data
    },
  })
}

export type XlsxRequest = components['schemas']['XlsxRequest']

/** Pide el xlsx al backend y devuelve el blob. */
export async function fetchXlsx(body: XlsxRequest): Promise<Blob> {
  const { data, response } = await api.POST('/api/xlsx', { body, parseAs: 'blob' })
  if (!data) throw new ApiError(response.status)
  return data as Blob
}

export function useSummary(auditId: number) {
  return useQuery({
    queryKey: ['summary', auditId],
    queryFn: async () => {
      const { data, response } = await api.GET('/api/audits/{audit_id}/summary', {
        params: { path: { audit_id: auditId } },
      })
      if (!data) throw new ApiError(response.status)
      return data
    },
  })
}

export type FindingEstadoFilter = NonNullable<NonNullable<paths['/api/audits/{audit_id}/findings']['get']['parameters']['query']>['estado']>

export interface FindingsFilter {
  criticidad?: string
  categoria?: string
  device_id?: number
  estado?: FindingEstadoFilter
}

export function useFindings(auditId: number, filter: FindingsFilter, enabled = true) {
  return useQuery({
    queryKey: ['findings', auditId, filter.criticidad ?? null, filter.categoria ?? null, filter.device_id ?? null, filter.estado ?? null],
    enabled,
    // Al cambiar de filtro en la misma auditoría se conserva la lista previa mientras carga (la página no se desmonta).
    placeholderData: (prev, prevQuery) => (prevQuery && prevQuery.queryKey[1] === auditId ? prev : undefined),
    queryFn: async () => {
      const { data, response } = await api.GET('/api/audits/{audit_id}/findings', {
        params: { path: { audit_id: auditId }, query: { ...filter } },
      })
      if (!data) throw new ApiError(response.status)
      return data
    },
  })
}

export type TriageUpdate = components['schemas']['TriageUpdate']
export type TriageEstado = TriageUpdate['estado']

/** Cambia el estado de triage de uno o varios hallazgos; `abierto` borra el estado (Revertir/Reabrir). */
/** Máximo de ids por petición de triage (el backend responde 422 por encima). */
export const TRIAGE_BATCH_MAX = 1000

export function useSetTriage(auditId: number) {
  const qc = useQueryClient()
  return useMutation({
    // Más de TRIAGE_BATCH_MAX ids se envían en lotes sucesivos; `updated` suma todos.
    mutationFn: async (body: TriageUpdate) => {
      let updated = 0
      for (let i = 0; i < body.finding_ids.length; i += TRIAGE_BATCH_MAX) {
        const { data, response } = await api.PUT('/api/audits/{audit_id}/triage', {
          params: { path: { audit_id: auditId } },
          body: { ...body, finding_ids: body.finding_ids.slice(i, i + TRIAGE_BATCH_MAX) },
        })
        if (!data) throw new ApiError(response.status)
        updated += data.updated
      }
      return { updated }
    },
    // También tras un fallo parcial: los lotes ya aplicados deben verse.
    onSettled: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: ['findings', auditId] }),
        qc.invalidateQueries({ queryKey: ['summary', auditId] }),
        qc.invalidateQueries({ queryKey: ['audit', auditId] }),
        qc.invalidateQueries({ queryKey: ['topology', auditId] }),
        qc.invalidateQueries({ queryKey: ['dashboard'] }),
      ]),
  })
}

export function useCoverage(auditId: number) {
  return useQuery({
    queryKey: ['coverage', auditId],
    queryFn: async () => {
      const { data, response } = await api.GET('/api/audits/{audit_id}/coverage', {
        params: { path: { audit_id: auditId } },
      })
      if (!data) throw new ApiError(response.status)
      return data
    },
  })
}

export function useDevices(auditId: number) {
  return useQuery({
    queryKey: ['devices', auditId],
    queryFn: async () => {
      const { data, response } = await api.GET('/api/audits/{audit_id}/devices', {
        params: { path: { audit_id: auditId } },
      })
      if (!data) throw new ApiError(response.status)
      return data
    },
  })
}

export async function fetchEvidenceContext(qc: QueryClient, auditId: number, findingId: number) {
  return qc.fetchQuery({
    queryKey: ['evidence', auditId, findingId, 'contexto'],
    staleTime: Infinity,
    queryFn: async () => {
      const { data, response } = await api.GET('/api/audits/{audit_id}/findings/{finding_id}/evidence', {
        params: { path: { audit_id: auditId, finding_id: findingId }, query: { modo: 'contexto' } },
      })
      if (!data) throw new ApiError(response.status)
      return data
    },
  })
}

export function useCompare(a: number | null, b: number | null) {
  const enabled = a !== null && b !== null && a !== b
  return useQuery({
    queryKey: ['compare', a, b],
    enabled,
    retry: false,
    queryFn: async () => {
      const { data, response } = await api.GET('/api/compare', { params: { query: { a: a as number, b: b as number } } })
      if (!data) throw new ApiError(response.status)
      return data
    },
  })
}

export type ExportFormat = 'json' | 'xlsx' | 'md' | 'zip'

/** Pide la exportación al backend; devuelve el blob y el nombre de archivo de Content-Disposition (si lo hay). */
export async function fetchExport(
  auditId: number,
  fmt: ExportFormat,
  anonymize: boolean,
): Promise<{ blob: Blob; filename: string | null }> {
  const { data, response } = await api.GET('/api/audits/{audit_id}/export/{fmt}', {
    params: { path: { audit_id: auditId, fmt }, query: { anonymize } },
    parseAs: 'blob',
  })
  if (!data) throw new ApiError(response.status)
  const cd = response.headers.get('content-disposition') ?? ''
  const m = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(cd)
  return { blob: data as Blob, filename: m ? decodeURIComponent(m[1].trim()) : null }
}

/** Descarga el xlsx de la comparación como blob. */
export async function fetchCompareXlsx(a: number, b: number): Promise<Blob> {
  const { data, response } = await api.GET('/api/compare/export.xlsx', {
    params: { query: { a, b } },
    parseAs: 'blob',
  })
  if (!data) throw new ApiError(response.status)
  return data as Blob
}

// ---- Configuración de auditoría y reglas ----

export type AuditProfile = components['schemas']['AuditProfile']
export type ModuleCommands = Record<string, string[]>

export interface RuleCondition {
  tipo?: string
  comando?: string
  patron?: string
  section?: string
  field?: string
  field_a?: string
  field_b?: string
  operator?: string
  value?: string
  threshold?: number
}

export interface Rule {
  id: string
  enabled?: boolean
  categoria: string
  subcategoria?: string
  criticidad: string
  descripcion: string
  impacto?: string
  recomendacion?: string
  confianza?: string
  requiere_validacion_manual?: boolean
  motivo_validacion?: string
  condicion: RuleCondition
  /** 'package' o 'user' (origen en el motor de reglas). */
  _origin?: string
  /** true si una regla incluida fue modificada por el usuario. */
  modified?: boolean
}

/** Texto de error del backend (`detail`) o, si no hay, el código HTTP. */
function detailOf(error: unknown, status: number): string {
  const d = (error as { detail?: unknown } | undefined)?.detail
  return typeof d === 'string' ? d : `HTTP ${status}`
}

export function useAuditProfile() {
  return useQuery({
    queryKey: ['audit-profile'],
    queryFn: async () => {
      const { data, response } = await api.GET('/api/config/audit-profile')
      if (!data) throw new ApiError(response.status)
      return data
    },
  })
}

export function useModuleCommands() {
  return useQuery({
    queryKey: ['module-commands'],
    queryFn: async (): Promise<ModuleCommands> => {
      const { data, response } = await api.GET('/api/config/module-commands')
      if (!data) throw new ApiError(response.status)
      return data
    },
  })
}

export function useSaveProfile() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (profile: AuditProfile) => {
      const { data, response, error } = await api.PUT('/api/config/audit-profile', { body: profile })
      if (!data) throw new ApiError(response.status, detailOf(error, response.status))
      return data
    },
    onSuccess: (data) => qc.setQueryData(['audit-profile'], data),
  })
}

export function useResetProfile() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async () => {
      const { data, response } = await api.POST('/api/config/audit-profile/reset')
      if (!data) throw new ApiError(response.status)
      return data
    },
    onSuccess: (data) => qc.setQueryData(['audit-profile'], data),
  })
}

export function useRules() {
  return useQuery({
    queryKey: ['rules'],
    queryFn: async () => {
      const { data, response } = await api.GET('/api/rules')
      if (!data) throw new ApiError(response.status)
      return data as unknown as Rule[]
    },
  })
}

export function useSetRulesEnabled() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (v: { ids: string[]; enabled: boolean }) => {
      const { response, error } = await api.POST('/api/rules/enabled', { body: v })
      if (!response.ok) throw new ApiError(response.status, detailOf(error, response.status))
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['rules'] }),
  })
}

export function useResetRules() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async () => {
      const { response } = await api.POST('/api/rules/reset')
      if (!response.ok) throw new ApiError(response.status)
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['rules'] }),
  })
}

/** Alta (isNew) o edición de una regla; los errores 409/422 llevan el detalle del backend. */
export function useSaveRule() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (v: { rule: Rule; isNew: boolean }) => {
      const body = v.rule as unknown as Record<string, unknown>
      const { response, error } = v.isNew
        ? await api.POST('/api/rules', { body })
        : await api.PUT('/api/rules/{rule_id}', { params: { path: { rule_id: v.rule.id } }, body })
      if (!response.ok) throw new ApiError(response.status, detailOf(error, response.status))
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['rules'] }),
  })
}

export async function fetchNextRuleId(categoria: string): Promise<string> {
  const { data, response } = await api.GET('/api/rules/next-id', { params: { query: { categoria } } })
  if (!data) throw new ApiError(response.status)
  return data.id
}

export async function validatePattern(pattern: string): Promise<{ valid: boolean; error: string | null }> {
  const { data, response } = await api.POST('/api/rules/validate-pattern', { body: { pattern } })
  if (!data) throw new ApiError(response.status)
  return { valid: data.valid, error: data.error ?? null }
}

export async function fetchRulesTemplate(): Promise<Blob> {
  const { data, response } = await api.GET('/api/rules/template.xlsx', { parseAs: 'blob' })
  if (!data) throw new ApiError(response.status)
  return data as Blob
}

export function useImportRules() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (file: File): Promise<{ count: number; errors: string[] }> => {
      const form = new FormData()
      form.append('file', file)
      const res = await globalThis.fetch(withLang(new Request(`${window.location.origin}/api/rules/import`, { method: 'POST', body: form })))
      if (!res.ok) {
        const err = (await res.json().catch(() => undefined)) as unknown
        throw new ApiError(res.status, detailOf(err, res.status))
      }
      return (await res.json()) as { count: number; errors: string[] }
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['rules'] }),
  })
}

export function useDashboard() {
  return useQuery({
    queryKey: ['dashboard'],
    queryFn: async () => {
      const { data, response } = await api.GET('/api/dashboard')
      if (!data) throw new ApiError(response.status)
      return data
    },
  })
}
