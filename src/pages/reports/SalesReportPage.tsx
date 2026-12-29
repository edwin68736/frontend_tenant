import { reportDueDateISO } from '@/utils/reportDueDate'
import { useEffect, useMemo, useRef, useState } from 'react'
import axios from 'axios'
import { Search } from 'lucide-react'
import { FileDown, FileSpreadsheet } from 'lucide-react'
import { toast } from 'sonner'
import { salesService, type Sale, type SaleListSummary, type SaleListCurrencySummary } from '@/services/sales.service'
import { formatSaleMoney, saleCurrencySymbol } from '@/utils/formatMoney'
import { companyService } from '@/services/company.service'
import { cashbankService, type PaymentMethodRecord } from '@/services/cashbank.service'
import { exportTableToPdf, type ExportColumn as PdfExportColumn } from '@/utils/exportPdf'
import { OnlyCancelledSwitch } from '@/components/ui/OnlyCancelledSwitch'
import { exportTableToExcel, type ExportColumn as ExcelExportColumn } from '@/utils/exportExcel'
import { formatDisplayDatePeru, getTodayPeru } from '@/utils/datesPeru'
import {
  formatPaymentMethodLabel,
  formatOperationTypeCode,
  isDetractionPaymentMethod,
} from '@/utils/paymentMethodLabel'
import { billingStatusLabel, normalizeBillingStatus } from '@/constants/billingStatus'
import { formatNumber, formatCount } from '@/utils/formatNumber'

type Branch = { id: number; name: string }
type DocTypeFilter = 'all' | 'notes' | 'facturas_boletas' | 'factura' | 'boleta'
type SaleStatusFilter = 'all' | 'active' | 'cancelled'
type PaymentModeFilter = 'all' | 'mixed' | 'single'
const PER_PAGE_OPTIONS = [10, 25, 50, 100] as const

function formatPaymentMethod(code?: string) {
  return formatPaymentMethodLabel(code)
}

const SALE_STATUS_LABELS: Record<string, string> = {
  paid: 'Pagada',
  draft: 'Borrador',
  cancelled: 'Anulada',
  credit: 'Crédito',
}

function formatSaleStatus(status?: string) {
  const k = String(status || '').trim().toLowerCase()
  return SALE_STATUS_LABELS[k] || status || '—'
}

/** Tipo CP/Doc (catálogo 01 SUNAT) a partir del doc_type textual — no hay columna sunat_code
 *  propia en Sale para el documento de la venta (sí la hay para notas/percepciones vinculadas). */
function sunatDocTypeCode(docType?: string | null): string {
  const dt = String(docType || '').toUpperCase()
  if (dt.startsWith('FACTURA')) return '01'
  if (dt.startsWith('BOLETA')) return '03'
  if (dt.includes('NOTA') && dt.includes('CREDITO')) return '07'
  if (dt.includes('NOTA') && dt.includes('DEBITO')) return '08'
  if (dt.includes('NOTA') && dt.includes('VENTA')) return '00'
  return '—'
}

/** Serie-correlativo SIN ceros a la izquierda (a diferencia del PDF/impresión, que sí los usa
 *  para cumplir el formato SUNAT). El backend suele guardar `number` como SERIE-00001234. */
function serieCorrelativoSinCeros(series: string, numberRaw: string | number | undefined): string {
  const s = String(series || '').trim()
  const n = String(numberRaw ?? '').trim()
  const correlativoRaw = n.includes('-') ? n.slice(n.lastIndexOf('-') + 1) : n
  const correlativo = correlativoRaw.replace(/^0+(?=\d)/, '') || correlativoRaw
  if (!correlativo) return s || '—'
  return s ? `${s}-${correlativo}` : correlativo
}

/** Colores reconocibles en las tarjetas de totales por método */
function paymentMethodStatCardClasses(code?: string): { wrap: string; label: string; amount: string } {
  const c = String(code || '').trim().toLowerCase()
  if (isDetractionPaymentMethod(c)) {
    return {
      wrap: 'rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3',
      label: 'text-xs font-semibold uppercase tracking-wide text-amber-800',
      amount: 'text-xl font-bold text-amber-950',
    }
  }
  if (c === 'yape') {
    return {
      wrap: 'rounded-2xl border border-purple-300 bg-purple-50 px-4 py-3',
      label: 'text-xs font-semibold uppercase tracking-wide text-purple-700',
      amount: 'text-xl font-bold text-purple-900',
    }
  }
  if (c === 'plin') {
    return {
      wrap: 'rounded-2xl border border-teal-300 bg-teal-50 px-4 py-3',
      label: 'text-xs font-semibold uppercase tracking-wide text-teal-700',
      amount: 'text-xl font-bold text-teal-900',
    }
  }
  return {
    wrap: 'rounded-2xl border border-gray-100 bg-white px-4 py-3',
    label: 'text-xs font-semibold uppercase tracking-wide text-gray-500',
    amount: 'text-xl font-bold text-gray-900',
  }
}

const getCurrentMonthRange = () => {
  const today = getTodayPeru()
  const [year, month] = today.split('-')
  return { from: `${year}-${month}-01`, to: today }
}

/** issue_date en ventas es fecha de negocio; evitar corrimiento UTC->Perú al mostrar. */
function formatIssueDate(v: unknown): string {
  const s = String(v || '').trim()
  if (!s) return ''
  const datePart = s.includes('T') ? s.slice(0, 10) : s
  if (/^\d{4}-\d{2}-\d{2}$/.test(datePart)) {
    return formatDisplayDatePeru(datePart)
  }
  return formatDisplayDatePeru(s)
}

/** Monto con el símbolo de la moneda de CADA venta (S/ o US$). En Excel las columnas monetarias
 *  van como número (excelNumber) y la moneda se lee en la columna "Moneda". */
