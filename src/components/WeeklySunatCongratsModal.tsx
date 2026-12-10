import { useEffect, useState } from 'react'
import { CheckCircle2 } from 'lucide-react'
import sunatLogo from '@/assets/logo-sunat.png'
import WeeklySunatDocumentList from '@/components/WeeklySunatDocumentList'
import { Modal } from '@/components/ui/Modal'
import { useAuth } from '@/contexts/AuthContext'
import { useSubscriptionStatus } from '@/contexts/SubscriptionStatusContext'
import { planReminderModalKey } from '@/pages/subscription/planNotifications'
import { billingService } from '@/services/billing.service'

function Confetti() {
  const c = '#16a34a'
  return (
    <svg viewBox="0 0 320 110" className="pointer-events-none absolute inset-x-0 top-0 mx-auto h-[110px] w-full max-w-[320px]" aria-hidden>
      <g fill="#facc15">
        <rect x="42" y="52" width="9" height="5" transform="rotate(-25 42 52)" />
        <rect x="88" y="18" width="8" height="5" transform="rotate(30 88 18)" />
        <rect x="236" y="22" width="9" height="5" transform="rotate(-20 236 22)" />
        <rect x="282" y="58" width="8" height="5" transform="rotate(25 282 58)" />
        <rect x="262" y="88" width="7" height="4" transform="rotate(-30 262 88)" />
        <rect x="58" y="90" width="7" height="4" transform="rotate(20 58 90)" />
      </g>
      <g fill="none" stroke={c} strokeWidth="3" strokeLinecap="round">
        <path d="M70 30 q-14 12 0 26 t0 24" />
        <path d="M252 34 q14 12 0 26 t0 20" />
        <path d="M128 14 l6 8 M192 14 l-6 8 M116 40 h9 M204 40 h-9" />
      </g>
    </svg>
  )
}

/** Cada cuánto se vuelve a preguntar con la app abierta (un POS puede quedar días sin recargar). */
const RECHECK_MS = 30 * 60 * 1000

function read(key: string): string {
  try {
    return window.localStorage.getItem(key) ?? ''
  } catch {
    return ''
  }
}

/**
 * Felicitación semanal: aparece desde el viernes 6 p. m. cuando todos los comprobantes de la semana fueron aceptados
 * por SUNAT. El backend decide si toca (día, permisos, estado); aquí solo se muestra una vez por semana y dispositivo.
 */
export default function WeeklySunatCongratsModal() {
  const { user, hasModule } = useAuth()
  const { hub, loading } = useSubscriptionStatus()
  const [week, setWeek] = useState<string | null>(null)

  const enabled = !!user && hasModule('billing')
  const seenKey = `weekly_sunat_seen:${user?.email || user?.id}`
  // Un aviso de pago sin cerrar tiene prioridad: no se felicita encima de él.
  const reminderKey = planReminderModalKey(hub)

  useEffect(() => {
    if (!enabled || loading) return
    let cancelled = false
    const check = () => {
      if (reminderKey && read('tenant_plan_reminder_seen') !== reminderKey) return
      billingService
        .getWeeklySunatStatus()
        .then((r) => {
          if (!cancelled && r.show && read(seenKey) !== r.week) setWeek(r.week)
        })
        .catch(() => {
          /* es un aviso de cortesía: si falla, no se muestra */
        })
    }
    check()
    const timer = window.setInterval(check, RECHECK_MS)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [enabled, loading, reminderKey, seenKey])

  if (!week) return null

  const close = () => {
    try {
      window.localStorage.setItem(seenKey, week)
    } catch {
      /* modo privado o storage lleno: el aviso simplemente reaparecerá */
    }
    setWeek(null)
  }

  return (
    <Modal open onClose={close} contentClassName="max-w-3xl" closeOnBackdropClick={false}>
      <div className="relative overflow-hidden rounded-2xl -m-4 sm:-m-6 md:-m-7 p-4 sm:p-6 md:p-7">
        <div className="pointer-events-none absolute -left-16 -top-16 h-44 w-44 rounded-full bg-green-50" aria-hidden />
        <div className="pointer-events-none absolute -bottom-20 -right-16 h-44 w-44 rounded-full bg-green-50" aria-hidden />
        <Confetti />
        <div className="relative flex flex-col items-center text-center gap-3 pt-3">
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-green-50 ring-8 ring-green-50/60">
            <CheckCircle2 size={38} className="text-green-600" strokeWidth={2.2} />
          </div>
          <h2 className="text-2xl font-extrabold text-gray-900 mt-1">¡Felicidades!</h2>
          <p className="max-w-sm text-sm sm:text-base text-gray-600">
            Todos tus comprobantes se registraron correctamente en SUNAT.
          </p>
          <div className="flex w-full items-center gap-3 my-1">
            <span className="h-px flex-1 bg-green-100" />
            <span className="rounded-full bg-green-50/70 px-4 py-1.5">
              <img src={sunatLogo} alt="SUNAT" className="h-7 w-auto" />
            </span>
            <span className="h-px flex-1 bg-green-100" />
          </div>
          <WeeklySunatDocumentList />
          <button
            type="button"
            onClick={close}
            className="mt-2 w-full sm:w-auto sm:min-w-[11rem] px-8 py-2.5 rounded-xl bg-[rgb(var(--p600))] hover:bg-[rgb(var(--p700))] text-white text-base font-semibold shadow-md"
          >
            Cerrar
          </button>
        </div>
      </div>
    </Modal>
  )
}
