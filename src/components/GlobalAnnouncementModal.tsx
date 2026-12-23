import { useEffect, useMemo, useState, type MouseEvent } from 'react'
import { Megaphone } from 'lucide-react'
import { Modal } from '@/components/ui/Modal'
import { useAuth } from '@/contexts/AuthContext'
import { useSubscriptionStatus } from '@/contexts/SubscriptionStatusContext'
import { planReminderModalKey } from '@/pages/subscription/planNotifications'
import { announcementsService, type GlobalAnnouncement } from '@/services/announcements.service'
import { sanitizeAnnouncementHtml } from '@/lib/announcements/sanitize'
import { openManualDownload } from '@/lib/updates/updateCheck'

/** Cada cuánto se vuelve a preguntar con la app abierta: desactivar el aviso en la central surte efecto sin relogin. */
const RECHECK_MS = 30 * 60 * 1000

function read(key: string): string {
  try {
    return window.localStorage.getItem(key) ?? ''
  } catch {
    return ''
  }
}

/** Clave de «ya visto»: por usuario, aviso y revisión (editar el mensaje lo vuelve a mostrar). */
export function announcementSeenKey(userKey: string | number | undefined, a: { id: number; revision: number }): string {
  return `global_announcement_seen:${userKey ?? ''}:${a.id}:${a.revision}`
}

/**
 * Aviso global de la central (felicitaciones, comunicados): se muestra UNA vez por usuario y dispositivo mientras
 * esté activo. Si la carga falla no se muestra nada ni se bloquea la operación. Cede el paso al recordatorio de
 * pago sin cerrar y no aparece con la cuenta bloqueada.
 */
export default function GlobalAnnouncementModal({ product = 'tukifac' }: { product?: 'tukifac' | 'tukichef' }) {
  const { user } = useAuth()
  const { hub, loading, blocked } = useSubscriptionStatus()
  const [ann, setAnn] = useState<GlobalAnnouncement | null>(null)

  const userKey = user?.email || user?.id
  const enabled = !!user && !blocked
  const reminderKey = planReminderModalKey(hub)

  useEffect(() => {
    if (!enabled || loading) {
      setAnn(null)
      return
    }
    let cancelled = false
    const check = () => {
      if (reminderKey && read('tenant_plan_reminder_seen') !== reminderKey) return
      announcementsService
        .getActive(product)
        .then((a) => {
          if (cancelled) return
          if (a && read(announcementSeenKey(userKey, a)) !== '1') setAnn(a)
          else setAnn(null)
        })
        .catch(() => {
          /* aviso de cortesía: si falla, no se muestra */
        })
    }
    check()
    const timer = window.setInterval(check, RECHECK_MS)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [enabled, loading, reminderKey, userKey, product])

  const html = useMemo(() => (ann ? sanitizeAnnouncementHtml(ann.body_html) : ''), [ann])
  if (!ann || !html) return null

  const close = () => {
    try {
      window.localStorage.setItem(announcementSeenKey(userKey, ann), '1')
    } catch {
      /* storage lleno o modo privado: reaparecerá */
    }
    setAnn(null)
  }

  // Tauri/Android no siguen target=_blank: los enlaces se abren con el abridor del sistema (web: pestaña nueva).
  const onBodyClick = (e: MouseEvent<HTMLDivElement>) => {
    const a = (e.target as HTMLElement).closest('a')
    if (!a) return
    e.preventDefault()
    const href = a.getAttribute('href') || ''
    if (/^(https?:|mailto:)/i.test(href)) void openManualDownload(href)
  }

  return (
    <Modal open onClose={close} contentClassName="max-w-lg" closeOnBackdropClick={false}>
      <div role="dialog" aria-label={ann.title} className="flex flex-col gap-3">
        <div className="flex items-center gap-2">
          <Megaphone size={20} className="text-[rgb(var(--p600))]" />
          <h2 className="text-lg font-bold text-gray-900">{ann.title}</h2>
        </div>
        <div
          data-testid="announcement-body"
          onClick={onBodyClick}
          className="max-h-[60vh] overflow-y-auto text-sm text-gray-700 [&_a]:text-[rgb(var(--p600))] [&_a]:underline [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:my-2"
          dangerouslySetInnerHTML={{ __html: html }}
        />
        <button
          type="button"
          onClick={close}
          className="mt-1 self-end px-6 py-2 rounded-xl bg-[rgb(var(--p600))] hover:bg-[rgb(var(--p700))] text-white text-sm font-semibold"
        >
          Cerrar
        </button>
      </div>
    </Modal>
  )
}
