import { expect, test } from '@playwright/test'
import { ZIP_A } from './global-setup'

test('base visual Fase 1: encabezado, botón primario único, sin escapes, idioma y salto al contenido', async ({ page }) => {
  const name = 'UX Fase 1 audit'
  await page.goto('/audits/new')
  await page.getByLabel('Nombre', { exact: true }).fill(name)
  await page.getByLabel('Archivo ZIP').setInputFiles(ZIP_A)
  await page.getByRole('button', { name: 'Iniciar Procesamiento' }).click()
  await page.waitForURL(/\/audits\/\d+\/summary$/, { timeout: 60_000 })
  const id = Number(/\/audits\/(\d+)\//.exec(page.url())![1])

  await test.step('Encabezado en español, un solo botón primario y sin \\u en la página', async () => {
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible()
    await expect(page.locator('span').filter({ hasText: /^✓Completada$/ }).first()).toBeVisible()
    await expect(page.getByText(/\d+ equipos/).first()).toBeVisible()
    await expect(page.locator('main .btn-primary')).toHaveCount(1)
    expect(await page.locator('body').innerText()).not.toContain('\\u')
  })

  await test.step('Tab desde el inicio enfoca "Saltar al contenido"', async () => {
    await page.reload()
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible()
    await page.keyboard.press('Tab')
    const skip = page.getByRole('link', { name: 'Saltar al contenido' })
    await expect(skip).toBeFocused()
    await expect(skip).toHaveAttribute('href', '#main')
  })

  await test.step('En inglés el estado y el encabezado cambian de idioma', async () => {
    await page.goto('/settings')
    await page.getByRole('radio', { name: 'English' }).click()
    await expect(page.getByRole('radiogroup', { name: 'Language' })).toBeVisible()
    await page.goto(`/audits/${id}/summary`)
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible()
    await expect(page.locator('span').filter({ hasText: /^✓Completed$/ }).first()).toBeVisible()
    await expect(page.getByText(/\d+ devices/).first()).toBeVisible()
    await expect(page.getByText(/Completada/)).toHaveCount(0)
    await page.reload()
    await page.keyboard.press('Tab')
    await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused()
  })
})
