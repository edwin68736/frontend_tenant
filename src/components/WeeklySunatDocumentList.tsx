import { useEffect, useState } from 'react'
import { Check } from 'lucide-react'
import { billingService, type WeeklySunatDocuments } from '@/services/billing.service'
import { formatNumber, formatCount } from '@/utils/formatNumber'

const TYPE_LABELS: Record<string, string> = {
  '01': 'Factura',
  '03': 'Boleta',
  '07': 'Nota de crédito',
  '08': 'Nota de débito',
  '09': 'Guía remitente',
  '31': 'Guía transportista',
}

/** La fecha de emisión llega como día + hora; solo se muestra el día, sin convertir zona horaria. */
const shortDate = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`

const money = (currency: string, total: number) =>
  `${!currency || currency === 'PEN' ? 'S/' : currency} ${formatNumber(total)}`

const isDespatch = (code: string) => code === '09' || code === '31'

/** Tabla de comprobantes de la semana (paginada) dentro del aviso semanal. */
export default function WeeklySunatDocumentList() {
  const [page, setPage] = useState(1)
  const [data, setData] = useState<WeeklySunatDocuments | null>(null)
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setFailed(false)
    billingService
      .getWeeklySunatDocuments(page)
      .then((r) => !cancelled && setData(r))
      .catch(() => !cancelled && setFailed(true))
      .finally(() => !cancelled && setLoading(false))
    return () => {
      cancelled = true
    }
  }, [page])

  if (failed) return <p className="text-xs text-gray-500 text-center">No se pudo cargar el detalle.</p>
  if (!data) return <p className="text-xs text-gray-400 text-center">Cargando comprobantes…</p>
  if (data.total === 0) return null

  const pages = Math.max(1, Math.ceil(data.total / data.per_page))
  const th = 'px-3 py-2.5 text-left text-xs font-semibold text-gray-700 whitespace-nowrap'

  return (
    <div className="w-full text-left space-y-2">
      <div className={`overflow-x-auto rounded-xl border border-gray-200 bg-white shadow-sm ${loading ? 'opacity-50' : ''}`}>
        <table className="w-full min-w-[600px] text-sm">
          <thead className="bg-green-50/70">
            <tr>
              <th className={th}>Comprobante</th>
              <th className={th}>Fecha</th>
              <th className={th}>Tipo</th>
              <th className={th}>Cliente / Razón Social</th>
              <th className={`${th} text-right`}>Monto</th>
              <th className={th}>Estado</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {data.items.map((d) => (
              <tr key={`${d.doc_code}-${d.series}-${d.number}`}>
                <td className="px-3 py-2.5 font-bold text-gray-900 whitespace-nowrap">
                  {d.series}-{String(d.number).padStart(8, '0')}
                </td>
                <td className="px-3 py-2.5 text-gray-700 whitespace-nowrap">{shortDate(d.issue_date)}</td>
                <td className="px-3 py-2.5 whitespace-nowrap">
                  <span className="inline-block rounded-full bg-green-50 px-2.5 py-0.5 text-xs font-semibold text-green-700">
                    {TYPE_LABELS[d.doc_code] ?? d.doc_code}
                  </span>
                </td>
                <td className="px-3 py-2.5 text-gray-700 max-w-[200px] truncate" title={d.customer || undefined}>
                  {d.customer || '—'}
                </td>
                <td className="px-3 py-2.5 text-right tabular-nums text-gray-800 whitespace-nowrap">
                  {isDespatch(d.doc_code) ? '—' : money(d.currency, d.total)}
                </td>
                <td className="px-3 py-2.5 whitespace-nowrap">
                  {d.voided ? (
                    <span className="text-xs font-semibold text-gray-500">Anulado</span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full bg-green-50 px-2.5 py-0.5 text-xs font-semibold text-green-700">
                      <Check size={13} strokeWidth={3} /> Aceptado
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between gap-2 text-xs text-gray-500">
        <span>
          {formatCount(data.total)} comprobante{data.total === 1 ? '' : 's'}
        </span>
        {pages > 1 && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPage((p) => p - 1)}
              disabled={loading || page <= 1}
              className="px-3 py-1.5 rounded-lg border border-gray-200 bg-white disabled:opacity-40"
            >
              Anterior
            </button>
            <span>
              {page} / {pages}
            </span>
            <button
              type="button"
              onClick={() => setPage((p) => p + 1)}
              disabled={loading || page >= pages}
              className="px-3 py-1.5 rounded-lg border border-gray-200 bg-white disabled:opacity-40"
            >
              Siguiente
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
