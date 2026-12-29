import type { BillingContextView, BillingHub, TenantSubscriptionView } from '@/services/subscription.service'
import { formatNumber } from '@/utils/formatNumber'

export type UrgencyTier =
  | 'normal'
  | 'reminder'
  /** Cobro del período en curso pendiente, con el plan aún lejos de vencer. */
  | 'payment_due'
  | 'grace'
  | 'overdue'
  | 'suspended'
  | 'blocked'
  | 'provisional'
  | 'review'

/** Estilos del mini widget del topbar (compacto, no banner). */
const WIDGET_ACCENT: Record<string, string> = {
  normal: 'border-emerald-200/90 bg-emerald-50/50 hover:bg-emerald-50 text-gray-800',
  reminder: 'border-amber-200/90 bg-amber-50/50 hover:bg-amber-50 text-gray-800',
  payment_due: 'border-amber-200/90 bg-amber-50/50 hover:bg-amber-50 text-gray-800',
  grace: 'border-amber-200/90 bg-amber-50/60 hover:bg-amber-50 text-gray-800',
  overdue: 'border-red-200/90 bg-red-50/50 hover:bg-red-50 text-gray-800',
  suspended: 'border-red-300/90 bg-red-50/60 hover:bg-red-50 text-gray-800',
  blocked: 'border-slate-600 bg-slate-800 hover:bg-slate-700 text-white',
  provisional: 'border-blue-200/90 bg-blue-50/50 hover:bg-blue-50 text-gray-800',
  review: 'border-blue-200/90 bg-blue-50/50 hover:bg-blue-50 text-gray-800',
}

const PAYMENT_SHORT: Record<string, { label: string; icon: 'ok' | 'warn' | 'danger' }> = {
  Pagado: { label: 'AL DÍA', icon: 'ok' },
  'En revisión': { label: 'EN REVISIÓN', icon: 'warn' },
  'Renovación próxima': { label: 'RENOVAR', icon: 'warn' },
  'Periodo de gracia': { label: 'GRACIA', icon: 'warn' },
  Suspendido: { label: 'VENCIDO', icon: 'danger' },
  Vencido: { label: 'VENCIDO', icon: 'danger' },
  'Acceso provisional': { label: 'PROVISIONAL', icon: 'warn' },
  'Cuenta bloqueada': { label: 'BLOQUEADO', icon: 'danger' },
}

const BANNER_STYLES: Record<string, string> = {
  success: 'bg-emerald-50 border-emerald-200 text-emerald-900',
  info: 'bg-blue-50 border-blue-200 text-blue-900',
  warning: 'bg-amber-50 border-amber-200 text-amber-900',
  danger: 'bg-red-50 border-red-200 text-red-900',
}

const PAYMENT_TONE: Record<string, string> = {
  success: 'bg-emerald-100 text-emerald-800',
  warning: 'bg-amber-100 text-amber-800',
  danger: 'bg-red-100 text-red-800',
  info: 'bg-blue-100 text-blue-800',
  muted: 'bg-slate-200 text-slate-800',
}

const STATUS_BADGE: Record<string, string> = {
  active: 'bg-emerald-100 text-emerald-800',
  grace_period: 'bg-amber-100 text-amber-800',
  provisional_active: 'bg-blue-100 text-blue-800',
  suspended: 'bg-red-100 text-red-800',
  blocked: 'bg-slate-800 text-white',
  overdue: 'bg-orange-100 text-orange-800',
}

export const STATUS_LABELS: Record<string, string> = {
  active: 'Activa',
  grace_period: 'Periodo de gracia',
  overdue: 'Vencida',
  suspended: 'Suspendida',
  provisional_active: 'Provisional',
  blocked: 'Bloqueada',
  pending: 'Pendiente',
  paid: 'Pagada',
  pending_review: 'En revisión',
  approved: 'Aprobado',
  rejected: 'Rechazado',
  // reversed: pago que SÍ se había aprobado y luego se anuló (ver RevertApprovedPayment en el
  // backend) — sin esta entrada caía al código crudo, igual que pasaba con PAYMENT_REVERSED en
  // el timeline de eventos.
  reversed: 'Anulado',
}

/**
 * Estado de cada intento de pago (historial), con color — mismo criterio de badge que
 * invoiceStatusUI, pero sobre saas_payments.status (pending_review/approved/rejected/reversed/
 * pending), no sobre el status del ciclo.
 */
