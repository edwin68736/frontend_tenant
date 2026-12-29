import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { toast } from 'sonner'
import { ArrowLeft, Mail, MapPin, Phone, Wallet } from 'lucide-react'
import RequireModule from '@/components/ui/RequireModule'
import { useAuth } from '@/contexts/AuthContext'
import { contactsService, type ContactActivity, type ContactProfile } from '@/services/contacts.service'
import { salesService, type Sale } from '@/services/sales.service'
import { receivablesService, type ReceivableRow } from '@/services/receivables.service'
import { cashbankService, type PaymentMethodRecord } from '@/services/cashbank.service'
import { CollectPaymentModal } from '@/components/receivables/CollectPaymentModal'
import { useBranchWriteGuard } from '@/hooks/useBranchWriteGuard'
import { formatDisplayDatePeru } from '@/utils/datesPeru'
import { formatSaleMoney } from '@/utils/formatMoney'
import { formatQty, formatCount } from '@/utils/formatNumber'

type Tab = 'resumen' | 'compras' | 'deudas' | 'cobros' | 'documentos' | 'datos'

export default function ContactProfilePage() {
  return (
    <RequireModule moduleKey="contacts">
      <ContactProfileContent />
    </RequireModule>
  )
}

function Kpi({ label, children, tone }: { label: string; children: React.ReactNode; tone?: 'red' | 'amber' }) {
  const color = tone === 'red' ? 'text-red-600' : tone === 'amber' ? 'text-amber-600' : 'text-gray-800'
  return (
    <div className="bg-white rounded-xl border border-gray-200 p-4">
      <p className="text-xs text-gray-500">{label}</p>
      <div className={`mt-1 text-lg font-bold ${color}`}>{children}</div>
    </div>
  )
}

/** Un monto por moneda, en líneas separadas: PEN y USD nunca se suman. */
function MoneyLines({ items, empty = '—' }: { items: { currency: string; amount: number }[]; empty?: string }) {
  if (items.length === 0) return <span className="text-gray-400">{empty}</span>
  return (
    <>
      {items.map((i) => (
        <div key={i.currency}>{formatSaleMoney(i.amount, i.currency)}</div>
      ))}
    </>
  )
}

