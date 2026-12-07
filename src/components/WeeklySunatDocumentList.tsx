import { useEffect, useState } from 'react'
import { billingService, type WeeklySunatDocuments } from '@/services/billing.service'

const TYPE_LABELS: Record<string, [string, string]> = {
  '01': ['Factura', 'Facturas'],
  '03': ['Boleta', 'Boletas'],
  '07': ['Nota de crédito', 'Notas de crédito'],
  '08': ['Nota de débito', 'Notas de débito'],
  '09': ['Guía remitente', 'Guías remitente'],
  '31': ['Guía transportista', 'Guías transportista'],
}

/** La fecha de emisión llega como día + hora; solo se muestra el día, sin convertir zona horaria. */
const shortDate = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`

const money = (currency: string, total: number) =>
  `${!currency || currency === 'PEN' ? 'S/' : currency} ${total.toFixed(2)}`

/** Resumen por tipo y comprobantes de la semana, paginados, dentro del aviso semanal. */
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

  return (
    <div className="w-full text-left space-y-2">
      <div className="flex flex-wrap justify-center gap-1.5">
        {Object.entries(data.by_type)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([code, n]) => (
            <span key={code} className="rounded-full bg-green-50 text-green-700 text-xs font-medium px-2.5 py-1">
              {n} {TYPE_LABELS[code]?.[n === 1 ? 0 : 1] ?? code}
            </span>
          ))}
      </div>

      <ul className={`divide-y divide-gray-100 rounded-xl border border-gray-100 ${loading ? 'opacity-50' : ''}`}>
        {data.items.map((d) => (
          <li key={`${d.doc_code}-${d.series}-${d.number}`} className="flex items-center justify-between gap-3 px-3 py-2">
            <div className="min-w-0">
              <p className="text-sm font-medium text-gray-800">
                {d.series}-{String(d.number).padStart(8, '0')}
              </p>
              <p className="text-xs text-gray-500 truncate">
                {shortDate(d.issue_date)} · {TYPE_LABELS[d.doc_code]?.[0] ?? d.doc_code}
                {d.customer ? ` · ${d.customer}` : ''}
              </p>
            </div>
            <div className="shrink-0 text-right">
              {d.doc_code !== '09' && d.doc_code !== '31' && (
                <p className="text-sm tabular-nums text-gray-800">{money(d.currency, d.total)}</p>
              )}
              <p className={`text-[11px] font-medium ${d.voided ? 'text-gray-500' : 'text-green-600'}`}>
                {d.voided ? 'Anulado' : 'Aceptado'}
              </p>
            </div>
          </li>
        ))}
      </ul>

      {pages > 1 && (
        <div className="flex items-center justify-between text-xs text-gray-500">
          <button
            type="button"
            onClick={() => setPage((p) => p - 1)}
            disabled={loading || page <= 1}
            className="px-3 py-1.5 rounded-lg border border-gray-200 disabled:opacity-40"
          >
            Anterior
          </button>
          <span>
            Página {page} de {pages} · {data.total} comprobantes
          </span>
          <button
            type="button"
            onClick={() => setPage((p) => p + 1)}
            disabled={loading || page >= pages}
            className="px-3 py-1.5 rounded-lg border border-gray-200 disabled:opacity-40"
          >
            Siguiente
          </button>
        </div>
      )}
    </div>
  )
}