const PAYMENT_STATUS_UI: Record<string, { label: string; className: string }> = {
  pending_review: { label: 'En revisión', className: 'bg-blue-100 text-blue-800' },
  approved: { label: 'Aprobado', className: 'bg-emerald-100 text-emerald-700' },
  rejected: { label: 'Rechazado', className: 'bg-red-100 text-red-700' },
  reversed: { label: 'Anulado', className: 'bg-gray-100 text-gray-600' },
  pending: { label: 'Pendiente', className: 'bg-amber-100 text-amber-800' },
}

export function paymentStatusUI(status: string) {
  return (
    PAYMENT_STATUS_UI[status] ?? {
      label: STATUS_LABELS[status] ?? status,
      className: 'bg-gray-100 text-gray-600',
    }
  )
}

export function formatMoney(n: number, c = 'PEN') {
  return `${c === 'PEN' ? 'S/' : `${c} `}${formatNumber(n)}`
}

export function formatDate(iso: string) {
  try {
    return new Intl.DateTimeFormat('es-PE', { dateStyle: 'medium', timeZone: 'America/Lima' }).format(new Date(iso))
  } catch {
    return iso
  }
}

export function getUrgencyTier(hub: BillingHub): UrgencyTier {
  return (hub.billing_context?.urgency_tier ?? 'normal') as UrgencyTier
}

export function widgetAccentClass(tier: UrgencyTier, blocked?: boolean) {
  if (blocked || tier === 'blocked') return WIDGET_ACCENT.blocked
  return WIDGET_ACCENT[tier] ?? WIDGET_ACCENT.normal
}

export function paymentStatusShort(hub: BillingHub): { label: string; icon: 'ok' | 'warn' | 'danger' } {
  const raw = hub.billing_context?.current_payment_label ?? 'Pagado'
  if (raw.startsWith('Pendiente')) {
    return hub.billing_context?.has_real_debt
      ? { label: 'PENDIENTE', icon: 'warn' }
      : { label: 'AL DÍA', icon: 'ok' }
  }
  for (const [key, val] of Object.entries(PAYMENT_SHORT)) {
    if (raw === key || raw.toLowerCase().includes(key.toLowerCase())) return val
  }
  return { label: 'AL DÍA', icon: 'ok' }
}

export function nextPaymentDate(sub: TenantSubscriptionView) {
  return sub.next_billing_date || sub.end_date || ''
}

export function widgetTooltip(hub: BillingHub) {
  const sub = hub.subscription
  const pay = paymentStatusShort(hub)
  const days = sub.days_until_expiry
  return `Plan: ${sub.plan_name || '—'}\nPago: ${pay.label}\n${days >= 0 ? `${days} día(s) restantes` : 'Vencido'}`
}

export function bannerClass(variant: string) {
  return BANNER_STYLES[variant] ?? BANNER_STYLES.info
}

export function paymentToneClass(tone: string) {
  return PAYMENT_TONE[tone] ?? PAYMENT_TONE.muted
}

export function statusBadgeClass(status: string) {
  return STATUS_BADGE[status] ?? 'bg-gray-100 text-gray-700'
}

/**
 * Estado de cada período, en lenguaje del cliente (no el del backend).
 *
 * El `status` que manda el backend YA es el estado real del ciclo (fuente de verdad en
 * `saas_billing_cycles.status`) — ya no hace falta reinterpretarlo por cercanía de fecha: un
 * `pending` es deuda real aunque venza en meses (antes se disfrazaba de "Por vencer" y
 * chocaba con el "al día" de la cabecera), y `pending_review` es su propio estado real
 * (comprobante ya subido, esperando aprobación) — no una variante de "pending".
 */
export const INVOICE_STATUS_UI: Record<string, { label: string; badge: string; stripe: string }> = {
  pending: { label: 'Por pagar', badge: 'bg-amber-100 text-amber-800', stripe: 'border-l-amber-500' },
  pending_review: { label: 'En revisión', badge: 'bg-blue-100 text-blue-800', stripe: 'border-l-blue-500' },
  overdue: { label: 'Vencido', badge: 'bg-red-100 text-red-700', stripe: 'border-l-red-500' },
  paid: { label: 'Pagado', badge: 'bg-emerald-100 text-emerald-700', stripe: 'border-l-emerald-500' },
  rejected: { label: 'Anulado', badge: 'bg-gray-100 text-gray-600', stripe: 'border-l-gray-300' },
}

/** Estado del cobro tal como lo entiende el cliente. */
export function invoiceStatusUI(inv: { status: string; due_date?: string }) {
  return (
    INVOICE_STATUS_UI[inv.status] ?? {
      label: inv.status,
      badge: 'bg-gray-100 text-gray-600',
      stripe: 'border-l-gray-300',
    }
  )
}

