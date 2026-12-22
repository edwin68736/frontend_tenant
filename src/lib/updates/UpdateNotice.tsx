import { useCallback, useEffect, useRef, useState } from 'react'
import { AlertTriangle, ArrowRight, CheckCircle2, Download, Loader2 } from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { isCapacitorAndroid, isTauriDesktop } from '@/lib/platform/detect'
import { CURRENT_APP_VERSION, CURRENT_APP_VERSION_CODE, UPDATE_APP_NAME, UPDATE_PRODUCT, getUpdatesApiOrigin } from './config'
import {
  AUTO_UPDATE_ENABLED,
  describeInstallError,
  fetchLatestRelease,
  getInstalledAndroidBuild,
  installViaUpdater,
  openManualDownload,
  openStoreListing,
  type LatestRelease,
} from './updateCheck'

const FIRST_CHECK_DELAY_MS = 4000
const RECHECK_MS = 6 * 60 * 60 * 1000

/**
 * Aviso «Nueva versión disponible». Escritorio (Tauri): instala desde la central o descarga manual. Android
 * (Capacitor): «Actualizar» abre la ficha de Play Store. En navegador no hace nada.
 * Una versión obligatoria SOLO avisa con más énfasis: siempre se puede continuar sin actualizar.
 *
 * «Más tarde» solo la oculta mientras dure esa sesión: NO se recuerda entre aperturas ni entre inicios de sesión.
 * Mientras la app siga desactualizada vuelve a avisar al abrirla y cada vez que se inicia (o cierra) sesión,
 * que es lo que cambia `sessionKey`.
 */
export function UpdateNotice({
  firstCheckDelayMs = FIRST_CHECK_DELAY_MS,
  sessionKey = '',
}: { firstCheckDelayMs?: number; sessionKey?: string } = {}) {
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
    // Nueva sesión (login/logout): «más tarde» deja de valer y se vuelve a avisar.
    shownThisSession.current = ''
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
      if (shownThisSession.current === rel.version) return // el usuario eligió «más tarde» en esta sesión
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
  }, [firstCheckDelayMs, sessionKey])

  const later = useCallback(() => {
    setRelease(null)
  }, [])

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

  const noteLines = (release.notes ?? '')
    .split('\n')
    .map((l) => l.replace(/^\s*[-•*]\s*/, '').trim())
    .filter(Boolean)
  const canInstall = !android && AUTO_UPDATE_ENABLED
  const manualIsPrimary = !android && (!AUTO_UPDATE_ENABLED || Boolean(error))

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="update-title"
    >
      <div className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 ring-black/5">
        <div className="bg-gradient-to-br from-primary-600 to-primary-700 px-6 py-5 text-white">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/20">
              <Download size={22} aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 id="update-title" className="text-lg font-semibold leading-tight">
                Nueva versión disponible
              </h2>
              <p className="text-sm text-white/80">{UPDATE_APP_NAME} tiene una actualización lista</p>
            </div>
          </div>
          <div className="mt-4 flex items-center gap-2 text-sm" data-testid="update-versions">
            <span className="rounded-full bg-white/15 px-2.5 py-1 font-medium">Tienes {installedVersion}</span>
            <ArrowRight size={14} aria-hidden="true" className="text-white/70" />
            <span className="rounded-full bg-white px-2.5 py-1 font-semibold text-primary-700">Nueva {release.version}</span>
          </div>
        </div>

        <div className="space-y-3 px-6 py-5">
          {release.mandatory && (
            <div className="flex gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900" data-testid="update-mandatory">
              <AlertTriangle size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
              <p>
                Esta actualización es <b>obligatoria</b>: te recomendamos instalarla ahora. Puedes continuar sin actualizar bajo tu propio
                riesgo, pero algunas funciones podrían dejar de funcionar.
              </p>
            </div>
          )}

          {noteLines.length > 0 && (
            <div data-testid="update-notes">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">Novedades</p>
              <ul className="max-h-40 space-y-1.5 overflow-y-auto pr-1 text-sm text-gray-700">
                {noteLines.map((line, i) => (
                  <li key={i} className="flex gap-2">
                    <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-primary-600" aria-hidden="true" />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {installing && (
            <div data-testid="update-progress">
              <div className="h-2 overflow-hidden rounded-full bg-gray-100">
                <div className="h-2 rounded-full bg-primary-600 transition-all" style={{ width: `${progress ?? 5}%` }} />
              </div>
              <p className="mt-1.5 text-xs text-gray-500">
                {progress !== null && progress < 100 ? `Descargando… ${progress}%` : 'Instalando… la aplicación se reiniciará sola.'}
              </p>
            </div>
          )}

          {error && (
            <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800" role="alert" data-testid="update-error">
              {error}
            </p>
          )}

          {!android && !AUTO_UPDATE_ENABLED && !error && (
            <p className="text-xs text-gray-500">Descarga el instalador y ejecútalo para actualizar. Tus datos y tu empresa se conservan.</p>
          )}
          {canInstall && !installing && !error && (
            <p className="text-xs text-gray-500">Tus datos y tu empresa se conservan. La aplicación se reiniciará al terminar.</p>
          )}
        </div>

        <div className="flex flex-col-reverse gap-2 border-t border-gray-100 bg-gray-50 px-6 py-4 sm:flex-row sm:justify-end">
          <button
            type="button"
            disabled={installing}
            onClick={later}
            className="rounded-xl px-4 py-2.5 text-sm font-medium text-gray-600 hover:bg-gray-100 disabled:opacity-50"
          >
            {release.mandatory ? 'Continuar sin actualizar' : 'Más tarde'}
          </button>
          {android ? (
            <button
              type="button"
              onClick={() => void openStoreListing(release.storeUrl ?? '')}
              className="rounded-xl bg-primary-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-primary-700"
            >
              Actualizar
            </button>
          ) : (
            <>
              <button
                type="button"
                disabled={installing}
                onClick={() => void openManualDownload(release.downloadUrl)}
                className={`rounded-xl px-4 py-2.5 text-sm font-medium disabled:opacity-50 ${manualIsPrimary ? 'bg-primary-600 font-semibold text-white shadow-sm hover:bg-primary-700' : 'border border-gray-300 bg-white text-gray-700 hover:bg-gray-100'}`}
              >
                Descargar manualmente
              </button>
              {canInstall && (
                <button
                  type="button"
                  disabled={installing}
                  onClick={() => void install()}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-primary-700 disabled:opacity-60"
                >
                  {installing && <Loader2 size={16} className="animate-spin" aria-hidden="true" />}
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

/** Montaje en la raíz de la app: «más tarde» vale solo hasta el próximo inicio o cierre de sesión. */
export function UpdateNoticeHost() {
  const { isAuthenticated } = useAuth()
  return <UpdateNotice sessionKey={isAuthenticated ? 'in' : 'out'} />
}
