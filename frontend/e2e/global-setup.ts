import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

export const PARITY_DIR = path.join(tmpdir(), 'netauditor-e2e-zips')
export const ZIP_A = path.join(PARITY_DIR, 'demo-a.zip')
export const ZIP_B = path.join(PARITY_DIR, 'demo-b.zip')
// Valores inventados que build_demo_zip.py inserta con --with-secrets.
export const DEMO_SECRET_VALUES = ['DEMOCOMM2024', 'DEMOENABLEHASH77', '0822455D0A16', 'DEMOUSERHASH55', 'DEMOPSK12345']
export const REMOVED_HOST = 'FW-BORDE'

export default function globalSetup() {
  const root = path.resolve(import.meta.dirname, '..', '..')
  const python = process.env.NETAUDITOR_PYTHON ?? (process.platform === 'win32' ? 'python' : 'python3')
  const script = path.join('examples', 'demo-dataset', 'build_demo_zip.py')
  const run = (...args: string[]) => execFileSync(python, [script, ...args], { cwd: root, stdio: 'inherit' })
  run()
  // Pares para la paridad: A = demo con secretos inventados; B = lo mismo sin un equipo.
  mkdirSync(PARITY_DIR, { recursive: true })
  run('--with-secrets', '--out', ZIP_A)
  run('--with-secrets', '--without', REMOVED_HOST, '--out', ZIP_B)
}
