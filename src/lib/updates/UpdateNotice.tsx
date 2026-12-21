import { useCallback, useEffect, useRef, useState } from 'react'
import { isCapacitorAndroid, isTauriDesktop } from '@/lib/platform/detect'
import { CURRENT_APP_VERSION, CURRENT_APP_VERSION_CODE, UPDATE_APP_NAME, UPDATE_PRODUCT, getUpdatesApiOrigin } from './config'
import {
  AUTO_UPDATE_ENABLED,
  describeInstallError,
  fetchLatestRelease,
  getInstalledAndroidBuild,
  installViaUpdater,
  markDismissed,
  openManualDownload,
  openStoreListing,
  shouldPrompt,
  type LatestRelease,
} from './updateCheck'

const FIRST_CHECK_DELAY_MS = 4000
const RECHECK_MS = 6 * 60 * 60 * 1000

/**
 * Aviso «Nueva versión disponible». Escritorio (Tauri): instala desde la central o descarga manual. Android
 * (Capacitor): «Actualizar» abre la ficha de Play Store. En navegador no hace nada.
 * Una versión obligatoria SOLO avisa con más énfasis: siempre se puede continuar sin actualizar.
 */
export function UpdateNotice({ firstCheckDelayMs = FIRST_CHECK_DELAY_MS }: { firstCheckDelayMs?: number } = {}) {
  const [release, setRelease] = useState<LatestRelease | null>(null)
  const [installing, setInstalling] = useState(false)
  const [progress, setProgress] = useState<number | null>(null)
  const [error, setError] = useState('')
  const [installedVersion, setInstalledVersion] = useState(CURRENT_APP_VERSION)
  const shownThisSession = useRef<string>('')
  const android = isCapacitorAndroid()

  useEffect(() => {
    const isAndroid = isCapacitorAndroid()
    if (!isTauriDesktop() && !isAndroid) return // navegador: sin aviso
    let cancelled = false
    const run = async () => {
      let rel: LatestRelease | null
      if (isAndroid) {
        const installed = await getInstalledAndroidBuild({ code: CURRENT_APP_VERSION_CODE, version: CURRENT_APP_VERSION })
        if (cancelled) return
        setInstalledVersion(installed.version)
        rel = await fetchLatestRelease({
          origin: getUpdatesApiOrigin(),
          product: UPDATE_PRODUCT,
          current: installed.version,
          platform: 'android',
          currentCode: installed.code,
        })
      } else {
        rel = await fetchLatestRelease({ origin: getUpdatesApiOrigin(), product: UPDATE_PRODUCT, current: CURRENT_APP_VERSION })
      }
      if (cancelled || !rel) return
      if (shownThisSession.current === rel.version) return // ya se mostró en esta sesión (el usuario eligió «más tarde»)
      if (!shouldPrompt(rel)) return
      shownThisSession.current = rel.version
      setError('')
      setRelease(rel)
    }
    const first = setTimeout(() => void run(), firstCheckDelayMs)
    const every = setInterval(() => void run(), RECHECK_MS)
    return () => {
      cancelled = true
      clearTimeout(first)
      clearInterval(every)
    }
  }, [firstCheckDelayMs])

  const later = useCallback(() => {
    if (release && !release.mandatory) markDismissed(release.version)
    setRelease(null)
  }, [release])

  const install = useCallback(async () => {
    setInstalling(true)
    setError('')
    setProgress(0)
    try {
      await installViaUpdater(setProgress)
    } catch (e) {
      setError(describeInstallError(e))
    } finally {
      setInstalling(false)
    }
  }, [])

  if (!release) return null

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="update-title">
      <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
        <h2 id="update-title" className="text-lg font-semibold text-gray-900">
          Nueva versión disponible
        </h2>
        <p className="mt-1 text-sm text-gray-600">
          {UPDATE_APP_NAME} <b>{release.version}</b> está lista (tienes la {installedVersion}).
        </p>

        {release.mandatory && (
          <p className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900" data-testid="update-mandatory">
            Esta actualización es <b>obligatoria</b>: te recomendamos instalarla ahora. Puedes continuar sin actualizar bajo tu propio
            riesgo, pero algunas funciones podrían dejar de funcionar.
          </p>
        )}

        {release.notes && (
          <div className="mt-3 max-h-40 overflow-y-auto whitespace-pre-line rounded-lg bg-gray-50 p-3 text-sm text-gray-700" data-testid="update-notes">
            {release.notes}
          </div>
        )}

        {installing && (
          <div className="mt-3" data-testid="update-progress">
            <div className="h-2 rounded bg-gray-100">
              <div className="h-2 rounded bg-green-600 transition-all" style={{ width: `${progress ?? 5}%` }} />
            </div>
            <p className="mt-1 text-xs text-gray-500">
              {progress !== null && progress < 100 ? `Descargando… ${progress}%` : 'Instalando… la aplicación se reiniciará sola.'}
            </p>
          </div>
        )}

        {error && (
          <p className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800" role="alert" data-testid="update-error">
            {error}
          </p>
        )}

        {!android && !AUTO_UPDATE_ENABLED && !error && (
          <p className="mt-3 text-xs text-gray-500">Descarga el instalador y ejecútalo para actualizar. Tus datos y tu empresa se conservan.</p>
        )}

        <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            disabled={installing}
            onClick={later}
            className="rounded-lg border border-gray-300 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-50"
          >
            {release.mandatory ? 'Continuar sin actualizar' : 'Más tarde'}
          </button>
          {android ? (
            <button
              type="button"
              onClick={() => void openStoreListing(release.storeUrl ?? '')}
              className="rounded-lg bg-green-600 px-4 py-2 text-sm font-medium text-white hover:bg-green-700"
            >
              Actualizar
            </button>
          ) : (
            <>
              <button
                type="button"
                disabled={installing}
                onClick={() => void openManualDownload(release.downloadUrl)}
                className={`rounded-lg px-4 py-2 text-sm disabled:opacity-50 ${AUTO_UPDATE_ENABLED && !error ? 'border border-gray-300 text-gray-700 hover:bg-gray-50' : 'bg-green-600 font-medium text-white hover:bg-green-700'}`}
              >
                Descargar manualmente
              </button>
              {AUTO_UPDATE_ENABLED && (
                <button
                  type="button"
                  disabled={installing}
                  onClick={() => void install()}
                  className="rounded-lg bg-green-600 px-4 py-2 text-sm font-medium text-white hover:bg-green-700 disabled:opacity-50"
                >
                  {installing ? 'Instalando…' : error ? 'Reintentar' : 'Descargar e instalar'}
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
