import { ApiError } from './client'

/** Reintenta una sola vez y solo ante errores de red o 5xx; un 4xx no se reintenta. */
export function shouldRetry(failureCount: number, error: unknown): boolean {
  if (error instanceof ApiError && error.status < 500) return false
  return failureCount < 1
}