const fmtMoneyCell = (v: unknown, r?: { currency?: string }) => {
  const n = Number(v)
  return Number.isFinite(n) ? formatSaleMoney(n, r?.currency) : ''
}

/** TC de la venta en USD (3 decimales); con * si es el TC del día porque la venta no lo guardó. Vacío en soles. */
const rateCell = (r: { currency?: string; exchange_rate?: number | null; rate_effective?: number | null; rate_estimated?: boolean }) => {
  if (String(r.currency || 'PEN').toUpperCase() !== 'USD') return ''
  const n = Number(r.rate_effective ?? r.exchange_rate)
  return Number.isFinite(n) && n > 0 ? `${formatNumber(n, { decimals: 3 })}${r.rate_estimated ? '*' : ''}` : 'sin TC'
}

const currencyCode = (c?: string | null) => String(c || 'PEN').trim().toUpperCase() || 'PEN'

/** Una fila de totales por moneda: nunca se suman soles y dólares en un mismo número. Con una sola
 *  moneda sale la fila "TOTAL" de siempre. */
function buildFooterRows<C extends { key: unknown; excelNumber?: boolean }>(
  cols: C[],
  rows: ReportSaleRow[],
  allRows: ReportSaleRow[],
): (string | number)[][] {
  const groups = new Map<string, ReportSaleRow[]>()
  for (const r of rows) {
    const k = currencyCode(r.currency)
    groups.set(k, [...(groups.get(k) ?? []), r])
  }
  if (groups.size === 0) groups.set('PEN', [])
  const multi = groups.size > 1
  const ordered = [...groups.entries()].sort(([a], [b]) => (a === 'PEN' ? -1 : b === 'PEN' ? 1 : a.localeCompare(b)))
  const perCurrency = ordered.map(([cur, rs]) =>
    cols.map((col, i) => {
      if (i === 0) return multi ? `TOTAL ${saleCurrencySymbol(cur)}` : 'TOTAL'
      if (col.key === 'contact_name') return `No anuladas: ${formatCount(rs.length)}/${formatCount(allRows.filter((r) => currencyCode(r.currency) === cur).length)}`
      if (col.key === 'currency') return cur
      if (!col.excelNumber) return ''
      const sum = rs.reduce((acc, row) => acc + (Number(row[col.key as keyof typeof row]) || 0), 0)
      return Math.round(sum * 100) / 100
    }),
  )
  // Con alguna venta en dólares: última fila con TODO convertido a soles (cada USD al TC de su venta).
  if (!ordered.some(([cur]) => cur !== 'PEN')) return perCurrency
  const estimated = rows.filter((r) => r.rate_estimated).length
  const missing = rows.filter((r) => currencyCode(r.currency) === 'USD' && r.total_pen == null).length
  const consolidated = cols.map((col, i) => {
    if (i === 0) return 'TOTAL CONSOLIDADO EN SOLES'
    if (col.key === 'contact_name') {
      const notes = [estimated ? `${estimated} con TC estimado (*)` : '', missing ? `${missing} sin TC (no incluidas)` : '']
      return notes.filter(Boolean).join(' · ')
    }
    if (col.key === 'currency') return 'PEN'
    if (col.key === 'total_pen') {
      return Math.round(rows.reduce((acc, row) => acc + (Number(row.total_pen) || 0), 0) * 100) / 100
    }
    return ''
  })
  return [...perCurrency, consolidated]
}

/** Filas de totales por tipo de documento, tomadas del resumen del servidor (misma definición que el dashboard y que el SIRE):
 *  facturas y boletas menos notas de crédito (bloque SUNAT) y notas de venta (no SUNAT) por separado. Van tras las filas TOTAL de
 *  arriba, que siguen sumando las filas listadas. Los importes siempre en soles (columna "Equivalente S/"). Con "Todos" salen los
 *  dos bloques y el total del negocio; con otro filtro solo el bloque que corresponde. */
function summaryBlockRows(
  cols: { key: unknown }[],
  sum: SaleListSummary | null | undefined,
  group: DocTypeFilter,
): (string | number)[][] {
  if (!sum || sum.sum_business == null) return []
  const round = (n: number) => Math.round(n * 100) / 100
  const row = (label: string, amount: number): (string | number)[] =>
    cols.map((col) => (col.key === 'contact_name' ? label : col.key === 'total_pen' ? round(amount) : ''))
  const sunat = [
    row('Bruto SUNAT (fact.+bol.)', sum.sum_sunat_gross ?? 0),
    row('(-) Notas de crédito', -(sum.sum_credit_notes ?? 0)),
    row('TOTAL SUNAT (neto)', sum.sum_sunat ?? 0),
  ]
  const nv = row('TOTAL NOTAS DE VENTA (no SUNAT)', sum.sum_nota_venta ?? 0)
  if (group === 'notes') return [nv]
  if (group === 'all') return [...sunat, nv, row('TOTAL NEGOCIO', sum.sum_business ?? 0)]
  return sunat
}

/** Fila del reporte con los campos que se calculan en el cliente (no vienen del backend). */
type ReportSaleRow = Sale & {
  /** doc_type/series/number "efectivos" — con el mismo fallback a display_* que antes solo
   *  aplicaba en pantalla (NV ya convertida a factura/boleta: se muestra la electrónica, no la
   *  NV original). Ahora se calculan una sola vez acá para que pantalla, PDF y Excel muestren
   *  siempre lo mismo. */
  doc_type_effective?: string
  doc_sunat_code?: string
  serie_sin_ceros?: string
  /** Estado ante SUNAT del comprobante de ESTA venta (billing_status) — no confundir con el
   *  estado de una percepción/retención vinculada (esa vive en linked_perception, ver RR/Estado RR). */
  cpe_status?: string
  /** total en positivo para comprobantes normales; 0 para ventas anuladas (status='cancelled')
   *  y para notas de crédito/débito (doc_type='NOTA_CREDITO' o 'NOTA_DEBITO'). La venta anulada no debe sumar porque
   *  ya no es un ingreso real, y si además la NC restara su propio monto la reversión se
   *  contaría dos veces y el neto quedaría negativo de más — mismo cálculo que sum_active en
   *  el backend (saleListSummary: status != 'cancelled' AND doc_type != 'NOTA_CREDITO'), para
   *  que la fila de totales del Excel siempre cuadre con las tarjetas de arriba, incluso cuando
   *  el filtro "Estado venta" muestra anuladas o todas. "Total facturado" sigue mostrando el
   *  monto tal cual lo declara el documento/SUNAT, sin tocar. */
  net_effect?: number
}

