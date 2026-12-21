import { isNewerVersion } from './versionCompare'

/** Versión nueva publicada en la central, ya validada. */
export interface LatestRelease {
  version: string
  notes: string
  /** Obligatoria SOLO avisa: el usuario puede continuar bajo su propio riesgo. */
  mandatory: boolean
  /** Enlace de descarga manual del instalador (siempre disponible como respaldo). */
  downloadUrl: string
}

/**
 * true solo en el instalador compilado con `npm run tauri:build:updater` (clave pública real + .sig). Con el
 * `tauri:build` normal queda false y la app ofrece únicamente aviso + descarga manual: nunca intenta instalar.
 */
export const AUTO_UPDATE_ENABLED = import.meta.env.VITE_UPDATER_AUTO === '1'

const DISMISS_PREFIX = 'update-dismissed:'
export const DISMISS_MS = 24 * 60 * 60 * 1000

function isHttpUrl(u: unknown): u is string {
  return typeof u === 'string' && /^https?:\/\//i.test(u)
}

/**
 * Consulta la central (sin sesión). Devuelve null si no hay versión nueva o si algo falla (sin red, respuesta
 * rara, timeout): un fallo del aviso nunca debe molestar al usuario.
 */
export async function fetchLatestRelease(opts: {
  origin: string
  product: string
  current: string
  fetchImpl?: typeof fetch
  timeoutMs?: number
}): Promise<LatestRelease | null> {
  const doFetch = opts.fetchImpl ?? fetch
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 8000)
  try {
    const url =
      `${opts.origin.replace(/\/+$/, '')}/api/public/app-releases/latest` +
      `?product=${encodeURIComponent(opts.product)}&platform=windows&current=${encodeURIComponent(opts.current)}`
    const res = await doFetch(url, { signal: ctrl.signal, headers: { Accept: 'application/json' } })
    if (!res.ok) return null
    const d = (await res.json()) as Record<string, unknown>
    if (d.update_available !== true) return null
    const version = typeof d.version === 'string' ? d.version : ''
    // Defensa: aunque el servidor diga que hay update, solo se avisa si la versión es realmente mayor.
    if (!version || !isNewerVersion(version, opts.current)) return null
    if (!isHttpUrl(d.download_url)) return null
    return {
      version,
      notes: typeof d.notes === 'string' ? d.notes : '',
      mandatory: d.mandatory === true,
      downloadUrl: d.download_url,
    }
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

type KV = Pick<Storage, 'getItem' | 'setItem'>
const store = (): KV | null => {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

/** «Más tarde»: no vuelve a avisar de esa versión durante 24 h (la obligatoria avisa en cada apertura). */
export function markDismissed(version: string, now = Date.now(), kv: KV | null = store()): void {
  try {
    kv?.setItem(DISMISS_PREFIX + version, String(now))
  } catch {
    /* sin almacenamiento: se vuelve a avisar, no pasa nada */
  }
}

export function shouldPrompt(rel: Pick<LatestRelease, 'version' | 'mandatory'>, now = Date.now(), kv: KV | null = store()): boolean {
  if (rel.mandatory) return true
  try {
    const at = Number(kv?.getItem(DISMISS_PREFIX + rel.version) ?? 0)
    return !(at > 0 && now - at < DISMISS_MS)
  } catch {
    return true
  }
}

/** Mensaje claro cuando falla la instalación automática. Siempre termina remitiendo al enlace manual. */
export function describeInstallError(err: unknown): string {
  const raw = String((err as { message?: unknown })?.message ?? err ?? '').toLowerCase()
  const tail =
    ' Descarga el instalador con el botón «Descargar manualmente» y ejecútalo. Si Windows muestra «Windows protegió su PC», elige «Más información» y luego «Ejecutar de todas formas».'
  if (raw.includes('signature') || raw.includes('pubkey') || raw.includes('public key') || raw.includes('minisign')) {
    return 'No se pudo verificar la firma de la actualización, así que no se instaló.' + tail
  }
  if (raw.includes('network') || raw.includes('fetch') || raw.includes('timed out') || raw.includes('error sending request') || raw.includes('dns')) {
    return 'No se pudo descargar la actualización (¿sin internet?).' + tail
  }
  return 'Windows o el antivirus no permitieron la instalación automática.' + tail
}

export interface InstallDeps {
  check: () => Promise<{
    downloadAndInstall: (cb?: (e: { event: string; data?: { contentLength?: number; chunkLength?: number } }) => void) => Promise<void>
  } | null>
  relaunch: () => Promise<void>
}

async function realDeps(): Promise<InstallDeps> {
  const [{ check }, { relaunch }] = await Promise.all([
    import('@tauri-apps/plugin-updater'),
    import('@tauri-apps/plugin-process'),
  ])
  return { check: check as unknown as InstallDeps['check'], relaunch }
}

/**
 * Descarga e instala con el updater de Tauri (verifica la firma con la clave pública del instalador) y reinicia.
 * Lanza si el updater está desactivado en este build o si algo falla: el llamador cae al enlace manual.
 */
export async function installViaUpdater(onProgress?: (pct: number | null) => void, deps?: InstallDeps): Promise<void> {
  if (!AUTO_UPDATE_ENABLED && !deps) throw new Error('auto-update-disabled')
  const d = deps ?? (await realDeps())
  const update = await d.check()
  if (!update) throw new Error('no-update-from-updater')
  let total = 0
  let got = 0
  await update.downloadAndInstall((e) => {
    if (e.event === 'Started') total = e.data?.contentLength ?? 0
    else if (e.event === 'Progress') {
      got += e.data?.chunkLength ?? 0
      onProgress?.(total > 0 ? Math.min(100, Math.round((got / total) * 100)) : null)
    } else if (e.event === 'Finished') onProgress?.(100)
  })
  await d.relaunch() // en Windows la app ya se cierra al instalar; esto cubre el resto de casos
}

/** Abre el enlace de descarga manual (navegador del sistema en Tauri). */
export async function openManualDownload(url: string): Promise<void> {
  try {
    const { openUrl } = await import('@tauri-apps/plugin-opener')
    await openUrl(url)
  } catch {
    window.open(url, '_blank', 'noopener,noreferrer')
  }
}
