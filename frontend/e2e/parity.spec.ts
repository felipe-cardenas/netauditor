import { readFile } from 'node:fs/promises'
import { inflateRawSync } from 'node:zlib'
import { expect, test, type Page } from '@playwright/test'
import { DEMO_SECRET_VALUES, ZIP_A, ZIP_B } from './global-setup'


/** Lector mínimo de ZIP (directorio central + deflate/store): devuelve nombre -> bytes. */
function readZip(buf: Buffer): Map<string, Buffer> {
  let eocd = -1
  for (let i = buf.length - 22; i >= 0; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i
      break
    }
  }
  if (eocd < 0) throw new Error('ZIP sin directorio central')
  const count = buf.readUInt16LE(eocd + 10)
  let p = buf.readUInt32LE(eocd + 16)
  const out = new Map<string, Buffer>()
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('entrada de directorio inválida')
    const method = buf.readUInt16LE(p + 10)
    const csize = buf.readUInt32LE(p + 20)
    const nameLen = buf.readUInt16LE(p + 28)
    const extraLen = buf.readUInt16LE(p + 30)
    const commentLen = buf.readUInt16LE(p + 32)
    const local = buf.readUInt32LE(p + 42)
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen)
    const dataStart = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28)
    const raw = buf.subarray(dataStart, dataStart + csize)
    out.set(name, method === 0 ? raw : inflateRawSync(raw))
    p += 46 + nameLen + extraLen + commentLen
  }
  return out
}

/** Todo el texto del ZIP, incluidos los ZIP anidados (xlsx). */
function zipText(buf: Buffer): string {
  const parts: string[] = []
  for (const [name, data] of readZip(buf)) {
    parts.push(name)
    if (/\.(xlsx|zip)$/i.test(name)) parts.push(zipText(data))
    else parts.push(data.toString('utf8'))
  }
  return parts.join('\n')
}

async function createAudit(page: Page, nombre: string, zip: string): Promise<number> {
  await page.goto('/audits/new')
  await page.getByLabel('Nombre', { exact: true }).fill(nombre)
  await page.getByLabel('Archivo ZIP').setInputFiles(zip)
  await page.getByRole('button', { name: 'Iniciar Procesamiento' }).click()
  await page.waitForURL(/\/audits\/\d+\/summary$/, { timeout: 60_000 })
  return Number(/\/audits\/(\d+)\//.exec(page.url())![1])
}

test('flujos de paridad de punta a punta', async ({ page }) => {
  let idA = 0
  let idB = 0
  let idC = 0

  await test.step('1. Crear la auditoría A (demo) y la B (demo sin un equipo)', async () => {
    idA = await createAudit(page, 'Auditoría A', ZIP_A)
    idB = await createAudit(page, 'Auditoría B', ZIP_B)
    expect(idB).toBeGreaterThan(idA)
  })

  await test.step('2. El resumen de A muestra 8 equipos', async () => {
    await page.goto(`/audits/${idA}/summary`)
    await expect(page.getByRole('button', { name: 'Total Equipos 8' })).toBeVisible()
  })

  await test.step('3. Hallazgos: filtrar Alta y abrir el visor de salida', async () => {
    await page.goto(`/audits/${idA}/findings?vista=lista`)
    await expect(page.getByRole('cell', { name: 'SEC-007' }).first()).toBeVisible()
    await page.locator('label').filter({ hasText: /^Criticidad/ }).locator('select').selectOption('Alta')
    const dataRows = page.getByRole('row').filter({ hasText: /[A-Z]{3}-\d{3}/ })
    await expect(dataRows.filter({ hasNot: page.getByRole('cell', { name: 'Alta', exact: true }) })).toHaveCount(0)
    await expect(dataRows.first()).toBeVisible()
    const row = page.getByRole('row').filter({ hasText: 'SEC-007' }).first()
    const evidence = page.waitForResponse((r) => /\/findings\/\d+\/evidence/.test(r.url()) && r.request().method() === 'GET' && r.ok())
    // El panel de detalle se abre con Enter sobre la fila; la salida completa, desde el panel.
    await row.focus()
    await page.keyboard.press('Enter')
    await page.getByRole('button', { name: 'Ver salida completa' }).click()
    await evidence
    const dialog = page.getByRole('dialog').filter({ has: page.getByTestId('command-output') })
    await expect(dialog).toBeVisible()
    await expect(dialog.getByTestId('command-output')).toBeVisible()
    await dialog.getByRole('button', { name: 'Cerrar' }).click()
    await expect(dialog).toHaveCount(0)
  })

  await test.step('4. Cobertura muestra el porcentaje global', async () => {
    await page.goto(`/audits/${idA}/coverage`)
    await expect(page.getByText(/Completitud global: \d+(\.\d+)?% \(\d+\/\d+\)/)).toBeVisible()
  })

  await test.step('5. Progreso: línea base → actual muestra Equipos eliminados = 1', async () => {
    await page.goto('/progress')
    await page.getByLabel('Línea base').selectOption(String(idA))
    await page.getByLabel(/^Actual/).selectOption(String(idB))
    await page.getByRole('button', { name: 'Comparar', exact: true }).click()
    await expect(page.getByText('Equipos eliminados (1)')).toBeVisible()
  })

  await test.step('6. La exportación ZIP anonimizada no contiene ningún secreto del demo', async () => {
    await page.goto(`/audits/${idA}/export`)
    await expect(page.getByLabel('Redactar información sensible antes de exportar')).toBeChecked()
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Exportar Paquete ZIP para IA' }).click(),
    ])
    expect(download.suggestedFilename()).toMatch(/\.zip$/)
    const text = zipText(await readFile(await download.path()))
    for (const s of DEMO_SECRET_VALUES) expect(text, `el ZIP anonimizado no debe contener ${s}`).not.toContain(s)
    await expect(page.getByRole('status').filter({ hasText: 'Paquete creado' })).toBeVisible()
  })

  await test.step('7. Desactivar una regla y comprobar que su hallazgo no aparece en la auditoría C', async () => {
    const enabled = (state: boolean) =>
      page.waitForResponse((r) => r.url().includes('/api/rules/enabled') && r.request().method() === 'POST' && r.ok() && r.request().postData()!.includes(`${state}`))
    const toggle = async (state: boolean) => {
      await page.goto('/rules')
      await page.getByPlaceholder('Buscar por ID o descripción...').fill('SEC-007')
      const box = page.getByRole('checkbox', { name: 'Habilitar SEC-007' })
      await expect(box).toBeVisible()
      const done = enabled(state)
      // La casilla se actualiza al llegar la respuesta (sin cambio optimista): clic y espera de red.
      await box.click()
      await done
      await (state ? expect(box).toBeChecked() : expect(box).not.toBeChecked())
    }

    await toggle(false)
    try {
      idC = await createAudit(page, 'Auditoría C', ZIP_A)
      await page.goto(`/audits/${idC}/findings?vista=lista`)
      await expect(page.getByRole('cell', { name: 'SEC-003' }).first()).toBeVisible()
      await expect(page.getByRole('cell', { name: 'SEC-007' })).toHaveCount(0)
      const findings: Array<{ regla_id: string }> = await (await page.request.get(`/api/audits/${idC}/findings`)).json()
      expect(findings.length).toBeGreaterThan(0)
      expect(findings.some((f) => f.regla_id === 'SEC-007')).toBe(false)
      const before: Array<{ regla_id: string }> = await (await page.request.get(`/api/audits/${idA}/findings`)).json()
      expect(before.some((f) => f.regla_id === 'SEC-007')).toBe(true)
    } finally {
      await toggle(true)
    }
  })
})
