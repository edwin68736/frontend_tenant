import { useEffect, useState } from 'react'
import { CheckCircle2 } from 'lucide-react'
import WeeklySunatDocumentList from '@/components/WeeklySunatDocumentList'
import { Modal } from '@/components/ui/Modal'
import { useAuth } from '@/contexts/AuthContext'
import { useSubscriptionStatus } from '@/contexts/SubscriptionStatusContext'
import { planReminderModalKey } from '@/pages/subscription/planNotifications'
import { billingService } from '@/services/billing.service'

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
    <Modal open onClose={close} contentClassName="max-w-lg" closeOnBackdropClick={false}>
      <div className="flex flex-col items-center text-center gap-3">
        <div className="w-14 h-14 rounded-full bg-green-50 text-green-600 flex items-center justify-center">
          <CheckCircle2 size={32} />
        </div>
        <h2 className="text-lg font-bold text-gray-800">¡Felicidades!</h2>
        <p className="text-sm text-gray-600">Todos sus comprobantes de esta semana han sido enviados correctamente a SUNAT.</p>
        <WeeklySunatDocumentList />
        <button
          type="button"
          onClick={close}
          className="mt-1 w-full sm:w-auto px-6 py-2.5 rounded-xl bg-[rgb(var(--p600))] hover:bg-[rgb(var(--p700))] text-white text-sm font-semibold"
        >
          Cerrar
        </button>
      </div>
    </Modal>
  )
}