/** Columnas PDF (string); Excel puede marcar montos como `excelNumber` para celdas numéricas.
 *  Orden fijo pedido por el usuario — no reordenar sin confirmar con él. */
const COLS: ExcelExportColumn<ReportSaleRow>[] = [
  { key: 'issue_date', label: 'Fecha', format: formatIssueDate },
  // Crédito: su vencimiento. Contado: la fecha de emisión (observación del contador). Notas de crédito/débito: guion.
  { key: 'due_date', label: 'Vencimiento', format: (_v: unknown, r) => formatIssueDate(reportDueDateISO(r as ReportSaleRow)) || '—' },
  { key: 'doc_sunat_code', label: 'Tipo CP/Doc' },
  { key: 'doc_type_effective', label: 'Comprobante' },
  { key: 'serie_sin_ceros', label: 'Serie' },
  // Solo notas de crédito/débito: la factura o boleta que modifican (siempre existe). Vacío en el resto.
  { key: 'affected_doc_number', label: 'Doc. relacionado', format: (v: unknown) => String(v ?? '').trim() || '—' },
  { key: 'contact_doc_number', label: 'N° documento', format: (v: unknown) => String(v ?? '') || '—' },
  { key: 'contact_name', label: 'Cliente' },
  { key: 'currency', label: 'Moneda', format: (v: unknown) => currencyCode(v as string) },
  { key: 'subtotal', label: 'Subtotal', format: fmtMoneyCell, excelNumber: true },
  { key: 'tax_amount', label: 'IGV', format: fmtMoneyCell, excelNumber: true },
  { key: 'total', label: 'Total facturado', format: fmtMoneyCell, excelNumber: true },
  // Valor original (arriba) + su conversión a soles con el TC de la venta (* = TC del día de emisión, la venta no lo guardó).
  { key: 'exchange_rate', label: 'TC', format: (_v: unknown, r) => rateCell(r as ReportSaleRow) },
  {
    key: 'total_pen',
    label: 'Equivalente S/',
    format: (v: unknown) => (v == null ? 'sin TC' : formatSaleMoney(Number(v), 'PEN')),
    excelNumber: true,
  },
  { key: 'net_effect', label: 'Efectivo neto', format: fmtMoneyCell, excelNumber: true },
  { key: 'detraccion_amount', label: 'Detracción SPOT', format: (v: unknown, r) => (r as Sale).has_detraccion ? fmtMoneyCell(v) : '—', excelNumber: true },
  { key: 'net_payable', label: 'Neto cobrado', format: fmtMoneyCell, excelNumber: true },
  { key: 'cpe_status', label: 'CPE' },
  {
    key: 'operation_type_code',
    label: 'Tipo operación',
    format: (v: unknown) => formatOperationTypeCode(String(v || '')),
  },
  { key: 'user_name', label: 'Registrado por' },
  { key: 'payment_method', label: 'Método pago', format: (v: unknown) => formatPaymentMethod(String(v || '')) },
  { key: 'status', label: 'Estado', format: (v: unknown) => formatSaleStatus(String(v || '')) },
  {
    key: 'linked_rr',
    label: 'RR',
    format: (_v: unknown, r: Sale) => r.linked_perception?.linked_reversion?.correlativo ?? '—',
  },
  {
    key: 'linked_rr_status',
    label: 'Estado RR',
    format: (_v: unknown, r: Sale) => {
      const rr = r.linked_perception?.linked_reversion
      if (!rr) return '—'
      return rr.status === 'accepted' ? 'Aceptada' : (rr.status || '—')
    },
  },
]

/**
 * Columnas del PDF. Mismo orden que el Excel, pero solo las que caben legibles en una hoja A4
 * apaisada (19 columnas a ~14 mm cada una salían recortadas). Quedan fuera del PDF —y siguen en el
 * Excel— Tipo CP/Doc, Tipo operación, Registrado por y RR / Estado RR. `weight` es el ancho relativo.
 */
const PDF_LAYOUT: Record<string, { weight: number; align?: 'right' | 'center' }> = {
  issue_date: { weight: 19 },
  due_date: { weight: 20 },
  doc_type_effective: { weight: 23 },
  serie_sin_ceros: { weight: 18 },
  affected_doc_number: { weight: 19 },
  contact_doc_number: { weight: 21 },
  contact_name: { weight: 24 },
  currency: { weight: 15, align: 'center' },
  subtotal: { weight: 19, align: 'right' },
  tax_amount: { weight: 18, align: 'right' },
  total: { weight: 20, align: 'right' },
  exchange_rate: { weight: 12, align: 'center' },
  total_pen: { weight: 20, align: 'right' },
  net_effect: { weight: 20, align: 'right' },
  detraccion_amount: { weight: 18, align: 'right' },
  net_payable: { weight: 20, align: 'right' },
  cpe_status: { weight: 17 },
  payment_method: { weight: 15 },
  status: { weight: 14 },
}
const PDF_COLS: (PdfExportColumn<ReportSaleRow> & { excelNumber?: boolean })[] = COLS.filter(
  (c) => PDF_LAYOUT[String(c.key)],
).map((c) => ({ ...c, ...PDF_LAYOUT[String(c.key)] }))

