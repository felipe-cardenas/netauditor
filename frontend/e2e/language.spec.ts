import { expect, test } from '@playwright/test'
import { ZIP_A } from './global-setup'

test('flujo en inglés: selector de idioma, hallazgos, exportación y persistencia', async ({ page }) => {
  // Auditoría propia (la interfaz arranca en español).
  await page.goto('/audits/new')
  await page.getByLabel('Nombre', { exact: true }).fill('Language audit')
  await page.getByLabel('Archivo ZIP').setInputFiles(ZIP_A)
  await page.getByRole('button', { name: 'Iniciar Procesamiento' }).click()
  await page.waitForURL(/\/audits\/\d+\/summary$/, { timeout: 60_000 })
  const id = Number(/\/audits\/(\d+)\//.exec(page.url())![1])

  await test.step('Elegir English en Ajustes', async () => {
    await page.goto('/settings')
    await page.getByRole('radio', { name: 'English' }).click()
    await expect(page.getByRole('radio', { name: 'English' })).toHaveAttribute('aria-checked', 'true')
    await expect(page.getByRole('radiogroup', { name: 'Language' })).toBeVisible()
  })

  await test.step('Menú y hallazgo en inglés', async () => {
    await page.goto(`/audits/${id}/findings?vista=lista`)
    await expect(page.getByRole('link', { name: 'Findings' }).first()).toBeVisible()
    await expect(page.getByRole('link', { name: 'Deliverables' }).first()).toBeVisible()
    const row = page.getByRole('row').filter({ hasText: 'SEC-007' }).first()
    await expect(row).toContainText('Type 7 passwords (weakly encrypted) detected')
    await expect(row.locator('span').filter({ hasText: /^●?High$/ }).first()).toBeVisible()
  })

  await test.step('La descarga xlsx tiene nombre en inglés', async () => {
    await page.goto(`/audits/${id}/export`)
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Export Excel' }).click(),
    ])
    expect(download.suggestedFilename()).toMatch(/^preliminary_findings.*\.xlsx$/)
  })

  await test.step('El idioma persiste al recargar', async () => {
    await page.reload()
    await expect(page.getByRole('button', { name: 'Export Excel' })).toBeVisible()
    expect(await page.evaluate(() => localStorage.getItem('netauditor.lang'))).toBe('en')
  })
})
