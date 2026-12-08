import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { defineConfig, devices } from '@playwright/test'

const PORT = 8799
const root = path.resolve(import.meta.dirname, '..')

// Ejecutable: NETAUDITOR_BIN, o el del venv local, o `netauditor` del PATH (CI).
function netauditorBin(): string {
  if (process.env.NETAUDITOR_BIN) return process.env.NETAUDITOR_BIN
  if (process.env.CI) return 'netauditor'
  return process.platform === 'win32'
    ? path.join(root, 'backend', '.venv', 'Scripts', 'netauditor.exe')
    : path.join(root, 'backend', '.venv', 'bin', 'netauditor')
}

// Directorio de datos nuevo en cada ejecución (la config se evalúa también en los workers: se fija en el entorno).
process.env.NETAUDITOR_E2E_DATA ??= mkdtempSync(path.join(tmpdir(), 'netauditor-e2e-'))
const dataDir = process.env.NETAUDITOR_E2E_DATA

export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/global-setup.ts',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 90_000,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: 'retain-on-failure',
    acceptDownloads: true,
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `"${netauditorBin()}" --no-browser --port ${PORT} --data-dir "${dataDir}"`,
    url: `http://127.0.0.1:${PORT}/api/health`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
})