/**
 * Filas que SUMAN en las filas TOTAL (PDF y Excel): solo las ventas no anuladas. Las notas de
 * crédito/débito tampoco suman —no son ventas y su reversión ya está reflejada en que la venta
 * anulada no cuenta—, que es la misma regla de las tarjetas de arriba (sum_active del backend:
 * status != 'cancelled' AND doc_type != 'NOTA_CREDITO'); así los totales siempre cuadran con ellas.
 */
const countsInTotals = (r: ReportSaleRow): boolean => {
  if (String(r.status || '').toLowerCase() === 'cancelled') return false
  return r.doc_type !== 'NOTA_CREDITO' && r.doc_type !== 'NOTA_DEBITO'
}

/** Un importe por moneda, uno bajo otro (nunca mezclados en una sola cifra). */
function MoneyLines({ items, className }: { items: { currency: string; amount: number }[]; className: string }) {
  const list = items.length ? items : [{ currency: 'PEN', amount: 0 }]
  return (
    <>
      {list.map((i) => (
        <p key={i.currency} className={list.length > 1 ? className.replace('text-2xl', 'text-base') : className}>{formatSaleMoney(i.amount, i.currency)}</p>
      ))}
    </>
  )
}

const DOC_TYPE_LABELS: Record<string, string> = {
  notes: 'Notas de venta',
  facturas_boletas: 'Facturas + boletas',
  factura: 'Solo facturas',
  boleta: 'Solo boletas',
}

