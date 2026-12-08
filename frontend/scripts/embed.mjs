// Copia frontend/dist a backend/src/netauditor/static (artefacto de build, ignorado por git).
import { cp, mkdir, rm } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const here = path.dirname(fileURLToPath(import.meta.url))
const dist = path.resolve(here, '..', 'dist')
const target = path.resolve(here, '..', '..', 'backend', 'src', 'netauditor', 'static')

await rm(target, { recursive: true, force: true })
await mkdir(target, { recursive: true })
await cp(dist, target, { recursive: true })
console.log(`SPA embebida en ${target}`)
