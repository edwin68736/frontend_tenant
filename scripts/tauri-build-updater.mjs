/**
 * Compila el instalador de Windows CON actualizaciones automáticas (genera el .exe y su .sig).
 *
 * Requisitos (se comprueban antes de compilar):
 *  1. Clave PÚBLICA real en src-tauri/tauri.updater.conf.json (plugins.updater.pubkey).
 *  2. Variable de entorno TAURI_SIGNING_PRIVATE_KEY (ruta del archivo .key o su contenido) y, si la clave tiene
 *     contraseña, TAURI_SIGNING_PRIVATE_KEY_PASSWORD. La clave privada vive FUERA del repositorio.
 *
 * Sin esto, `npm run tauri:build` sigue compilando el instalador de siempre (sin .sig) y la app solo avisa de
 * versiones nuevas con enlace de descarga manual.
 */
import { readFileSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const overlayPath = join(ROOT, 'src-tauri', 'tauri.updater.conf.json')

function fail(msg) {
  console.error(`\n✖ ${msg}\n`)
  process.exit(1)
}

const overlay = JSON.parse(readFileSync(overlayPath, 'utf8'))
const pubkey = String(overlay?.plugins?.updater?.pubkey ?? '').trim()
if (!pubkey || pubkey.startsWith('REEMPLAZAR')) {
  fail('Falta la clave pública del updater en src-tauri/tauri.updater.conf.json (plugins.updater.pubkey). Ver backend_principal/docs/app-releases/README.md')
}
const priv = String(process.env.TAURI_SIGNING_PRIVATE_KEY ?? '').trim()
if (!priv) {
  fail('Falta la variable TAURI_SIGNING_PRIVATE_KEY (ruta del .key o su contenido). En PowerShell: $env:TAURI_SIGNING_PRIVATE_KEY = "C:\\Users\\<usuario>\\.tauri\\tukifac-updater.key"')
}
if (!priv.includes('\n') && !priv.startsWith('dW50') && !existsSync(priv)) {
  fail(`TAURI_SIGNING_PRIVATE_KEY apunta a un archivo que no existe: ${priv}`)
}

const run = (cmd, args, env = {}) =>
  spawnSync(cmd, args, { cwd: ROOT, stdio: 'inherit', shell: true, env: { ...process.env, ...env } }).status ?? 1

if (run('npm', ['run', 'version:sync']) !== 0) process.exit(1)
// VITE_UPDATER_AUTO=1 activa en la app el botón «Descargar e instalar» (sin esto solo ofrece descarga manual).
const code = run('npx', ['tauri', 'build', '--config', 'src-tauri/tauri.updater.conf.json'], { VITE_UPDATER_AUTO: '1' })
if (code !== 0) process.exit(code)
console.log('\n✔ Listo. Sube a la central el *-setup.exe y su *-setup.exe.sig (carpeta src-tauri/target/release/bundle/nsis).')