/**
 * true si el cobro es deuda cobrable — `pending` u `overdue`. `pending_review` NO cuenta: ya
 * hay un comprobante subido esperando aprobación; el botón vuelve a aparecer solo si el admin
 * lo rechaza (ver RejectPayment en el backend, que devuelve el ciclo a pending/overdue).
 */
export function isInvoicePayableNow(inv: { status: string; due_date?: string }): boolean {
  return inv.status === 'pending' || inv.status === 'overdue'
}

/** Monto del período: plan + reconexión solo si el tenant está suspendido por mora. */
export function billingCyclePaymentTotal(
  inv: { amount: number; reconnection_fee: number },
  sub: Pick<TenantSubscriptionView, 'is_suspended' | 'tenant_status'>,
) {
  if (sub.is_suspended || sub.tenant_status === 'suspended') {
    return inv.amount + inv.reconnection_fee
  }
  return inv.amount
}

export function planAmountDisplay(hub: BillingHub) {
  const ctx = hub.billing_context
  if (ctx?.plan_amount && ctx.plan_amount > 0) return ctx.plan_amount
  const pending = hub.invoices.find(i => i.id === hub.subscription.pending_invoice_id)
  return pending?.amount ?? hub.subscription.pending_amount ?? 0
}

export function docProgressColor(percent: number, level: string) {
  if (level === 'exhausted' || percent >= 100) return 'bg-red-500'
  if (percent >= 90) return 'bg-amber-500'
  if (percent >= 80) return 'bg-amber-400'
  return 'bg-blue-500'
}

const CYCLE_LABELS: Record<string, string> = {
  monthly: 'Mensual',
  semiannual: 'Semestral',
  annual: 'Anual',
  yearly: 'Anual',
  lifetime: 'Vitalicio',
}

export function billingCycleLabel(cycle: string) {
  return CYCLE_LABELS[cycle] ?? cycle
}

/** Meses de cada ciclo, para saber si lo contratado coincide con el ciclo del plan. */
const CYCLE_MONTHS: Record<string, number> = {
  monthly: 1,
  semiannual: 6,
  annual: 12,
  yearly: 12,
}

/**
 * Período contratado. billing_cycle es el del PLAN: un plan mensual vendido por 3 meses
 * decía «Mensual» junto a un período de 3 meses. Si coinciden se usa la etiqueta de
 * siempre; si no, se dice la duración real, que es la que determina el próximo pago.
 */
export function contractedPeriodLabel(sub: {
  billing_cycle: string
  contracted_months?: number
  bonus_months?: number
}): string {
  const cycle = billingCycleLabel(sub.billing_cycle)
  const months = sub.contracted_months ?? 0
  const gift = (sub.bonus_months ?? 0) > 0 ? ` + ${sub.bonus_months} gratis` : ''
  if (sub.billing_cycle === 'lifetime' || months <= 0) return cycle
  if (CYCLE_MONTHS[sub.billing_cycle] === months) return cycle + gift
  return (months === 1 ? '1 mes' : `${months} meses`) + gift
}

export function formatBillingPeriod(periodEnd: string) {
  try {
    const d = new Date(periodEnd)
    const label = new Intl.DateTimeFormat('es-PE', {
      month: 'long',
      year: 'numeric',
      timeZone: 'America/Lima',
    }).format(d)
    return label.charAt(0).toUpperCase() + label.slice(1)
  } catch {
    return formatDate(periodEnd)
  }
}

export function sortInvoicesForBillingList<T extends { status: string; period_end: string }>(invoices: T[]): T[] {
  const rank = (s: string) => (s === 'overdue' ? 0 : s === 'pending' || s === 'pending_review' ? 1 : 2)
  return [...invoices].sort((a, b) => {
    const dr = rank(a.status) - rank(b.status)
    if (dr !== 0) return dr
    return new Date(b.period_end).getTime() - new Date(a.period_end).getTime()
  })
}

export function portalUrl(hub: BillingHub) {
  return hub.payment_config.portal_url_override?.trim() || hub.subscription.portal_url?.trim() || ''
}

/** Color del ícono de cada intento de pago en la línea de tiempo (HistoryTab), según su
 *  estado real (saas_payments.status) — no una aproximación por el texto del label. */
const PAYMENT_ICON_TONE: Record<string, string> = {
  approved: 'bg-emerald-50 text-emerald-600',
  pending_review: 'bg-blue-50 text-blue-600',
  rejected: 'bg-red-50 text-red-600',
  reversed: 'bg-gray-100 text-gray-500',
  pending: 'bg-amber-50 text-amber-600',
}

export function paymentIconTone(status: string) {
  return PAYMENT_ICON_TONE[status] ?? 'bg-gray-100 text-gray-400'
}

export type BillingContext = BillingContextView
