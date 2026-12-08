/**
 * Exportaciones del mapa. Las bibliotecas pesadas se importan de forma diferida
 * para no engordar el paquete inicial.
 */
import { getViewportForBounds } from '@xyflow/react'

const BACKGROUND = '#ffffff'
/** Límite práctico de píxeles de un canvas en los navegadores (~16,7 M). */
export const MAX_CANVAS_PIXELS = 16_700_000
const BASE_PIXEL_RATIO = 2
const PADDING = 0.1
const MIN_SIDE = 400

export interface Bounds {
  x: number
  y: number
  width: number
  height: number
}

export interface ExportFrame {
  width: number
  height: number
  pixelRatio: number
  transform: string
}

/**
 * Marco de captura que abarca todos los equipos (no solo la zona visible).
 * Si el área por pixelRatio² supera el límite del canvas, se reduce el pixelRatio y,
 * si aun así no cabe, también el tamaño del marco.
 */
export function computeExportFrame(bounds: Bounds, maxPixels: number = MAX_CANVAS_PIXELS): ExportFrame {
  let width = Math.max(MIN_SIDE, Math.ceil(bounds.width * (1 + 2 * PADDING)))
  let height = Math.max(MIN_SIDE, Math.ceil(bounds.height * (1 + 2 * PADDING)))
  let pixelRatio = Math.min(BASE_PIXEL_RATIO, Math.sqrt(maxPixels / (width * height)))
  if (pixelRatio < 1) {
    const s = Math.sqrt(maxPixels / (width * height))
    width = Math.max(1, Math.floor(width * s))
    height = Math.max(1, Math.floor(height * s))
    pixelRatio = 1
  }
  // El zoom mínimo baja si hace falta, para que el mapa siempre quepa en el marco (aunque se haya reducido).
  const fitZoom = Math.min(width / (bounds.width * (1 + 2 * PADDING)), height / (bounds.height * (1 + 2 * PADDING)))
  const minZoom = Math.max(0.02, Math.min(0.5, fitZoom))
  const { x, y, zoom } = getViewportForBounds(bounds, width, height, minZoom, 2, PADDING)
  return { width, height, pixelRatio, transform: `translate(${x}px, ${y}px) scale(${zoom})` }
}

/** Excluye del dibujo el minimapa y los controles. */
export function exportFilter(node: Node): boolean {
  if (!(node instanceof Element)) return true
  return !node.classList.contains('react-flow__minimap') && !node.classList.contains('react-flow__controls')
}

function captureOptions(frame: ExportFrame) {
  return {
    backgroundColor: BACKGROUND,
    filter: exportFilter,
    width: frame.width,
    height: frame.height,
    style: { width: `${frame.width}px`, height: `${frame.height}px`, transform: frame.transform },
  }
}

function dataUrlToBlob(dataUrl: string): Blob {
  const [head, body = ''] = dataUrl.split(',')
  const mime = /data:([^;]+)/.exec(head)?.[1] ?? 'application/octet-stream'
  if (head.includes(';base64')) {
    const bin = atob(body)
    const bytes = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
    return new Blob([bytes], { type: mime })
  }
  return new Blob([decodeURIComponent(body)], { type: mime })
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  try {
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    document.body.appendChild(a)
    a.click()
    a.remove()
  } finally {
    // Se libera con retraso: el navegador debe terminar de iniciar la descarga.
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
}

/** `el` es el elemento `.react-flow__viewport`. */
export async function exportPng(el: HTMLElement, name: string, frame: ExportFrame): Promise<void> {
  const { toPng } = await import('html-to-image')
  downloadBlob(dataUrlToBlob(await toPng(el, { ...captureOptions(frame), pixelRatio: frame.pixelRatio })), name)
}

export async function exportSvg(el: HTMLElement, name: string, frame: ExportFrame): Promise<void> {
  const { toSvg } = await import('html-to-image')
  downloadBlob(dataUrlToBlob(await toSvg(el, captureOptions(frame))), name)
}

const PDF_MARGIN_MM = 10

export async function exportPdf(el: HTMLElement, name: string, frame: ExportFrame): Promise<void> {
  const [{ toPng }, { jsPDF }] = await Promise.all([import('html-to-image'), import('jspdf')])
  const dataUrl = await toPng(el, { ...captureOptions(frame), pixelRatio: frame.pixelRatio })
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a3' })
  const { width, height } = pdf.getImageProperties(dataUrl)
  const pageW = pdf.internal.pageSize.getWidth()
  const pageH = pdf.internal.pageSize.getHeight()
  const scale = Math.min((pageW - 2 * PDF_MARGIN_MM) / width, (pageH - 2 * PDF_MARGIN_MM) / height)
  const w = width * scale
  const h = height * scale
  pdf.addImage(dataUrl, 'PNG', (pageW - w) / 2, (pageH - h) / 2, w, h)
  downloadBlob(pdf.output('blob'), name)
}
