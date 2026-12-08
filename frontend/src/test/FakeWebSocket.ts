/** WebSocket falso para Vitest: sin red; el test emite mensajes a mano. */
export class FakeWebSocket {
  static instances: FakeWebSocket[] = []
  static reset() {
    FakeWebSocket.instances = []
  }

  readonly url: string
  readyState = 0
  onopen: ((ev: Event) => void) | null = null
  onmessage: ((ev: MessageEvent) => void) | null = null
  onerror: ((ev: Event) => void) | null = null
  onclose: ((ev: CloseEvent) => void) | null = null

  constructor(url: string) {
    this.url = url
    FakeWebSocket.instances.push(this)
  }

  /** Simula un mensaje del servidor. */
  emit(data: unknown) {
    this.onmessage?.({ data: JSON.stringify(data) } as MessageEvent)
  }

  /** Simula un fallo de conexión. */
  fail() {
    this.onerror?.(new Event('error'))
  }

  open() {
    this.readyState = 1
    this.onopen?.(new Event('open'))
  }

  close() {
    this.readyState = 3
    this.onclose?.({} as CloseEvent)
  }
}
