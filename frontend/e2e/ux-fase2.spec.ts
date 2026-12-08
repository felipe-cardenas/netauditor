import { expect, test, type Page } from '@playwright/test'
import { ZIP_A } from './global-setup'

async function createAudit(page: Page, nombre: string): Promise<number> {
  await page.goto('/audits/new')
  await page.getByLabel('Nombre', { exact: true }).fill(nombre)
  await page.getByLabel('Archivo ZIP').setInputFiles(ZIP_A)
  await page.getByRole('button', { name: 'Iniciar Procesamiento' }).click()
  await page.waitForURL(/\/audits\/\d+\/summary$/, { timeout: 60_000 })
  return Number(/\/audits\/(\d+)\//.exec(page.url())![1])
}

test('Resumen → KPI Alta → Hallazgos filtrados → Enter abre panel → Esc cierra', async ({ page }) => {
  await createAudit(page, 'Fase 2 recorrido')
  await page.getByRole('button', { name: /Criticidad Alta/ }).click()
  await page.waitForURL(/\/findings\?.*criticidad=Alta/)
  // Vista por regla (por defecto): se expande el primer grupo y se abre el detalle con Enter sobre una fila.
  const group = page.getByRole('button', { expanded: false }).filter({ hasText: /[A-Z]{3}-\d{3}/ }).first()
  await group.click()
  // Dentro del grupo expandido cada hallazgo es un botón (equipo + descripción).
  const row = page.locator('ul[id^="grp-"]').first().getByRole('button').first()
  await row.focus()
  await page.keyboard.press('Enter')
  const panel = page.getByRole('dialog')
  await expect(panel).toBeVisible()
  await expect(page).toHaveURL(/[?&]f=\d+/)
  await page.keyboard.press('Escape')
  await expect(panel).toHaveCount(0)
  await expect(page).not.toHaveURL(/[?&]f=\d+/)
})

test('Cobertura → equipo → Hallazgos por equipo; Atrás vuelve', async ({ page }) => {
  const id = await createAudit(page, 'Fase 2 cobertura')
  await page.goto(`/audits/${id}/coverage`)
  const link = page.getByRole('table', { name: /./ }).getByRole('link').first()
  await expect(link).toBeVisible()
  await link.click()
  await page.waitForURL(/\/findings\?.*device=\d+/)
  await page.goBack()
  await expect(page).toHaveURL(new RegExp(`/audits/${id}/coverage$`))
  await expect(page.getByText(/Completitud global: \d+/)).toBeVisible()
})

test('Auditorías → eliminar → Deshacer → recargar: la auditoría sigue', async ({ page }) => {
  const nombre = 'Fase 2 borrar'
  await createAudit(page, nombre)
  await page.goto('/audits')
  const row = page.getByRole('row').filter({ hasText: nombre })
  await expect(row).toHaveCount(1)
  await page.getByRole('button', { name: `Acciones para «${nombre}»` }).click()
  await page.getByRole('menuitem', { name: 'Eliminar' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Eliminar' }).click()
  await expect(row).toHaveCount(0)
  await page.getByRole('button', { name: 'Deshacer' }).click()
  await expect(row).toHaveCount(1)
  await page.reload()
  await expect(page.getByRole('row').filter({ hasText: nombre })).toHaveCount(1)
})

test('Entregables descarga el Excel', async ({ page }) => {
  const id = await createAudit(page, 'Fase 2 entregables')
  await page.goto(`/audits/${id}/export`)
  await expect(page.locator('main .btn-primary')).toHaveCount(1)
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Exportar Excel' }).click(),
  ])
  expect(download.suggestedFilename()).toMatch(/\.xlsx$/)
})

test('Nombre largo a 768 px: sin desborde horizontal; título completo en title', async ({ page }) => {
  // El formulario limita el nombre a 120 caracteres; sin espacios es el peor caso (no puede partirse).
  const nombre = 'Sede' + 'x'.repeat(116)
  expect(nombre).toHaveLength(120)
  const id = await createAudit(page, nombre)
  await page.setViewportSize({ width: 768, height: 1024 })

  await page.goto(`/audits/${id}/summary`)
  const h1 = page.getByRole('heading', { level: 1 })
  await expect(h1).toHaveAttribute('title', nombre)
  await expect(h1).toBeVisible()
  const h1Fits = await h1.evaluate((el) => {
    const box = el.parentElement!
    return { truncated: el.scrollWidth > el.clientWidth, containerFits: box.scrollWidth <= box.clientWidth }
  })
  expect(h1Fits.truncated).toBe(true) // el nombre completo no cabe: se trunca en lugar de desbordar
  expect(h1Fits.containerFits).toBe(true)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(768)

  await page.goto('/audits')
  const cell = page.locator(`span[title="${nombre}"]`)
  await expect(cell).toBeVisible()
  const td = await cell.evaluate((el) => {
    const c = el.closest('td')!
    return { cellFits: c.scrollWidth <= c.clientWidth, truncated: el.scrollWidth > el.clientWidth }
  })
  expect(td.cellFits).toBe(true)
  expect(td.truncated).toBe(true)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(768)
  await page.setViewportSize({ width: 1280, height: 720 })
})
