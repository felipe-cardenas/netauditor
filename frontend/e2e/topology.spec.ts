import { readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import { expect, test, type Page } from '@playwright/test'

const ZIP = path.resolve(import.meta.dirname, '..', '..', 'examples', 'demo-dataset', 'demo-dataset.zip')

const node = (page: Page, hostname: string) => page.locator('.react-flow__node').filter({ hasText: hostname })

/** Posición del equipo en coordenadas del lienzo (translate del nodo), independiente del zoom. */
async function flowPos(page: Page, hostname: string) {
  const t = await node(page, hostname).first().evaluate((el) => (el as HTMLElement).style.transform)
  const m = /translate\(\s*(-?[\d.]+)px,\s*(-?[\d.]+)px\)/.exec(t)
  if (!m) throw new Error(`transform inesperado: ${t}`)
  return { x: Number(m[1]), y: Number(m[2]) }
}

async function dragBy(page: Page, hostname: string, dx: number, dy: number) {
  const box = await node(page, hostname).first().boundingBox()
  if (!box) throw new Error(`sin caja para ${hostname}`)
  const cx = box.x + box.width / 2
  const cy = box.y + box.height / 2
  await page.mouse.move(cx, cy)
  await page.mouse.down()
  await page.mouse.move(cx + dx / 2, cy + dy / 2, { steps: 8 })
  await page.mouse.move(cx + dx, cy + dy, { steps: 8 })
  await page.mouse.up()
}

test('flujo completo de topología contra el backend real', async ({ page }) => {
  let layoutSaved: Promise<unknown>
  await test.step('1-2. Crear auditoría con el ZIP de demo y llegar a la topología', async () => {
    // El diseño automático guarda las posiciones al terminar: se espera esa respuesta, no un tiempo fijo.
    layoutSaved = page.waitForResponse(
      (r) => r.url().includes('/topology/positions') && r.request().method() === 'PUT' && r.ok(),
      { timeout: 60_000 },
    )
    await page.goto('/audits/new')
    await page.getByLabel('Nombre', { exact: true }).fill('Auditoría e2e')
    await page.getByLabel('Archivo ZIP').setInputFiles(ZIP)
    await page.getByRole('button', { name: 'Iniciar Procesamiento' }).click()
    // Al terminar el proceso la aplicación abre el resumen; de ahí se pasa a la topología.
    await page.waitForURL(/\/audits\/\d+\/summary$/, { timeout: 60_000 })
    await page.goto(page.url().replace(/summary$/, 'topology'))
  })

  await test.step('3. Se ven 9 nodos y CORE-SW01', async () => {
    await expect(page.locator('.react-flow__node')).toHaveCount(9)
    await expect(node(page, 'CORE-SW01')).toBeVisible()
    await layoutSaved
    // Tras el diseño automático el mapa se reencuadra solo: los 9 equipos quedan a la vista.
    for (const loc of await page.locator('.react-flow__node').all()) await expect(loc).toBeInViewport({ ratio: 0.9 })
  })

  await test.step('4. Vista Auditoría muestra globos rojos o naranjas', async () => {
    await page.getByRole('radio', { name: 'Auditoría' }).click()
    const badges = page.locator('.react-flow__node a[aria-label$=" Alta"], .react-flow__node a[aria-label$=" Media"]')
    await expect(badges.first()).toBeVisible()
  })

  await test.step('5. Vista Por capas muestra la franja PERÍMETRO', async () => {
    await page.getByRole('radio', { name: 'Por capas' }).click()
    const label = page.getByText('PERÍMETRO')
    await expect(label).toBeVisible()
    await expect(label).toBeInViewport()
    // La etiqueta no queda bajo la barra de herramientas (del selector de vista hasta Exportar).
    const first = await page.getByRole('radiogroup', { name: 'Vista del mapa' }).boundingBox()
    const last = await page.getByText('Exportar', { exact: true }).boundingBox()
    const toolbar = await page.getByRole('toolbar', { name: 'Herramientas del mapa' }).boundingBox()
    const labelBox = await label.boundingBox()
    expect(first && last && toolbar && labelBox).toBeTruthy()
    // La barra flotante contiene el selector de vista y Exportar.
    expect(toolbar!.x).toBeLessThanOrEqual(first!.x)
    expect(toolbar!.x + toolbar!.width).toBeGreaterThanOrEqual(last!.x + last!.width)
    const bar = { x: toolbar!.x, y: toolbar!.y, r: toolbar!.x + toolbar!.width, b: toolbar!.y + toolbar!.height }
    const overlap =
      labelBox!.x < bar.r && labelBox!.x + labelBox!.width > bar.x && labelBox!.y < bar.b && labelBox!.y + labelBox!.height > bar.y
    expect(overlap).toBe(false)
  })

  await test.step('6. Arrastrar ACC-SW01 no abre el panel y la posición persiste tras recargar', async () => {
    const before = await flowPos(page, 'ACC-SW01')
    const saved = page.waitForResponse(
      (r) => r.url().includes('/topology/positions') && r.request().method() === 'PUT' && r.ok(),
    )
    await dragBy(page, 'ACC-SW01', 100, 0)
    await expect(page.getByRole('complementary', { name: 'Detalle' })).toHaveCount(0)
    await saved
    const dropped = await flowPos(page, 'ACC-SW01')
    expect(Math.abs(dropped.x - before.x)).toBeGreaterThan(20)

    await page.reload()
    await expect(page.locator('.react-flow__node')).toHaveCount(9)
    const after = await flowPos(page, 'ACC-SW01')
    expect(Math.abs(after.x - dropped.x)).toBeLessThan(2)
    expect(Math.abs(after.y - dropped.y)).toBeLessThan(2)
  })

  await test.step('7. Clic en RTR-WAN01 abre el panel con ISR4331', async () => {
    await node(page, 'RTR-WAN01').first().click()
    const panel = page.getByRole('complementary', { name: 'Detalle' })
    await expect(panel).toBeVisible()
    await expect(panel.getByText('ISR4331')).toBeVisible()
    await page.getByRole('button', { name: 'Cerrar panel' }).click()
  })

  await test.step('8. Exportar PNG descarga una imagen válida', async () => {
    await page.getByText('Exportar', { exact: true }).click()
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'PNG', exact: true }).click(),
    ])
    expect(download.suggestedFilename()).toMatch(/topologia_\d+_\w+\.png/)
    const file = await download.path()
    const { size } = await stat(file)
    expect(size).toBeGreaterThan(1024)
  })

  await test.step('9. El enlace VDX descarga un XML válido', async () => {
    await page.getByText('Exportar', { exact: true }).click()
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('link', { name: 'Visio (VDX)' }).click(),
    ])
    expect(download.suggestedFilename()).toMatch(/\.vdx$/)
    const xml = await readFile(await download.path(), 'utf8')
    expect(xml).toContain('VisioDocument')
    const parsed = await page.evaluate((text) => {
      const doc = new DOMParser().parseFromString(text, 'application/xml')
      return { error: doc.querySelector('parsererror') !== null, root: doc.documentElement.localName }
    }, xml)
    expect(parsed.error).toBe(false)
    expect(parsed.root).toBe('VisioDocument')
  })
})
