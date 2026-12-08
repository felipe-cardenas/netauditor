import { mkdirSync } from 'node:fs'
import path from 'node:path'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { ZIP_A } from './global-setup'

// Sufijo único por ejecución: el normalizado " demo  CORP  <n> " debe coincidir con "Demo Corp <n>".
const N = String(Date.now() % 100000)
const CLIENTE = `Demo Corp ${N}`
const CLIENTE_VARIANTE = ` demo  CORP  ${N} `
// Si se define, se guardan capturas (1440 y 768 px, ES y EN) en este directorio.
const SHOTS = process.env.FASE3_SHOTS_DIR

async function createAudit(page: Page, nombre: string, cliente: string, opcion: RegExp | string): Promise<number> {
  await page.goto('/audits/new')
  await page.getByLabel('Nombre', { exact: true }).fill(nombre)
  const combo = page.getByRole('combobox')
  await combo.fill(cliente)
  await page.getByRole('option', { name: opcion }).click()
  await page.getByLabel('Archivo ZIP').setInputFiles(ZIP_A)
  await page.getByRole('button', { name: 'Iniciar Procesamiento' }).click()
  await page.waitForURL(/\/audits\/\d+\/summary$/, { timeout: 60_000 })
  return Number(/\/audits\/(\d+)\//.exec(page.url())![1])
}

/** Filas (botones) de hallazgo dentro de los grupos ya expandidos. */
const rows = (page: Page) => page.locator('ul[id^="grp-"]').getByRole('button')

async function expandGroup(page: Page, n: number) {
  await page.getByRole('button', { expanded: false }).filter({ hasText: /[A-Z]{3}-\d{3}/ }).nth(n).click()
}

async function expandAll(page: Page) {
  for (let i = 0; i < 2; i++) await page.getByRole('button', { expanded: false }).filter({ hasText: /[A-Z]{3}-\d{3}/ }).first().click()
}

const NOTA = 'Riesgo aceptado en e2e'

/** Identidad estable de una fila: equipo·objeto y descripción (no cambian al cambiar el estado). */
async function keyOf(row: Locator) {
  const [host, desc] = await row.evaluate((el) => [el.children[0].textContent ?? '', el.children[1].textContent ?? ''])
  return { host, desc }
}
const rowByKey = (page: Page, k: { host: string; desc: string }) =>
  rows(page).filter({ has: page.getByText(k.host, { exact: true }) }).filter({ has: page.getByText(k.desc, { exact: true }) })

/** Insignias «Heredado» (su title es «Heredado de …»). */
const heredados = (page: Page) => page.locator('ul[id^="grp-"] [title^="Heredado de"]')

async function overflow(page: Page) {
  return page.evaluate(() => {
    const main = document.querySelector('main')!
    return { main: main.scrollWidth <= main.clientWidth, doc: document.documentElement.scrollWidth <= window.innerWidth }
  })
}

test.describe.serial('Fase 3: recorridos', () => {
  let a1 = 0
  let a2 = 0

  test('1. Triage heredado entre dos auditorías del mismo cliente', async ({ page }) => {
    a1 = await createAudit(page, 'Fase 3 primera', CLIENTE, `Crear «${CLIENTE}»`)

    await page.goto(`/audits/${a1}/findings`)
    await expandAll(page)
    const panel = page.getByRole('dialog')
    const saved = (p: Page) =>
      p.waitForResponse((r) => /\/triage/.test(r.url()) && r.request().method() !== 'GET' && r.ok())

    // Aceptado con nota en el primer hallazgo del primer grupo.
    const accRow = rows(page).first()
    const acc = await keyOf(accRow)
    await accRow.click()
    await panel.getByRole('radio', { name: 'Aceptado' }).check()
    await panel.getByLabel('Nota', { exact: true }).fill(NOTA)
    const s1 = saved(page)
    await panel.getByRole('button', { name: 'Guardar' }).click()
    await s1
    await page.keyboard.press('Escape')
    await expect(panel).toHaveCount(0)
    await expect(rowByKey(page, acc)).toContainText('Aceptado')

    // Falso positivo en el primer hallazgo del último grupo expandido (otro grupo).
    const fpRow = page.locator('ul[id^="grp-"]').last().getByRole('button').first()
    const fp = await keyOf(fpRow)
    expect(fp).not.toEqual(acc)
    await fpRow.click()
    await panel.getByRole('radio', { name: 'Falso positivo' }).check()
    const s2 = saved(page)
    await panel.getByRole('button', { name: 'Guardar' }).click()
    await s2
    // Sale de la vista por defecto «Vigentes».
    await expect(rowByKey(page, fp)).toHaveCount(0)
    await expect(panel).toHaveCount(0)

    // Segunda auditoría con la variante del nombre: ofrece el cliente existente, no «Crear».
    await page.goto('/audits/new')
    await page.getByLabel('Nombre', { exact: true }).fill('Fase 3 segunda')
    await page.getByRole('combobox').fill(CLIENTE_VARIANTE)
    const existente = page.getByRole('option', { name: CLIENTE, exact: true })
    await expect(existente).toBeVisible()
    await expect(page.getByRole('option', { name: /^Crear/ })).toHaveCount(0)
    await existente.click()
    await page.getByLabel('Archivo ZIP').setInputFiles(ZIP_A)
    await page.getByRole('button', { name: 'Iniciar Procesamiento' }).click()
    await page.waitForURL(/\/audits\/\d+\/summary$/, { timeout: 60_000 })
    a2 = Number(/\/audits\/(\d+)\//.exec(page.url())![1])

    await expect(page.getByRole('link', { name: '2 heredados' })).toBeVisible()
    await page.getByRole('link', { name: '2 heredados' }).click()
    // El contador lleva a «Solo heredados» de toda la auditoría (estado=todos&heredado=1).
    await page.waitForURL(/estado=todos&heredado=1/)
    await expect(page.getByRole('group', { name: 'Filtros activos' })).toContainText('Solo heredados')
    await expect(page.getByRole('heading', { name: '2 hallazgos' })).toBeVisible()
    await expandAll(page)
    await expect(heredados(page)).toHaveCount(2)
    // Cada hallazgo hereda su propio estado.
    await expect(rowByKey(page, acc)).toContainText('Aceptado')
    await expect(rowByKey(page, acc)).toContainText('Heredado')
    await expect(rowByKey(page, fp)).toContainText('Falso positivo')
    await expect(rowByKey(page, fp)).toContainText('Heredado')
    await rowByKey(page, acc).click()
    await expect(panel.getByLabel('Nota', { exact: true })).toHaveValue(NOTA)
    await expect(panel.getByRole('radio', { name: 'Aceptado' })).toBeChecked()

    // Revertir el aceptado: la misma fila vuelve a abierto y queda un solo heredado.
    await panel.getByRole('button', { name: 'Revertir' }).click()
    await expect(page.getByText('Herencia revertida.')).toBeVisible()
    // Ya no es heredado: sale de la lista «Solo heredados»; el panel sigue abierto y muestra «Abierto».
    await expect(rowByKey(page, acc)).toHaveCount(0)
    await expect(panel.getByRole('radio', { name: 'Abierto' })).toBeChecked()
    await expect(panel).not.toContainText('Heredado')
    await page.keyboard.press('Escape')
    await expect(heredados(page)).toHaveCount(1)
    await expect(rowByKey(page, fp)).toContainText('Falso positivo')
    await expect(page.getByRole('link', { name: '1 heredado' })).toBeVisible()
  })

  test('2. Excel de la segunda auditoría', async ({ page }) => {
    await page.goto(`/audits/${a2}/export`)
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Exportar Excel' }).click(),
    ])
    expect(download.suggestedFilename()).toMatch(/\.xlsx$/)
    const file = await download.path()
    expect(file).toBeTruthy()
    const { statSync } = await import('node:fs')
    expect(statSync(file).size).toBeGreaterThan(0)
  })

  test('3. Detalle con teclado: Tab hasta la fila, Enter abre, estado con teclado, Esc devuelve el foco a la misma fila', async ({ page }) => {
    await page.goto(`/audits/${a1}/findings`)
    // El botón del grupo recibe el foco al activarlo; un Tab real llega a la primera fila del grupo.
    await page.getByRole('button', { expanded: false }).filter({ hasText: /[A-Z]{3}-\d{3}/ }).first().click()
    await page.keyboard.press('Tab')
    const row = rows(page).first()
    await expect(row).toBeFocused()
    const key = await keyOf(row)
    await page.keyboard.press('Enter')
    const panel = page.getByRole('dialog')
    await expect(panel).toBeVisible()
    // Tab hasta el grupo de radios (el foco cae en el radio marcado) y flechas hasta «Corregido».
    const focusedIs = (sel: string) => page.evaluate((q) => document.activeElement?.matches(q) ?? false, sel)
    for (let i = 0; i < 12 && !(await focusedIs('input[type=radio]')); i++) await page.keyboard.press('Tab')
    expect(await focusedIs('input[type=radio]')).toBe(true)
    const corregido = panel.getByRole('radio', { name: 'Corregido' })
    for (let i = 0; i < 4 && !(await corregido.isChecked()); i++) await page.keyboard.press('ArrowRight')
    await expect(corregido).toBeChecked()
    const guardar = panel.getByRole('button', { name: 'Guardar' })
    for (let i = 0; i < 12 && !(await guardar.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press('Tab')
    await expect(guardar).toBeFocused()
    const saved = page.waitForResponse((r) => /\/triage/.test(r.url()) && r.request().method() !== 'GET' && r.ok())
    await page.keyboard.press('Enter')
    await saved
    await page.keyboard.press('Escape')
    await expect(panel).toHaveCount(0)
    // El foco vuelve a la misma fila (ahora Corregido), no a otra.
    await expect(rowByKey(page, key)).toContainText('Corregido')
    await expect(rowByKey(page, key)).toBeFocused()
  })

  test('4. Marcador viejo /compare redirige a /progress con selectores preseleccionados', async ({ page }) => {
    await page.goto(`/compare?a=${a1}&b=${a2}`)
    await expect(page).toHaveURL(new RegExp(`/progress\\?a=${a1}&b=${a2}$`))
    await expect(page.getByRole('combobox', { name: 'Línea base' })).toHaveValue(String(a1))
    await expect(page.getByRole('combobox', { name: 'Actual', exact: true })).toHaveValue(String(a2))
  })

  for (const lang of ['es', 'en'] as const) {
    test(`5. ${lang.toUpperCase()} a 768 px: Inicio, Hallazgos con BatchBar y Topología en tabla sin desbordes`, async ({ page }) => {
      await page.addInitScript((l) => localStorage.setItem('netauditor.lang', l), lang)
      const shot = async (name: string, width: number) => {
        if (!SHOTS) return
        mkdirSync(SHOTS, { recursive: true })
        await page.screenshot({ path: path.join(SHOTS, `${name}-${lang}-${width}.png`), fullPage: false })
      }
      const batchLabel = lang === 'es' ? 'Acciones en lote' : 'Batch actions'
      const tableLabel = lang === 'es' ? 'Tabla de enlaces' : 'Links table'
      const mapLabel = lang === 'es' ? 'Mapa' : 'Map'
      const selectGroup = lang === 'es' ? /^Seleccionar los hallazgos visibles de / : /^Select the visible findings of /

      for (const width of [768, 1440]) {
        await page.setViewportSize({ width, height: width === 768 ? 1024 : 900 })

        await page.goto('/')
        await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible()
        await page.waitForLoadState('networkidle')
        expect(await overflow(page)).toEqual({ main: true, doc: true })
        await shot('inicio', width)

        await page.goto(`/audits/${a2}/findings`)
        await page.getByRole('checkbox', { name: selectGroup }).first().check()
        await expect(page.getByRole('region', { name: batchLabel })).toBeVisible()
        expect(await overflow(page)).toEqual({ main: true, doc: true })
        await shot('hallazgos-batchbar', width)

        await page.goto(`/audits/${a2}/topology`)
        await expect(page.locator('.react-flow__node').first()).toBeVisible()
        if (SHOTS) await page.waitForTimeout(1500)
        await shot('topologia-mapa', width)
        const toggle = page.getByRole('button', { name: tableLabel })
        await toggle.click()
        await expect(toggle).toHaveAttribute('aria-pressed', 'true')
        await expect(page.getByRole('button', { name: mapLabel })).toHaveAttribute('aria-pressed', 'false')
        await expect(page.getByRole('table')).toBeVisible()
        expect(await overflow(page)).toEqual({ main: true, doc: true })
        await shot('topologia-tabla', width)
        // El modo se persiste: se restablece para no afectar a otros recorridos.
        await page.getByRole('button', { name: mapLabel }).click()
      }
      await page.setViewportSize({ width: 1280, height: 720 })
    })
  }
})