export default function SalesReportPage() {
  const [branches, setBranches] = useState<Branch[]>([])
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethodRecord[]>([])
  const [data, setData] = useState<ReportSaleRow[]>([])
  const [summary, setSummary] = useState<SaleListSummary | null>(null)
  const [loading, setLoading] = useState(false)
  const [searchCustomer, setSearchCustomer] = useState('')
  const [page, setPage] = useState(1)
  const [perPage, setPerPage] = useState(25)
  const [total, setTotal] = useState(0)
  const currentMonthRange = getCurrentMonthRange()
  const [filters, setFilters] = useState({
    from: currentMonthRange.from,
    to: currentMonthRange.to,
    branch_id: '' as number | '',
    doc_type_group: 'all' as DocTypeFilter,
    payment_method: '',
    payment_mode: 'all' as PaymentModeFilter,
    sale_status: 'all' as SaleStatusFilter,
    user_id: '' as number | '',
    seller_user_id: '' as number | '',
  })
  const [filterUsers, setFilterUsers] = useState<{ id: number; name: string; deleted: boolean }[]>([])
  useEffect(() => {
    salesService.filterUsers().then((u) => setFilterUsers(Array.isArray(u) ? u : [])).catch(() => setFilterUsers([]))
  }, [])

  /** Solo filtros de búsqueda (sin paginación). */
  const buildFilterParams = (customer: string = searchCustomer): Parameters<typeof salesService.list>[0] => {
    const params: Parameters<typeof salesService.list>[0] = {}
    if (filters.from) params.from = filters.from
    if (filters.to) params.to = filters.to
    // Mismo alcance que el dashboard: sin sucursal elegida son TODAS (el valor vacío caía en la sucursal
    // activa) y los comprobantes de conversión NV→FE y el tipo efectivo se cuentan como en sus gráficos.
    params.branch_id = filters.branch_id ? Number(filters.branch_id) : 'all'
    params.scope = 'commercial'
    if (filters.doc_type_group === 'notes') params.sunat_code = '00'
    if (filters.doc_type_group === 'facturas_boletas') params.sunat_code = '01,03'
    if (filters.doc_type_group === 'factura') params.sunat_code = '01'
    if (filters.doc_type_group === 'boleta') params.sunat_code = '03'
    if (filters.payment_method) params.payment_method = filters.payment_method
    if (filters.payment_mode !== 'all') params.payment_mode = filters.payment_mode
    if (filters.user_id) params.user_id = Number(filters.user_id)
    if (filters.seller_user_id) params.seller_user_id = Number(filters.seller_user_id)
    if (customer.trim()) params.q = customer.trim()
    if (filters.sale_status === 'active') params.sale_status = 'active'
    if (filters.sale_status === 'cancelled') params.sale_status = 'cancelled'
    return params
  }

  const buildListParams = (pageNum: number, pageSize: number, customer: string = searchCustomer): Parameters<typeof salesService.list>[0] => ({
    ...buildFilterParams(customer),
    per_page: pageSize,
    page: pageNum,
  })

  /** Campos calculados en cliente, compartidos por la tabla en pantalla y ambas exportaciones
   *  (así la fila de totales del Excel siempre cuadra con lo que se ve arriba, y pantalla/PDF/
   *  Excel siempre muestran exactamente lo mismo). */
  const withComputedFields = (sales: Sale[]): ReportSaleRow[] =>
    (sales ?? []).map((s) => {
      // NV ya convertida a factura/boleta: se muestra la electrónica (display_*), no la NV
      // original — antes esto solo aplicaba en pantalla, ahora aplica también en PDF/Excel.
      const effectiveDocType = s.display_doc_type || s.doc_type
      const effectiveSeries = s.display_series ?? s.series
      const effectiveNumber = s.display_number ?? s.number
      return {
        ...s,
        doc_type_effective: effectiveDocType,
        doc_sunat_code: sunatDocTypeCode(effectiveDocType),
        serie_sin_ceros: serieCorrelativoSinCeros(effectiveSeries, effectiveNumber),
        cpe_status: billingStatusLabel(normalizeBillingStatus(s.billing_status)),
        detraccion_amount: s.has_detraccion ? (s.detraccion_amount ?? 0) : 0,
        net_payable: s.has_detraccion ? (s.net_payable ?? s.total) : s.total,
        net_effect: (String(s.status || '').toLowerCase() === 'cancelled' || s.doc_type === 'NOTA_CREDITO' || s.doc_type === 'NOTA_DEBITO') ? 0 : s.total,
      }
    })

  // Cada carga cancela la anterior si sigue en vuelo: este reporte calcula totales sobre todo el
  // filtro y es el más pesado del backend, no debe acumularse una petición por cada cambio.
  const listAbortRef = useRef<AbortController | null>(null)

  const load = async () => {
    listAbortRef.current?.abort()
    const ctrl = new AbortController()
    listAbortRef.current = ctrl
    setLoading(true)
    try {
      const { data: list, total: t, summary: sum } = await salesService.list(buildListParams(page, perPage, debouncedCustomer), { signal: ctrl.signal })
      const withDoc = withComputedFields(list ?? [])
      setData(withDoc)
      setTotal(t ?? 0)
      setSummary(sum ?? null)
    } catch (e) {
      if (axios.isCancel(e)) return
      const msg = (e as { response?: { data?: { error?: string } } })?.response?.data?.error
      toast.error(msg || 'Error al cargar ventas')
    } finally {
      if (listAbortRef.current === ctrl) setLoading(false)
    }
  }

  // Debounce del buscador de cliente (antes cada tecla lanzaba el reporte completo).
  const [debouncedCustomer, setDebouncedCustomer] = useState('')
  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedCustomer(searchCustomer), 400)
    return () => window.clearTimeout(t)
  }, [searchCustomer])

  useEffect(() => {
    companyService
      .listBranches()
      .then((b: Branch[]) => setBranches(b ?? []))
      .catch(() => setBranches([]))
  }, [])

  useEffect(() => {
    cashbankService
      .listPaymentMethods(true)
      .then((m) => setPaymentMethods(Array.isArray(m) ? m : []))
      .catch(() => setPaymentMethods([]))
  }, [])

  useEffect(() => {
    void load()
    return () => listAbortRef.current?.abort()
  }, [filters.from, filters.to, filters.branch_id, filters.doc_type_group, filters.payment_method, filters.payment_mode, filters.sale_status, filters.user_id, filters.seller_user_id, debouncedCustomer, page, perPage])

  const stats = useMemo(() => {
    const s = summary
    if (!s) {
      return {
        amountTotal: 0,
        amountCancelled: 0,
        amountActive: 0,
        sunatNet: 0,
        sunatGross: 0,
        creditNotes: 0,
        notaVenta: 0,
        business: 0,
        sumActivePEN: 0,
        rateEstimated: 0,
        rateMissing: 0,
        sumDetraccion: 0,
        sumNetPayable: 0,
        countDetraccion: 0,
        sumChangeAmount: 0,
        byCurrency: [] as SaleListCurrencySummary[],
        methodCards: [] as { code: string; label: string; total: number; currency: string }[],
      }
    }
    // Totales por moneda (backend nuevo). Sin by_currency (backend viejo) se asume una sola moneda: PEN.
    const byCurrency: SaleListCurrencySummary[] = s.by_currency?.length
      ? s.by_currency
      : [{
          currency: 'PEN', sum_total: s.sum_total, sum_subtotal: s.sum_subtotal, sum_tax: s.sum_tax,
          sum_cancelled: s.sum_cancelled, sum_active: s.sum_active, count_cancelled: s.count_cancelled,
          count_active: s.count_active, sum_change_amount: s.sum_change_amount ?? 0,
        }]
    const multiCurrency = byCurrency.length > 1
    const methodCards = (s.payment_totals ?? []).slice(0, multiCurrency ? 8 : 6).map((pt) => {
      const cur = currencyCode(pt.currency)
      return {
        code: pt.method,
        label: formatPaymentMethod(pt.method) + (multiCurrency ? ` (${saleCurrencySymbol(cur)})` : ''),
        total: pt.total,
        currency: cur,
      }
    })
    return {
      byCurrency,
      amountTotal: s.sum_total,
      amountCancelled: s.sum_cancelled,
      amountActive: s.sum_active,
      sumActivePEN: s.sum_active_pen ?? s.sum_active,
      rateEstimated: s.rate_estimated_count ?? 0,
      rateMissing: s.rate_missing_count ?? 0,
      sumDetraccion: s.sum_detraccion ?? 0,
      sumNetPayable: s.sum_net_payable ?? 0,
      countDetraccion: s.count_detraccion ?? 0,
      sumChangeAmount: s.sum_change_amount ?? 0,
      sunatNet: s.sum_sunat ?? 0,
      sunatGross: s.sum_sunat_gross ?? 0,
      creditNotes: s.sum_credit_notes ?? 0,
      notaVenta: s.sum_nota_venta ?? 0,
      business: s.sum_business ?? 0,
      methodCards,
    }
  }, [summary])

  const exportPdf = async () => {
    setLoading(true)
    try {
      const { data: rows, summary: exportSummary } = await salesService.list({ ...buildFilterParams(), export_all: '1' })
      const withDoc = withComputedFields(rows ?? [])

      // Anuladas: los montos salen en NEGATIVO (y la fila en rojo) para que se distingan de un
      // vistazo y la fila TOTAL sea la suma real de lo que se ve en cada columna (emitido menos
      // anulado). El Excel no cambia: ahí los montos van tal cual los declara el documento.
      const isCancelled = (r: ReportSaleRow) => String(r.status || '').toLowerCase() === 'cancelled'
      const NEGATE_KEYS = ['subtotal', 'tax_amount', 'total', 'net_payable', 'total_pen'] as const
      const pdfRows: ReportSaleRow[] = withDoc.map((r) => {
        if (!isCancelled(r)) return r
        const copy = { ...r } as ReportSaleRow
        for (const k of NEGATE_KEYS) {
          const n = Number(copy[k])
          if (Number.isFinite(n) && n > 0) (copy as unknown as Record<string, number>)[k] = -n
        }
        return copy
      })

      // Los totales suman SOLO las ventas no anuladas (ver countsInTotals), no lo que se ve en rojo.
      const totalRows = withDoc.filter(countsInTotals)
      const footerRows = [...buildFooterRows(PDF_COLS, totalRows, withDoc), ...summaryBlockRows(PDF_COLS, exportSummary, filters.doc_type_group)]

      const money = (n: number, cur = 'PEN') => formatSaleMoney(n, cur)
      const multiCur = stats.byCurrency.length > 1
      const perCur = (label: string, pick: (c: SaleListCurrencySummary) => number) =>
        stats.byCurrency.map((c) => ({ label: multiCur ? `${label} (${saleCurrencySymbol(c.currency)})` : label, value: money(pick(c), c.currency) }))
      const branchName = filters.branch_id ? branches.find((b) => b.id === Number(filters.branch_id))?.name : ''
      const methodName = filters.payment_method
        ? paymentMethods.find((pm) => pm.code === filters.payment_method)?.name || filters.payment_method
        : ''
      const subtitle = [
        `Periodo: ${filters.from ? formatIssueDate(filters.from) : 'inicio'} al ${filters.to ? formatIssueDate(filters.to) : 'hoy'}`,
        [
          `Sucursal: ${branchName || 'Todas'}`,
          filters.doc_type_group !== 'all' ? `Comprobante: ${DOC_TYPE_LABELS[filters.doc_type_group]}` : '',
          methodName ? `Método de pago: ${methodName}` : '',
          filters.payment_mode === 'mixed' ? 'Solo pago mixto' : filters.payment_mode === 'single' ? 'Solo un método' : '',
          filters.sale_status === 'active' ? 'Solo no anuladas' : filters.sale_status === 'cancelled' ? 'Solo anuladas' : '',
          filters.user_id ? `Registrado por: ${filterUsers.find((u) => u.id === Number(filters.user_id))?.name ?? filters.user_id}` : '',
          filters.seller_user_id ? `Vendedor: ${filterUsers.find((u) => u.id === Number(filters.seller_user_id))?.name ?? filters.seller_user_id}` : '',
          searchCustomer.trim() ? `Búsqueda: "${searchCustomer.trim()}"` : '',
        ]
          .filter(Boolean)
          .join('  ·  '),
      ]

      // Mismas cifras que las tarjetas de la pantalla (resumen del backend sobre todo el filtro).
      const summaryBoxes = [
        ...(filters.doc_type_group !== 'notes' ? [{ label: 'Total SUNAT (neto de notas de crédito)', value: money(stats.sunatNet) }] : []),
        ...(filters.doc_type_group === 'all' || filters.doc_type_group === 'notes' ? [{ label: 'Notas de venta (no SUNAT)', value: money(stats.notaVenta) }] : []),
        ...(filters.doc_type_group === 'all' ? [{ label: 'Total negocio', value: money(stats.business) }] : []),
        ...perCur('Total no anuladas', (c) => c.sum_active),
        // Detracción SPOT y neto cobrable salen de la detracción (siempre en soles).
        { label: 'Neto cobrable', value: money(stats.sumNetPayable) },
        { label: 'Detracción SPOT', value: money(stats.sumDetraccion) },
        ...perCur('Total anuladas', (c) => c.sum_cancelled),
        ...perCur('Vuelto', (c) => c.sum_change_amount),
        ...perCur('Total general (incl. anuladas)', (c) => c.sum_total),
        ...stats.methodCards.map((m) => ({ label: m.label, value: money(m.total, m.currency) })),
      ]

      await exportTableToPdf<ReportSaleRow>(
        'Reporte de ventas',
        PDF_COLS,
        pdfRows,
        `reporte-ventas-${filters.from || 'todo'}-${filters.to || 'todo'}.pdf`,
        {
          subtitle,
          summary: summaryBoxes,
          footerRows,
          rowTextColor: (row) => (isCancelled(row) ? [200, 30, 30] : undefined),
        },
      )
      toast.success('PDF descargado')
    } catch {
      toast.error('Error al exportar')
    } finally {
      setLoading(false)
    }
  }
  const exportExcel = async () => {
    setLoading(true)
    try {
      const { data: rows, summary: exportSummary } = await salesService.list({ ...buildFilterParams(), export_all: '1' })
      const withDoc = withComputedFields(rows ?? [])
      // La fila TOTAL suma solo las ventas no anuladas (y sin notas de crédito/débito) del archivo:
      // ver countsInTotals. Respeta los filtros aplicados y cuadra con las tarjetas de arriba.
      const totalRows = withDoc.filter(countsInTotals)
      const footerRows = [...buildFooterRows(COLS, totalRows, withDoc), ...summaryBlockRows(COLS, exportSummary, filters.doc_type_group)]
      await exportTableToExcel<ReportSaleRow>(
        'Ventas',
        COLS,
        withDoc,
        `reporte-ventas-${filters.from || 'todo'}-${filters.to || 'todo'}.xlsx`,
        footerRows,
      )
      toast.success('Excel descargado')
    } catch {
      toast.error('Error al exportar')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl shadow-sm p-4 border border-gray-100">
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3">
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Desde</label>
            <input
              type="date"
              className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm"
              value={filters.from}
              onChange={e => setFilters(f => ({ ...f, from: e.target.value }))}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Hasta</label>
            <input
              type="date"
              className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm"
              value={filters.to}
              onChange={e => setFilters(f => ({ ...f, to: e.target.value }))}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Sucursal</label>
            <select
              className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm"
              value={filters.branch_id}
              onChange={e => { setFilters(f => ({ ...f, branch_id: e.target.value ? Number(e.target.value) : '' })); setPage(1) }}
            >
              <option value="">Todas</option>
              {branches.map(b => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Comprobante</label>
            <select
              className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm"
              value={filters.doc_type_group}
              onChange={e => { setFilters(f => ({ ...f, doc_type_group: e.target.value as DocTypeFilter })); setPage(1) }}
            >
              <option value="all">Todos</option>
              <option value="notes">Notas de venta</option>
              <option value="facturas_boletas">Facturas + boletas</option>
              <option value="factura">Solo facturas</option>
              <option value="boleta">Solo boletas</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Método de pago</label>
            <select
              className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm"
              value={filters.payment_method}
              onChange={e => { setFilters(f => ({ ...f, payment_method: e.target.value })); setPage(1) }}
            >
              <option value="">Todos</option>
              {paymentMethods.map((pm, idx) => (
                <option key={pm.code ? `${pm.code}-${pm.id || idx}` : `pm-${idx}`} value={pm.code}>{pm.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Modo de pago</label>
            <select
              className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm"
              value={filters.payment_mode}
              onChange={e => { setFilters(f => ({ ...f, payment_mode: e.target.value as PaymentModeFilter })); setPage(1) }}
            >
              <option value="all">Todos</option>
              <option value="mixed">Solo pago mixto</option>
              <option value="single">Solo un método</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Registrado por</label>
            <select
              className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm"
              value={filters.user_id}
              onChange={e => { setFilters(f => ({ ...f, user_id: e.target.value ? Number(e.target.value) : '' })); setPage(1) }}
            >
              <option value="">Todos</option>
              {filterUsers.map(u => <option key={u.id} value={u.id}>{u.name}{u.deleted ? ' (eliminado)' : ''}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Vendedor</label>
            <select
              className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm"
              value={filters.seller_user_id}
              onChange={e => { setFilters(f => ({ ...f, seller_user_id: e.target.value ? Number(e.target.value) : '' })); setPage(1) }}
            >
              <option value="">Todos</option>
              {filterUsers.map(u => <option key={u.id} value={u.id}>{u.name}{u.deleted ? ' (eliminado)' : ''}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Estado venta</label>
            <select
              className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm"
              value={filters.sale_status}
              onChange={e => { setFilters(f => ({ ...f, sale_status: e.target.value as SaleStatusFilter })); setPage(1) }}
            >
              <option value="all">Todas</option>
              <option value="active">No anuladas</option>
              <option value="cancelled">Anuladas</option>
            </select>
          </div>
        </div>
        <p className="mt-2 text-xs text-gray-500">El filtro de método y modo de pago usa pagos reales registrados en la venta.</p>
        <div className="flex flex-wrap gap-2 mt-3">
          <div className="relative min-w-[260px] flex-1 max-w-md">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              className="w-full border border-gray-200 rounded-xl pl-8 pr-3 py-2 text-sm"
              placeholder="Buscar cliente o documento..."
              value={searchCustomer}
              onChange={e => { setSearchCustomer(e.target.value); setPage(1) }}
            />
          </div>
          {/* Atajo del filtro "Estado venta": encendido = Anuladas; apagado = Todas. */}
          <OnlyCancelledSwitch
            checked={filters.sale_status === 'cancelled'}
            onChange={(v) => {
              setFilters((f) => ({ ...f, sale_status: v ? 'cancelled' : 'all' }))
              setPage(1)
            }}
          />
          <button
            type="button"
            onClick={() => void exportPdf()}
            disabled={total === 0 || loading}
            className="flex items-center gap-2 px-4 py-2 bg-red-600 text-white rounded-xl text-sm font-medium hover:opacity-90 disabled:opacity-50"
          >
            <FileDown size={14} /> Exportar PDF
          </button>
          <button
            type="button"
            onClick={() => void exportExcel()}
            disabled={total === 0 || loading}
            className="flex items-center gap-2 px-4 py-2 bg-green-600 text-white rounded-xl text-sm font-medium hover:opacity-90 disabled:opacity-50"
          >
            <FileSpreadsheet size={14} /> Exportar Excel
          </button>
        </div>
      </div>

      {!loading && (
        <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-8 gap-3">
          {filters.doc_type_group !== 'notes' && (
            <div className="rounded-2xl border border-fuchsia-200 bg-fuchsia-50 px-4 py-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-fuchsia-800">Total SUNAT</p>
              <p className="text-2xl font-bold text-fuchsia-950">S/ {formatNumber(stats.sunatNet)}</p>
              <p className="text-[10px] text-fuchsia-700/80 mt-0.5">
                Fact. y bol. S/ {formatNumber(stats.sunatGross)} − notas de crédito S/ {formatNumber(stats.creditNotes)}
              </p>
            </div>
          )}
          {(filters.doc_type_group === 'all' || filters.doc_type_group === 'notes') && (
            <div className="rounded-2xl border border-cyan-200 bg-cyan-50 px-4 py-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-cyan-800">Notas de venta</p>
              <p className="text-2xl font-bold text-cyan-950">S/ {formatNumber(stats.notaVenta)}</p>
              <p className="text-[10px] text-cyan-700/80 mt-0.5">No se envían a SUNAT</p>
            </div>
          )}
          {filters.doc_type_group === 'all' && (
            <div className="rounded-2xl border border-slate-300 bg-slate-100 px-4 py-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-800">Total negocio</p>
              <p className="text-2xl font-bold text-slate-950">S/ {formatNumber(stats.business)}</p>
              <p className="text-[10px] text-slate-600 mt-0.5">SUNAT + notas de venta</p>
            </div>
          )}
          <div className="rounded-2xl border border-violet-100 bg-violet-50 px-4 py-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-violet-700">Total no anuladas</p>
            <MoneyLines items={stats.byCurrency.map((c) => ({ currency: c.currency, amount: c.sum_active }))} className="text-2xl font-bold text-violet-900" />
            <p className="text-[10px] text-violet-700/80 mt-0.5">Monto factura (incl. detracción), sin restar notas de crédito</p>
          </div>
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-emerald-800">Neto cobrable</p>
            <p className="text-2xl font-bold text-emerald-950">S/ {formatNumber(stats.sumNetPayable)}</p>
            <p className="text-[10px] text-emerald-700/80 mt-0.5">Pagos directos (1001)</p>
          </div>
          <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">Detracción SPOT</p>
            <p className="text-2xl font-bold text-amber-950">S/ {formatNumber(stats.sumDetraccion)}</p>
            <p className="text-[10px] text-amber-700/80 mt-0.5">{formatCount(stats.countDetraccion)} factura(s) 1001</p>
          </div>
          <div className="rounded-2xl border border-orange-100 bg-orange-50 px-4 py-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-orange-700">Total anuladas</p>
            <MoneyLines items={stats.byCurrency.map((c) => ({ currency: c.currency, amount: c.sum_cancelled }))} className="text-2xl font-bold text-orange-900" />
          </div>
          <div className="rounded-2xl border border-sky-200 bg-sky-50 px-4 py-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-sky-700">Vuelto</p>
            <MoneyLines items={stats.byCurrency.map((c) => ({ currency: c.currency, amount: c.sum_change_amount }))} className="text-2xl font-bold text-sky-950" />
          </div>
          {stats.methodCards.map((card) => {
            const cl = paymentMethodStatCardClasses(card.code)
            return (
              <div key={card.code || card.label} className={cl.wrap}>
                <p className={cl.label}>{card.label}</p>
                <p className={cl.amount}>{formatSaleMoney(card.total, card.currency)}</p>
              </div>
            )
          })}
          {stats.byCurrency.some((c) => c.currency !== 'PEN') && (
            <div className="rounded-2xl border border-indigo-200 bg-indigo-50 px-4 py-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-indigo-800">Total consolidado en soles</p>
              <p className="text-2xl font-bold text-indigo-950">{formatSaleMoney(stats.sumActivePEN, 'PEN')}</p>
              <p className="text-[10px] text-indigo-700/80 mt-0.5">
                No anuladas; los US$ al TC de cada venta
                {stats.rateEstimated > 0 ? ` · ${formatCount(stats.rateEstimated)} con TC del día (*)` : ''}
                {stats.rateMissing > 0 ? ` · ${formatCount(stats.rateMissing)} sin TC, no incluidas` : ''}
              </p>
            </div>
          )}
          <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-700">Total general (incl. anuladas)</p>
            <MoneyLines items={stats.byCurrency.map((c) => ({ currency: c.currency, amount: c.sum_total }))} className="text-2xl font-bold text-slate-900" />
          </div>
        </div>
      )}

      {loading && (
        <div className="flex justify-center py-12">
          <div className="w-8 h-8 border-2 border-gray-300 border-t-[rgb(var(--p600))] rounded-full animate-spin" />
        </div>
      )}

      {!loading && (
        <div className="bg-white rounded-2xl shadow-sm overflow-hidden border border-gray-100">
          <div className="max-h-[60vh] overflow-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 sticky top-0">
                <tr>
                  {COLS.map(c => (
                    <th
                      key={String(c.key)}
                      className={`text-left px-4 py-2 text-xs font-semibold text-gray-500 ${c.key === 'contact_name' ? '' : 'whitespace-nowrap'}`}
                    >
                      {c.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="cascade-rows">
                {data.length ? data.map((row, i) => (
                  <tr key={row.id ?? i} className="border-b border-gray-50">
                    {COLS.map(col => {
                      const val = row[col.key as keyof typeof row]
                      const text = col.format ? col.format(val, row) : String(val ?? '')
                      // Ninguna columna hace salto de línea salvo Cliente (nombre/razón social
                      // puede ser largo) — pedido explícito del usuario.
                      return (
                        <td
                          key={String(col.key)}
                          className={`px-4 py-2 ${col.key === 'contact_name' ? '' : 'whitespace-nowrap'}`}
                        >
                          {text}
                        </td>
                      )
                    })}
                  </tr>
                )) : (
                  <tr><td colSpan={COLS.length} className="px-4 py-8 text-center text-gray-400">No hay registros para los filtros seleccionados</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {total > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 py-2 px-1">
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-sm text-gray-600">
              Mostrando {formatCount((page - 1) * perPage + 1)}-{formatCount(Math.min(page * perPage, total))} de {formatCount(total)}
            </p>
            <div className="flex items-center gap-2">
              <span className="text-sm text-gray-600 whitespace-nowrap">Mostrar</span>
              <select
                className="border border-gray-200 rounded-xl px-3 py-2 text-sm"
                value={perPage}
                onChange={e => { setPerPage(Number(e.target.value)); setPage(1) }}
              >
                {PER_PAGE_OPTIONS.map(n => <option key={n} value={n}>{n}</option>)}
              </select>
              <span className="text-sm text-gray-600 whitespace-nowrap">por página</span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPage(p => Math.max(1, p - 1))}
              disabled={page <= 1}
              className="px-3 py-1.5 rounded-xl border border-gray-200 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Anterior
            </button>
            <span className="text-sm text-gray-600">
              Página {page} de {Math.max(1, Math.ceil(total / perPage))}
            </span>
            <button
              type="button"
              onClick={() => setPage(p => Math.min(Math.ceil(total / perPage), p + 1))}
              disabled={page >= Math.ceil(total / perPage)}
              className="px-3 py-1.5 rounded-xl border border-gray-200 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Siguiente
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
