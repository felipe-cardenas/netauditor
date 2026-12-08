import createClient from 'openapi-fetch'
import { withLang } from '../i18n/labels'
import type { paths } from './schema'

// fetch se resuelve en cada llamada (no al crear el cliente) para poder simularlo en tests.
// Las rutas son relativas al origen: sirve igual tras el proxy de Vite y servido por el backend.
export const api = createClient<paths>({
  baseUrl: window.location.origin,
  fetch: (input) => globalThis.fetch(withLang(input)),
})

/** Error de la API con el código HTTP, para mapear a mensajes en español. */
export class ApiError extends Error {
  status: number
  constructor(status: number, message = `HTTP ${status}`) {
    super(message)
    this.status = status
  }
}

export type { components } from './schema'