function ContactProfileContent() {
  const { id } = useParams()
  const contactId = Number(id)
  const navigate = useNavigate()
  const { hasPermission } = useAuth()
  const { canWrite: writeOk } = useBranchWriteGuard()
  const [profile, setProfile] = useState<ContactProfile | null>(null)
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState<Tab>('resumen')
  const [activity, setActivity] = useState<ContactActivity | null>(null)

  const load = useCallback(async () => {
    if (!contactId) return
    setLoading(true)
    try {
      const p = await contactsService.profile(contactId)
      setProfile(p)
      // La actividad (pagos, cotizaciones, guías, productos) no bloquea la ficha: si falla, esas pestañas quedan vacías.
      if (!p.is_walkin) contactsService.activity(contactId, p.branch_id).then(setActivity).catch(() => setActivity(null))
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { error?: string } } })?.response?.data?.error
      toast.error(msg || 'No se pudo cargar el perfil del cliente')
      setProfile(null)
    } finally {
      setLoading(false)
    }
  }, [contactId])

  useEffect(() => {
    load()
  }, [load])

  if (loading) return <div className="p-8 text-center text-gray-400 text-sm">Cargando perfil…</div>
  if (!profile) {
    return (
      <div className="p-8 text-center text-sm text-gray-500">
        No se pudo abrir el perfil.{' '}
        <button type="button" className="text-blue-600 underline" onClick={() => navigate('/contacts')}>
          Volver a clientes
        </button>
      </div>
    )
  }

  const c = profile.contact
  const name = c.business_name || c.trade_name || '—'
  const debt = profile.debt
  const hasDebt = (debt?.by_currency.length ?? 0) > 0
  const overdue = (debt?.by_currency ?? []).some((d) => d.overdue > 0)
  const badge = !debt
    ? null
    : overdue
      ? { text: 'Vencido', cls: 'bg-red-100 text-red-700' }
      : hasDebt
        ? { text: 'Con deuda', cls: 'bg-amber-100 text-amber-700' }
        : { text: 'Al día', cls: 'bg-green-100 text-green-700' }

  const tabs: { key: Tab; label: string; show: boolean }[] = [
    { key: 'resumen', label: 'Resumen', show: !profile.is_walkin },
    { key: 'compras', label: 'Compras', show: profile.access.sales && !profile.is_walkin },
    { key: 'deudas', label: 'Deudas', show: profile.access.receivables && !profile.is_walkin },
    { key: 'cobros', label: 'Cobros', show: !!activity?.payments && !profile.is_walkin },
    { key: 'documentos', label: 'Cotizaciones y guías', show: (!!activity?.quotations || !!activity?.despatches) && !profile.is_walkin },
    { key: 'datos', label: 'Datos', show: true },
  ]
  const visibleTabs = tabs.filter((t) => t.show)
  const activeTab = visibleTabs.some((t) => t.key === tab) ? tab : visibleTabs[0].key

  return (
    <div className="w-full space-y-4">
      <Link to="/contacts" className="inline-flex items-center gap-1 text-sm text-gray-500 hover:text-gray-800">
        <ArrowLeft size={14} /> Clientes
      </Link>

      <div className="bg-white rounded-xl border border-gray-200 p-5 flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-xl font-bold text-gray-800">{name}</h1>
            {badge && <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${badge.cls}`}>{badge.text}</span>}
            {!c.active && <span className="text-xs px-2 py-0.5 rounded-full bg-gray-100 text-gray-500">Inactivo</span>}
          </div>
          <p className="text-sm text-gray-500">
            Documento {c.doc_number}
            {c.trade_name && c.trade_name !== name ? ` · ${c.trade_name}` : ''}
          </p>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-gray-600 pt-1">
            {c.phone && <span className="inline-flex items-center gap-1"><Phone size={13} /> {c.phone}</span>}
            {c.email && <span className="inline-flex items-center gap-1"><Mail size={13} /> {c.email}</span>}
            {c.address && <span className="inline-flex items-center gap-1"><MapPin size={13} /> {c.address}</span>}
          </div>
        </div>
        <p className="text-xs text-gray-400 max-w-xs text-right">
          {profile.access.sales || profile.access.receivables
            ? profile.branch_id === 0
              ? 'Compras y deuda de todas las sucursales.'
              : 'Compras y deuda de la sucursal activa. Pueden existir movimientos en otras sucursales.'
            : ''}
        </p>
      </div>

      {profile.is_walkin && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          «Cliente por defecto (Varios)» agrupa a todas las ventas anónimas, por eso no tiene perfil de compras ni deuda.
        </div>
      )}

      <div className="flex border-b border-gray-200">
        {visibleTabs.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            className={`px-4 py-2 text-sm font-medium -mb-px border-b-2 ${
              activeTab === t.key ? 'border-blue-600 text-blue-700' : 'border-transparent text-gray-500 hover:text-gray-800'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {activeTab === 'resumen' && <SummaryTab profile={profile} activity={activity} onGoDebts={() => setTab('deudas')} />}
      {activeTab === 'cobros' && <PaymentsTab activity={activity} />}
      {activeTab === 'documentos' && <DocumentsTab activity={activity} />}
      {activeTab === 'compras' && <PurchasesTab contactId={contactId} branchId={profile.branch_id} />}
      {activeTab === 'deudas' && (
        <DebtsTab
          aging={profile.debt?.aging ?? []}
          contactId={contactId}
          branchId={profile.branch_id}
          canCollect={profile.access.collect && writeOk && hasPermission('receivables.collect')}
          onChanged={load}
        />
      )}
      {activeTab === 'datos' && <DataTab profile={profile} />}
    </div>
  )
}

function SummaryTab({ profile, activity, onGoDebts }: { profile: ContactProfile; activity: ContactActivity | null; onGoDebts: () => void }) {
  const p = profile.purchases
  const d = profile.debt
  if (!p && !d) {
    return <p className="text-sm text-gray-500">Su rol no incluye ver compras ni deudas de clientes.</p>
  }
  const fmt = (v: string) => formatDisplayDatePeru(v)
  return (
    <div className="space-y-4">
      {p && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Kpi label="Total comprado (neto de notas de crédito)">
            <MoneyLines items={p.by_currency.map((x) => ({ currency: x.currency, amount: x.net }))} />
          </Kpi>
          <Kpi label="Compras">
            {p.by_currency.length === 0 ? <span className="text-gray-400">0</span> : p.by_currency.map((x) => (
              <div key={x.currency}>{x.count}{p.by_currency.length > 1 ? ` (${x.currency})` : ''}</div>
            ))}
          </Kpi>
          <Kpi label="Ticket promedio">
            <MoneyLines items={p.by_currency.map((x) => ({ currency: x.currency, amount: x.avg_ticket }))} />
          </Kpi>
          <Kpi label="Última compra">
            {p.last ? (
              <>
                <div>{fmt(p.last.date)}</div>
                <div className="text-xs font-normal text-gray-500">{p.last.number} · {formatSaleMoney(p.last.total, p.last.currency)}</div>
              </>
            ) : <span className="text-gray-400">Sin compras</span>}
          </Kpi>
        </div>
      )}
      {d && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Kpi label="Deuda total" tone={d.by_currency.length ? 'amber' : undefined}>
            <MoneyLines items={d.by_currency.map((x) => ({ currency: x.currency, amount: x.direct_due }))} empty="Sin deuda" />
          </Kpi>
          <Kpi label="Deuda vencida" tone={d.by_currency.some((x) => x.overdue > 0) ? 'red' : undefined}>
            <MoneyLines
              items={d.by_currency.filter((x) => x.overdue > 0).map((x) => ({ currency: x.currency, amount: x.overdue }))}
              empty="Nada vencido"
            />
            {d.max_days_overdue > 0 && <div className="text-xs font-normal text-gray-500">hasta {d.max_days_overdue} días de atraso</div>}
          </Kpi>
          <Kpi label="Próximo vencimiento">
            {d.next_due_date ? fmt(d.next_due_date) : <span className="text-gray-400">—</span>}
          </Kpi>
          <Kpi label="Pendiente en Banco de la Nación (detracción)">
            {d.spot_pending > 0 ? formatSaleMoney(d.spot_pending, 'PEN') : <span className="text-gray-400">—</span>}
          </Kpi>
        </div>
      )}
      {d && <CreditCard profile={profile} />}
      {d && (d.rate_missing_count > 0 || d.rate_estimated_count > 0) && (
        <p className="text-xs text-amber-700">Algunos documentos en USD no guardaron tipo de cambio: el equivalente en soles es referencial.</p>
      )}
      {activity?.top_products && activity.top_products.length > 0 && (
        <div className="bg-white rounded-xl border border-gray-200 p-4">
          <h3 className="font-semibold text-gray-800 mb-2 text-sm">Productos más comprados</h3>
          <table className="w-full text-sm">
            <thead className="text-xs text-gray-500">
              <tr><th className="text-left py-1">Producto</th><th className="text-right py-1">Veces</th><th className="text-right py-1">Cantidad</th><th className="text-right py-1">Última</th></tr>
            </thead>
            <tbody className="cascade-rows">
              {activity.top_products.map((t, i) => (
                <tr key={`${t.product_id ?? 0}-${i}`} className="border-t border-gray-100">
                  <td className="py-1.5">{t.description}</td>
                  <td className="py-1.5 text-right">{t.purchases}</td>
                  <td className="py-1.5 text-right">{formatQty(t.quantity)} {t.unit}</td>
                  <td className="py-1.5 text-right">{t.last_date.startsWith('0001') ? '—' : formatDisplayDatePeru(t.last_date)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {d && d.by_currency.length > 0 && (
        <button type="button" onClick={onGoDebts} className="text-sm text-blue-600 hover:underline inline-flex items-center gap-1">
          <Wallet size={14} /> Ver detalle de la deuda
        </button>
      )}
    </div>
  )
}

function CreditCard({ profile }: { profile: ContactProfile }) {
  const c = profile.contact
  const limit = c.credit_limit ?? 0
  const days = c.credit_days ?? 0
  const block = !!c.credit_block_overdue
  if (limit <= 0 && days <= 0 && !block) return null
  const used = profile.debt?.total_due_pen ?? 0
  const avail = Math.max(0, limit - used)
  const pct = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0
  return (
    <div className="bg-white rounded-xl border border-gray-200 p-4 text-sm">
      <h3 className="font-semibold text-gray-800 mb-2 text-sm">Crédito</h3>
      {limit > 0 && (
        <>
          <div className="flex justify-between text-gray-600">
            <span>Usado {formatSaleMoney(used, 'PEN')} de {formatSaleMoney(limit, 'PEN')}</span>
            <span className={used > limit ? 'text-red-600 font-semibold' : ''}>Disponible {formatSaleMoney(avail, 'PEN')}</span>
          </div>
          <div className="mt-1 h-2 rounded-full bg-gray-100 overflow-hidden">
            <div className={`h-full ${pct >= 100 ? 'bg-red-500' : pct >= 80 ? 'bg-amber-500' : 'bg-green-500'}`} style={{ width: `${pct}%` }} />
          </div>
          {profile.branch_id !== 0 && <p className="mt-1 text-xs text-gray-400">«Usado» es solo de esta sucursal; el límite se controla con la deuda de todas.</p>}
        </>
      )}
      <p className="mt-2 text-xs text-gray-500">
        {days > 0 ? `Plazo habitual: ${days} días. ` : ''}
        {block ? 'No se le vende a crédito mientras tenga deuda vencida.' : ''}
      </p>
    </div>
  )
}

const SALE_STATUS: Record<string, string> = { paid: 'Pagada', credit: 'Crédito', cancelled: 'Anulada', draft: 'Borrador' }

function PurchasesTab({ contactId, branchId }: { contactId: number; branchId: number }) {
  const [rows, setRows] = useState<Sale[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const perPage = 15

  useEffect(() => {
    let alive = true
    setLoading(true)
    salesService
      .list({
        contact_id: contactId,
        page,
        per_page: perPage,
        summary: '0',
        // Misma sucursal con la que se calcularon las tarjetas (0 = todas).
        branch_id: branchId === 0 ? 'all' : branchId,
      })
      .then((r) => {
        if (!alive) return
        setRows(r.data)
        setTotal(r.total)
      })
      .catch(() => alive && toast.error('Error al cargar las compras'))
      .finally(() => alive && setLoading(false))
    return () => {
      alive = false
    }
  }, [contactId, branchId, page])

  const pages = Math.max(1, Math.ceil(total / perPage))
  return (
    <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
      <table className="w-full text-sm">
        <thead className="bg-gray-50 text-xs text-gray-500 uppercase">
          <tr>
            <th className="px-4 py-2 text-left">Fecha</th>
            <th className="px-4 py-2 text-left">Comprobante</th>
            <th className="px-4 py-2 text-left">Estado</th>
            <th className="px-4 py-2 text-right">Total</th>
          </tr>
        </thead>
        <tbody className="cascade-rows">
          {loading && <tr><td colSpan={4} className="px-4 py-6 text-center text-gray-400">Cargando…</td></tr>}
          {!loading && rows.length === 0 && <tr><td colSpan={4} className="px-4 py-6 text-center text-gray-400">Sin compras registradas</td></tr>}
          {!loading && rows.map((s) => (
            <tr key={s.id} className="border-t border-gray-100">
              <td className="px-4 py-2">{formatDisplayDatePeru(s.issue_date)}</td>
              <td className="px-4 py-2">
                <span className="text-gray-800">{s.number}</span>
                <span className="ml-2 text-xs text-gray-400">{s.doc_type}</span>
              </td>
              <td className="px-4 py-2">
                <span className={`text-xs px-2 py-0.5 rounded-full ${s.status === 'cancelled' ? 'bg-red-100 text-red-700' : s.status === 'credit' ? 'bg-amber-100 text-amber-700' : 'bg-green-100 text-green-700'}`}>
                  {SALE_STATUS[s.status] ?? s.status}
                </span>
              </td>
              <td className="px-4 py-2 text-right">{formatSaleMoney(s.total, s.currency)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="flex items-center justify-between border-t border-gray-100 px-4 py-2 text-xs text-gray-500">
        <span>{formatCount(total)} comprobantes (incluye anulados y notas)</span>
        <div className="flex items-center gap-2">
          <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="px-2 py-1 rounded border border-gray-200 disabled:opacity-40">Anterior</button>
          <span>{page} / {pages}</span>
          <button type="button" disabled={page >= pages} onClick={() => setPage((p) => p + 1)} className="px-2 py-1 rounded border border-gray-200 disabled:opacity-40">Siguiente</button>
        </div>
      </div>
    </div>
  )
}

function DebtsTab({ aging, contactId, branchId, canCollect, onChanged }: { aging: NonNullable<ContactProfile['debt']>['aging']; contactId: number; branchId: number; canCollect: boolean; onChanged: () => void }) {
  const [rows, setRows] = useState<ReceivableRow[]>([])
  const [loading, setLoading] = useState(true)
  const [collectRow, setCollectRow] = useState<ReceivableRow | null>(null)
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethodRecord[]>([])

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await receivablesService.list({ contact_id: contactId, status: 'open', page_size: 200, ...(branchId > 0 ? { branch_id: branchId } : {}) })
      setRows(res.data.filter((r) => r.direct_due > 0.009))
    } catch {
      toast.error('Error al cargar las deudas')
    } finally {
      setLoading(false)
    }
  }, [contactId, branchId])

  useEffect(() => {
    load()
  }, [load])
  useEffect(() => {
    if (canCollect) cashbankService.listPaymentMethods().then(setPaymentMethods).catch(() => {})
  }, [canCollect])

  const sorted = useMemo(() => [...rows].sort((a, b) => Number(b.is_overdue) - Number(a.is_overdue)), [rows])

  return (
    <div className="space-y-3">
    {aging.length > 0 && (
      <div className="bg-white rounded-xl border border-gray-200 p-4">
        <h3 className="font-semibold text-gray-800 mb-2 text-sm">Antigüedad de la deuda</h3>
        <table className="w-full text-sm">
          <thead className="text-xs text-gray-500">
            <tr>
              <th className="text-left py-1">Moneda</th><th className="text-right py-1">Por vencer</th><th className="text-right py-1">1–30 días</th>
              <th className="text-right py-1">31–60</th><th className="text-right py-1">61–90</th><th className="text-right py-1">+90</th>
            </tr>
          </thead>
          <tbody className="cascade-rows">
            {aging.map((a) => (
              <tr key={a.currency} className="border-t border-gray-100">
                <td className="py-1.5">{a.currency}</td>
                <td className="py-1.5 text-right">{formatSaleMoney(a.not_due, a.currency)}</td>
                <td className="py-1.5 text-right">{formatSaleMoney(a.d1_30, a.currency)}</td>
                <td className="py-1.5 text-right">{formatSaleMoney(a.d31_60, a.currency)}</td>
                <td className="py-1.5 text-right">{formatSaleMoney(a.d61_90, a.currency)}</td>
                <td className={`py-1.5 text-right ${a.d90_plus > 0 ? 'text-red-600 font-semibold' : ''}`}>{formatSaleMoney(a.d90_plus, a.currency)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )}
    <div className="bg-white rounded-xl border border-gray-200 overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="bg-gray-50 text-xs text-gray-500 uppercase">
          <tr>
            <th className="px-4 py-2 text-left">Comprobante</th>
            <th className="px-4 py-2 text-left">Emisión</th>
            <th className="px-4 py-2 text-left">Vence</th>
            <th className="px-4 py-2 text-right">Total</th>
            <th className="px-4 py-2 text-right">Cobrado</th>
            <th className="px-4 py-2 text-right">Saldo</th>
            <th className="px-4 py-2" />
          </tr>
        </thead>
        <tbody className="cascade-rows">
          {loading && <tr><td colSpan={7} className="px-4 py-6 text-center text-gray-400">Cargando…</td></tr>}
          {!loading && sorted.length === 0 && <tr><td colSpan={7} className="px-4 py-6 text-center text-gray-400">Sin deuda pendiente</td></tr>}
          {!loading && sorted.map((r) => {
            const due = r.next_installment_due ?? r.due_date
            return (
              <tr key={r.sale_id} className="border-t border-gray-100">
                <td className="px-4 py-2">{r.sale_number}</td>
                <td className="px-4 py-2">{formatDisplayDatePeru(r.issue_date)}</td>
                <td className="px-4 py-2">
                  {due ? formatDisplayDatePeru(due) : '—'}
                  {r.is_overdue && <span className="ml-2 text-xs px-2 py-0.5 rounded-full bg-red-100 text-red-700">Vencida</span>}
                </td>
                <td className="px-4 py-2 text-right">{formatSaleMoney(r.direct_target, r.currency)}</td>
                <td className="px-4 py-2 text-right">{formatSaleMoney(r.direct_paid, r.currency)}</td>
                <td className="px-4 py-2 text-right font-semibold">{formatSaleMoney(r.direct_due, r.currency)}</td>
                <td className="px-4 py-2 text-right">
                  {canCollect && (
                    <button type="button" onClick={() => setCollectRow(r)} className="px-3 py-1 rounded-lg bg-blue-600 text-white text-xs hover:bg-blue-700">
                      Cobrar
                    </button>
                  )}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      {collectRow && (
        <CollectPaymentModal
          row={collectRow}
          paymentMethods={paymentMethods}
          onClose={() => setCollectRow(null)}
          onSuccess={() => {
            setCollectRow(null)
            load()
            onChanged()
          }}
        />
      )}
    </div>
    </div>
  )
}

const QUOTE_STATUS: Record<string, string> = { draft: 'Pendiente', converted: 'Convertida' }
const DESPATCH_STATUS: Record<string, string> = { pending: 'Pendiente', accepted: 'Aceptada', rejected: 'Rechazada', error: 'Con error' }

function PaymentsTab({ activity }: { activity: ContactActivity | null }) {
  const pays = activity?.payments ?? []
  const pre = activity?.prepayments ?? []
  return (
    <div className="space-y-3">
      {pre.length > 0 && (
        <div className="rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-800">
          <p className="font-semibold mb-1">Anticipos disponibles</p>
          {pre.map((v) => (
            <div key={v.sale_id}>{v.number}: saldo {formatSaleMoney(v.balance, v.currency)} de {formatSaleMoney(v.original, v.currency)}</div>
          ))}
        </div>
      )}
      <div className="bg-white rounded-xl border border-gray-200 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-xs text-gray-500 uppercase">
            <tr><th className="px-4 py-2 text-left">Fecha</th><th className="px-4 py-2 text-left">Comprobante</th><th className="px-4 py-2 text-left">Método</th><th className="px-4 py-2 text-left">Referencia</th><th className="px-4 py-2 text-right">Monto</th></tr>
          </thead>
          <tbody className="cascade-rows">
            {pays.length === 0 && <tr><td colSpan={5} className="px-4 py-6 text-center text-gray-400">Sin pagos registrados</td></tr>}
            {pays.map((p, i) => (
              <tr key={`${p.sale_id}-${i}`} className="border-t border-gray-100">
                <td className="px-4 py-2">{formatDisplayDatePeru(p.date)}</td>
                <td className="px-4 py-2">{p.sale_number}</td>
                <td className="px-4 py-2 capitalize">{p.method}</td>
                <td className="px-4 py-2 text-gray-500">{p.reference || '—'}</td>
                <td className="px-4 py-2 text-right">{formatSaleMoney(p.amount, p.currency)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="border-t border-gray-100 px-4 py-2 text-xs text-gray-500">Últimos 50 pagos (no incluye la parte a crédito ni la detracción).</p>
      </div>
    </div>
  )
}

function DocumentsTab({ activity }: { activity: ContactActivity | null }) {
  const quotes = activity?.quotations
  const desp = activity?.despatches
  return (
    <div className="grid lg:grid-cols-2 gap-4">
      {quotes && (
        <div className="bg-white rounded-xl border border-gray-200 p-4">
          <h3 className="font-semibold text-gray-800 mb-2 text-sm">Cotizaciones</h3>
          {quotes.length === 0 && <p className="text-sm text-gray-500">Sin cotizaciones</p>}
          <ul className="divide-y divide-gray-100 text-sm">
            {quotes.map((q) => (
              <li key={q.id} className="py-2 flex items-center justify-between gap-2">
                <span>{q.number} <span className="text-xs text-gray-400">{formatDisplayDatePeru(q.issue_date)}</span></span>
                <span className="flex items-center gap-2">
                  <span className="text-xs px-2 py-0.5 rounded-full bg-gray-100 text-gray-600">{QUOTE_STATUS[q.status] ?? q.status}</span>
                  {formatSaleMoney(q.total, q.currency)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {desp && (
        <div className="bg-white rounded-xl border border-gray-200 p-4">
          <h3 className="font-semibold text-gray-800 mb-2 text-sm">Guías de remisión</h3>
          {desp.length === 0 && <p className="text-sm text-gray-500">Sin guías vinculadas a sus ventas</p>}
          <ul className="divide-y divide-gray-100 text-sm">
            {desp.map((d) => (
              <li key={d.id} className="py-2 flex items-center justify-between gap-2">
                <span>{d.number} <span className="text-xs text-gray-400">{formatDisplayDatePeru(d.issue_date)}</span></span>
                <span className="text-xs px-2 py-0.5 rounded-full bg-gray-100 text-gray-600">{DESPATCH_STATUS[d.status] ?? d.status}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

function DataTab({ profile }: { profile: ContactProfile }) {
  const c = profile.contact
  const [full, setFull] = useState(c)
  useEffect(() => {
    // La ficha completa (direcciones y personas de contacto) viene de GET /contacts/:id.
    contactsService.get(c.id).then(setFull).catch(() => {})
  }, [c.id])
  const addresses = full.addresses ?? []
  const persons = full.contact_persons ?? []
  return (
    <div className="grid md:grid-cols-2 gap-4">
      <div className="bg-white rounded-xl border border-gray-200 p-4">
        <h3 className="font-semibold text-gray-800 mb-2 text-sm">Direcciones</h3>
        {addresses.length === 0 && <p className="text-sm text-gray-500">{c.address || 'Sin direcciones registradas'}</p>}
        <ul className="space-y-2 text-sm">
          {addresses.map((a, i) => (
            <li key={a.id ?? i}>
              <span className="font-medium">{a.label || 'Dirección'}</span>
              {a.is_primary && <span className="ml-2 text-xs px-2 py-0.5 rounded-full bg-blue-100 text-blue-700">Principal</span>}
              <div className="text-gray-600">{a.address}</div>
            </li>
          ))}
        </ul>
      </div>
      <div className="bg-white rounded-xl border border-gray-200 p-4">
        <h3 className="font-semibold text-gray-800 mb-2 text-sm">Personas de contacto</h3>
        {persons.length === 0 && <p className="text-sm text-gray-500">Sin personas de contacto</p>}
        <ul className="space-y-2 text-sm">
          {persons.map((p, i) => (
            <li key={p.id ?? i}>
              <span className="font-medium">{p.name}</span>
              {p.relationship && <span className="text-gray-500"> · {p.relationship}</span>}
              <div className="text-gray-600">{[p.phone, p.email].filter(Boolean).join(' · ')}</div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
