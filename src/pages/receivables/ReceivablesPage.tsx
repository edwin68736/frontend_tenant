import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Search, Wallet, AlertCircle, Building2, FileText, FileDown, FileSpreadsheet } from 'lucide-react'
import RequireModule from '@/components/ui/RequireModule'
import { useAuth } from '@/contexts/AuthContext'
import { Modal } from '@/components/ui/Modal'
import {
  receivablesService,
  type AccountStatement,
  type ReceivableRow,
  type ReceivablesSummary,
} from '@/services/receivables.service'
import { cashbankService, type PaymentMethodRecord } from '@/services/cashbank.service'
import { formatDisplayDatePeru } from '@/utils/datesPeru'
import { formatSaleMoney } from '@/utils/formatMoney'
import { exportReceivablesExcel, exportReceivablesPdf } from '@/utils/receivablesExport'
import { CollectPaymentModal } from '@/components/receivables/CollectPaymentModal'
import { useBranchWriteGuard } from '@/hooks/useBranchWriteGuard'
import { formatNumber, formatCount } from '@/utils/formatNumber'

export default function ReceivablesPage() {
  return (
    <RequireModule moduleKey="sales">
      <ReceivablesContent />
    </RequireModule>
  )
}

function ReceivablesContent() {
  const { hasPermission } = useAuth()
  const { canWrite: writeOk } = useBranchWriteGuard()
  const canCollect = (writeOk && hasPermission('receivables.collect'))
  const canConfirmBn = (writeOk && hasPermission('receivables.confirm_bn'))
  const [rows, setRows] = useState<ReceivableRow[]>([])
  const [summary, setSummary] = useState<ReceivablesSummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [statusFilter, setStatusFilter] = useState('open')
  const [search, setSearch] = useState('')
  // Filtros con los que se cargó la tabla que se ve (el buscador solo aplica al enviar el formulario):
  // las exportaciones usan estos, no lo que esté a medio escribir.
  const [applied, setApplied] = useState({ status: 'open', search: '' })
  const [exporting, setExporting] = useState<'pdf' | 'excel' | null>(null)
  const [collectRow, setCollectRow] = useState<ReceivableRow | null>(null)
  const [statement, setStatement] = useState<AccountStatement | null>(null)
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethodRecord[]>([])

  const load = async () => {
    setLoading(true)
    try {
      const [listRes, sum] = await Promise.all([
        receivablesService.list({ status: statusFilter, search: search || undefined, page_size: 100 }),
        receivablesService.summary(),
      ])
      setRows(listRes.data)
      setSummary(sum)
      setApplied({ status: statusFilter, search })
    } catch {
      toast.error('Error al cargar cuentas por cobrar')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [statusFilter])

  useEffect(() => {
    cashbankService.listPaymentMethods().then(setPaymentMethods).catch(() => {})
  }, [])

  const STATUS_LABELS: Record<string, string> = {
    open: 'Abiertas',
    overdue: 'Vencidas',
    bn_pending: 'BN pendiente',
    all: 'Todas',
  }

  /** Exporta TODAS las filas del filtro aplicado (la tabla trae solo las primeras 100). */
  const handleExport = async (kind: 'pdf' | 'excel') => {
    setExporting(kind)
    try {
      const { data } = await receivablesService.list({
        status: applied.status,
        search: applied.search || undefined,
        page: 1,
        page_size: 100000,
      })
      if (data.length === 0) {
        toast.error('No hay cuentas por cobrar para exportar')
        return
      }
      if (kind === 'pdf') {
        await exportReceivablesPdf(data, { statusLabel: STATUS_LABELS[applied.status] ?? applied.status, search: applied.search })
      } else {
        await exportReceivablesExcel(data)
      }
      toast.success(kind === 'pdf' ? 'PDF descargado' : 'Excel descargado')
    } catch {
      toast.error('Error al exportar')
    } finally {
      setExporting(null)
    }
  }

  const openStatement = async (contactId: number) => {
    try {
      const stmt = await receivablesService.statement(contactId)
      setStatement(stmt)
    } catch {
      toast.error('No se pudo cargar el estado de cuenta')
    }
  }

  const handleBnConfirm = async (row: ReceivableRow, status: 'confirmed' | 'rejected') => {
    const reference =
      status === 'confirmed'
        ? window.prompt('Referencia / N° operación BN (opcional)') ?? ''
        : ''
    try {
      await receivablesService.confirmBn(row.sale_id, status, reference || undefined)
      toast.success(status === 'confirmed' ? 'Detracción BN confirmada' : 'Detracción marcada como rechazada')
      load()
    } catch (e: unknown) {
      const msg = e && typeof e === 'object' && 'response' in e
        ? (e as { response?: { data?: { error?: string } } }).response?.data?.error
        : undefined
      toast.error(msg || 'Error al confirmar BN')
    }
  }

  return (
    <div className="p-4 md:p-6 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-gray-800 flex items-center gap-2">
            <Wallet size={22} className="text-emerald-600" />
            Cuentas por cobrar
          </h1>
          <p className="text-sm text-gray-500">
            Cobros de ventas a crédito (cuotas), saldo pendiente y detracción SPOT
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <select
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value)}
            className="border rounded-lg px-3 py-2 text-sm"
          >
            <option value="open">Abiertas</option>
            <option value="overdue">Vencidas</option>
            <option value="bn_pending">BN pendiente</option>
            <option value="all">Todas</option>
          </select>
          <form
            className="flex gap-2"
            onSubmit={e => {
              e.preventDefault()
              load()
            }}
          >
            <input
              type="search"
              placeholder="Buscar cliente o comprobante"
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="border rounded-lg px-3 py-2 text-sm w-48"
            />
            <button type="submit" className="px-3 py-2 bg-gray-100 rounded-lg hover:bg-gray-200">
              <Search size={16} />
            </button>
          </form>
          <button
            type="button"
            onClick={() => void handleExport('excel')}
            disabled={loading || rows.length === 0 || exporting !== null}
            className="flex items-center gap-2 px-3 py-2 bg-green-600 text-white rounded-lg text-sm font-medium hover:opacity-90 disabled:opacity-50"
          >
            <FileSpreadsheet size={14} /> Exportar a Excel
          </button>
          <button
            type="button"
            onClick={() => void handleExport('pdf')}
            disabled={loading || rows.length === 0 || exporting !== null}
            className="flex items-center gap-2 px-3 py-2 bg-red-600 text-white rounded-lg text-sm font-medium hover:opacity-90 disabled:opacity-50"
          >
            <FileDown size={14} /> Exportar a PDF
          </button>
        </div>
      </div>

      {summary && (
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          <KpiCard
            label="Saldo directo"
            value={
              summary.by_currency && summary.by_currency.length > 0
                ? summary.by_currency.map(c => formatSaleMoney(c.direct_due, c.currency)).join(' + ')
                : `S/ ${formatNumber(summary.total_direct_due)}`
            }
          />
          {(summary.by_currency ?? []).some(c => c.currency !== 'PEN') && (
            <KpiCard
              label={`Saldo total en soles (US$ al TC de cada documento)${
                (summary.rate_estimated_count ?? 0) > 0 ? ` · ${formatCount(summary.rate_estimated_count)} con TC del día` : ''
              }${(summary.rate_missing_count ?? 0) > 0 ? ` · ${formatCount(summary.rate_missing_count)} sin TC` : ''}`}
              value={formatSaleMoney(summary.total_direct_due_pen ?? summary.total_direct_due, 'PEN')}
            />
          )}
          <KpiCard label="SPOT pendiente BN" value={`S/ ${formatNumber(summary.total_spot_pending)}`} />
          <KpiCard label="Documentos abiertos" value={String(summary.count_open)} />
          <KpiCard label="Vencidos" value={String(summary.count_overdue)} accent="red" />
          <KpiCard label="BN por confirmar" value={String(summary.count_bn_pending)} accent="amber" />
        </div>
      )}

      <div className="bg-white rounded-xl border border-gray-100 overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-gray-400">Cargando…</div>
        ) : rows.length === 0 ? (
          <div className="p-8 text-center text-gray-400">No hay cuentas por cobrar con los filtros actuales</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-left text-xs uppercase text-gray-500">
                <tr>
                  <th className="px-4 py-3">Comprobante</th>
                  <th className="px-4 py-3">Cliente</th>
                  <th className="px-4 py-3">Vencimiento</th>
                  <th className="px-4 py-3">Cuotas</th>
                  <th className="px-4 py-3 text-right">Neto / Total</th>
                  <th className="px-4 py-3 text-right">Cobrado</th>
                  <th className="px-4 py-3 text-right">Saldo</th>
                  <th className="px-4 py-3 text-right">SPOT BN</th>
                  <th className="px-4 py-3">Acciones</th>
                </tr>
              </thead>
              <tbody className="cascade-rows divide-y divide-gray-50">
                {rows.map(row => (
                  <tr key={row.sale_id} className={row.is_overdue ? 'bg-red-50/40' : ''}>
                    <td className="px-4 py-3 font-mono text-xs">{row.sale_number}</td>
                    <td className="px-4 py-3">
                      <div className="font-medium">{row.contact_name || '—'}</div>
                      <div className="text-xs text-gray-400">{row.contact_doc_number}</div>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {row.due_date ? formatDisplayDatePeru(row.due_date) : '—'}
                      {row.is_overdue && (
                        <span className="ml-1 text-red-600 inline-flex items-center gap-0.5">
                          <AlertCircle size={12} /> Vencido
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-gray-600">
                      {(row.installments?.length ?? 0) > 0 ? (
                        <span>
                          {row.installments_pending ?? 0} pend. / {row.installments!.length}
                          {row.status === 'credit' ? (
                            <span className="block text-[10px] text-amber-700">A crédito</span>
                          ) : null}
                        </span>
                      ) : row.status === 'credit' || row.payment_condition_code === 'credit' ? (
                        <span className="text-amber-700">Crédito</span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {row.has_detraccion ? (
                        <span title="Neto cobrable">{formatSaleMoney(row.direct_target, row.currency)}</span>
                      ) : (
                        <span>{formatSaleMoney(row.total, row.currency)}</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right text-gray-600">{formatSaleMoney(row.direct_paid, row.currency)}</td>
                    <td className="px-4 py-3 text-right font-semibold text-emerald-700">
                      {row.direct_due > 0 ? formatSaleMoney(row.direct_due, row.currency) : '—'}
                    </td>
                    <td className="px-4 py-3 text-right text-xs">
                      {row.spot_pending > 0 ? (
                        <span className="text-amber-700">
                          S/ {formatNumber(row.spot_pending)}
                          <br />
                          <span className="text-gray-400">{row.bn_confirmation_status}</span>
                        </span>
                      ) : row.has_detraccion ? (
                        <span className={row.bn_confirmation_status === 'self_pending' ? 'text-amber-700' : 'text-green-600'}>
                          {row.bn_confirmation_status === 'self_pending' ? 'Autodetracción' : row.bn_confirmation_status || '—'}
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        {row.direct_due > 0 && canCollect && (
                          <button
                            type="button"
                            onClick={() => setCollectRow(row)}
                            className="text-xs px-2 py-1 bg-emerald-600 text-white rounded-md hover:bg-emerald-700"
                          >
                            Cobrar
                          </button>
                        )}
                        {row.spot_pending > 0 && row.bn_confirmation_status === 'pending' && canConfirmBn && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleBnConfirm(row, 'confirmed')}
                              className="text-xs px-2 py-1 bg-blue-600 text-white rounded-md"
                            >
                              Confirmar BN
                            </button>
                            <button
                              type="button"
                              onClick={() => handleBnConfirm(row, 'rejected')}
                              className="text-xs px-2 py-1 bg-gray-200 rounded-md"
                            >
                              Rechazar
                            </button>
                          </>
                        )}
                        {row.contact_id > 0 && (
                          <button
                            type="button"
                            onClick={() => openStatement(row.contact_id)}
                            className="text-xs px-2 py-1 border rounded-md flex items-center gap-1"
                          >
                            <FileText size={12} /> Estado cuenta
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {collectRow && (
        <CollectPaymentModal
          row={collectRow}
          paymentMethods={paymentMethods}
          onClose={() => setCollectRow(null)}
          onSuccess={() => {
            setCollectRow(null)
            load()
          }}
        />
      )}

      <Modal open={!!statement} onClose={() => setStatement(null)} contentClassName="max-w-3xl">
        {statement && (
          <div className="space-y-4">
            <div className="flex items-center gap-2 border-b pb-3">
              <Building2 size={18} className="text-gray-500" />
              <div>
                <h3 className="font-bold">{statement.contact_name}</h3>
                <p className="text-xs text-gray-500">
                  Estado de cuenta — saldo directo {formatSaleMoney(statement.total_due, 'PEN')}
                  {(statement.total_due_by_currency ?? []).some(c => c.currency !== 'PEN')
                    ? ` (${(statement.total_due_by_currency ?? []).map(c => formatSaleMoney(c.direct_due, c.currency)).join(' + ')}; los US$ al TC de cada documento)`
                    : ''}
                </p>
                {statement.spot_pending > 0 && (
                  <p className="text-xs text-amber-700">SPOT BN pendiente: S/ {formatNumber(statement.spot_pending)}</p>
                )}
              </div>
            </div>
            <div className="overflow-x-auto max-h-96">
              <table className="w-full text-sm">
                <thead className="text-xs text-gray-500 uppercase">
                  <tr>
                    <th className="text-left py-2">Fecha</th>
                    <th className="text-left py-2">Descripción</th>
                    <th className="text-left py-2">Caja</th>
                    <th className="text-right py-2">Cargo</th>
                    <th className="text-right py-2">Abono</th>
                    <th className="text-right py-2">Saldo (S/)</th>
                  </tr>
                </thead>
                <tbody className="cascade-rows">
                  {statement.lines.map((line, i) => (
                    <tr key={i} className="border-t border-gray-50">
                      <td className="py-2 text-xs">{formatDisplayDatePeru(line.date)}</td>
                      <td className="py-2">{line.description}</td>
                      <td className="py-2 text-xs text-gray-500">
                        {line.type === 'payment' && line.cash_session_id ? `#${line.cash_session_id}` : '—'}
                      </td>
                      <td className="py-2 text-right">
                        {line.debit > 0 ? formatSaleMoney(line.debit, line.currency) : ''}
                        {line.debit > 0 && line.currency === 'USD' ? <span className="block text-[10px] text-gray-400">≈ S/ {formatNumber(line.debit_pen ?? 0)}</span> : null}
                      </td>
                      <td className="py-2 text-right">
                        {line.credit > 0 ? formatSaleMoney(line.credit, line.currency) : ''}
                        {line.credit > 0 && line.currency === 'USD' ? <span className="block text-[10px] text-gray-400">≈ S/ {formatNumber(line.credit_pen ?? 0)}</span> : null}
                      </td>
                      <td className="py-2 text-right font-medium">S/ {formatNumber(line.balance)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}

function KpiCard({ label, value, accent }: { label: string; value: string; accent?: 'red' | 'amber' }) {
  const color =
    accent === 'red' ? 'text-red-700' : accent === 'amber' ? 'text-amber-700' : 'text-gray-800'
  return (
    <div className="bg-white border border-gray-100 rounded-xl p-4">
      <p className="text-xs text-gray-500">{label}</p>
      <p className={`text-lg font-bold ${color}`}>{value}</p>
    </div>
  )
}
