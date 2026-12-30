import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import {
  Search,
  Plus,
  Pencil,
  Copy,
  Trash2,
  FileText,
  Receipt,
  Zap,
  ChevronDown,
  Eye,
  Download,
  Ticket,
  FileDown,
  Mail,
  RefreshCw,
  UserPlus,
} from 'lucide-react'
import RequireModule from '@/components/ui/RequireModule'
import { Modal } from '@/components/ui/Modal'
import { SearchableSelect } from '@/components/SearchableSelect'
import { QuickContactCreateModal } from '@/components/contacts/QuickContactCreateModal'
import { quickAddDefaultsFromQuery } from '@/utils/contactQuickAdd'
import { quotationsService, type Quotation, type QuotationConvertTarget } from '@/services/quotations.service'
import { PrintDocButton } from '@/components/print/PrintDocButton'
import { configuredTicketPaperMm } from '@/utils/receiptTicketPaper'
import { companyService, tenantCanEmitFactura } from '@/services/company.service'
import { useBranchCheckoutSeries } from '@/contexts/BranchCheckoutSeriesContext'
import { contactsService, type Contact } from '@/services/contacts.service'
import { cashbankService, type PaymentMethodRecord } from '@/services/cashbank.service'
import { useAuth } from '@/contexts/AuthContext'
import { useBranch } from '@/contexts/BranchContext'
import { formatDisplayDatePeru, getTodayPeru } from '@/utils/datesPeru'
import { formatSaleDocumentNumber } from '@/utils/format'
import { getTipoComprobanteLabel, SUNAT_RUC_LENGTH } from '@/constants/sunat'
import { downloadReceiptPdf, openReceiptPdfInNewTab, printDataToPdfBlob } from '@/utils/receiptPdf'
import type { PrintData } from '@/types/printData'
import { useBranchWriteGuard } from '@/hooks/useBranchWriteGuard'
import { StockShortageList } from '@/components/sales/StockShortageList'
import { stockAvailabilityService } from '@/services/stockAvailability.service'
import { documentCheckItem, stockErrorInfo, type CheckItem, type StockShortage } from '@/utils/stockAvailability'
import { formatNumber } from '@/utils/formatNumber'

const PER_PAGE_OPTIONS = [10, 25, 50] as const

const getCurrentMonthRange = () => {
  const today = getTodayPeru()
  const [year, month] = today.split('-')
  return { from: `${year}-${month}-01`, to: today }
}

type SeriesRow = {
  id: number
  series: string
  doc_type: string
  sunat_code?: string
  branch_id: number
}

function statusLabel(status: string) {
  if (status === 'converted') return 'Convertida'
  if (status === 'draft') return 'Borrador'
  return status
}

/** Borrador cuya vigencia ya pasó (hora Perú). Se calcula al leer: no hay estado "vencida" en BD. */
function isQuotationExpired(q: Pick<Quotation, 'status' | 'valid_until'>): boolean {
  if (q.status !== 'draft' || !q.valid_until) return false
  return String(q.valid_until).slice(0, 10) < getTodayPeru()
}

/** Método de efectivo por defecto: el que el servidor usa si no se manda ningún pago. */
function defaultCashMethodCode(methods: PaymentMethodRecord[]): string {
  const cash = methods.find((m) => m.destination_type === 'cash' && m.active) ?? methods.find((m) => m.code === 'cash')
  return cash?.code ?? 'cash'
}

function rucDigits(docNumber: string) {
  return (docNumber || '').replace(/\D/g, '')
}

function contactHasValidRuc(c?: Contact | null) {
  if (!c) return false
  if (String(c.doc_type || '').trim() !== '6') return false
  return rucDigits(c.doc_number || '').length === SUNAT_RUC_LENGTH
}

export default function QuotationsPage() {
  return (
    <RequireModule moduleKey="sales">
      <QuotationsContent />
    </RequireModule>
  )
}

function QuotationsContent() {
  const navigate = useNavigate()
  const { hasModule, hasPermission } = useAuth()
  const { activeBranchId: activeBranchIdRaw, isAllBranches } = useBranch()
  // Modo "Todas las sucursales": sin filtro de sucursal (consolidado).
  const activeBranchId = isAllBranches ? 0 : activeBranchIdRaw
  const { canWrite: writeOk } = useBranchWriteGuard()
  const canCreate = (writeOk && hasPermission('quotations.create'))
  const canEdit = (writeOk && hasPermission('quotations.edit'))
  const canDelete = (writeOk && hasPermission('quotations.delete'))
  const canConvert = (writeOk && hasPermission('quotations.convert'))
  // Emitir electrónico (boleta/factura) desde la conversión: mismo permiso que crear una venta
  // (POST /sales/:id/issue-electronic exige sales.create), no un permiso de cotizaciones.
  const canEmit = hasModule('billing') && (writeOk && hasPermission('sales.create'))
  const { sunat } = useBranchCheckoutSeries()
  const canFactura = tenantCanEmitFactura(sunat)

  const [rows, setRows] = useState<Quotation[]>([])
  const [loading, setLoading] = useState(true)
  const [q, setQ] = useState('')
  // El buscador espera 400 ms de calma antes de consultar (antes cada tecla lanzaba una petición)
  // y una respuesta atrasada nunca pisa a la más nueva.
  const [debouncedQ, setDebouncedQ] = useState('')
  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedQ(q), 400)
    return () => window.clearTimeout(t)
  }, [q])
  const loadSeqRef = useRef(0)
  const [dateRange, setDateRange] = useState(getCurrentMonthRange)
  const [page, setPage] = useState(1)
  const [perPage, setPerPage] = useState(10)
  const [total, setTotal] = useState(0)
  const [actionsMenu, setActionsMenu] = useState<{ quotationId: number; top: number; left: number } | null>(null)

  const [convertOpen, setConvertOpen] = useState(false)
  const [convertRow, setConvertRow] = useState<Quotation | null>(null)
  const [convertTarget, setConvertTarget] = useState<QuotationConvertTarget>('nota_venta')
  const [convertSeriesId, setConvertSeriesId] = useState('')
  const [convertIssueDate, setConvertIssueDate] = useState(getTodayPeru)
  const [convertSeriesList, setConvertSeriesList] = useState<SeriesRow[]>([])
  const [convertLoading, setConvertLoading] = useState(false)
  const [convertSubmitting, setConvertSubmitting] = useState(false)
  const [convertCustomers, setConvertCustomers] = useState<Contact[]>([])
  const [convertContactId, setConvertContactId] = useState<number | null>(null)
  const [convertAddClientOpen, setConvertAddClientOpen] = useState(false)
  /** Texto buscado cuando se abre el alta desde "+ Agregar cliente" (precarga documento o nombre). */
  const [convertAddClientQuery, setConvertAddClientQuery] = useState('')
  const [convertPaymentMethods, setConvertPaymentMethods] = useState<PaymentMethodRecord[]>([])
  const [convertPaymentMethod, setConvertPaymentMethod] = useState('cash')
  // Stock de la conversión (crea una venta): ítems de la cotización y sus faltantes en la sucursal de la cotización.
  const canViewStock = hasPermission('pos.view_stock')
  const [convertItems, setConvertItems] = useState<CheckItem[]>([])
  const [convertShortages, setConvertShortages] = useState<StockShortage[]>([])

  const [pdfPreviewBusyId, setPdfPreviewBusyId] = useState<number | null>(null)
  const [pdfDownloadBusyId, setPdfDownloadBusyId] = useState<number | null>(null)
  const [pdfTicketPreviewBusyId, setPdfTicketPreviewBusyId] = useState<number | null>(null)
  const [pdfTicketDownloadBusyId, setPdfTicketDownloadBusyId] = useState<number | null>(null)

  const [emailOpen, setEmailOpen] = useState(false)
  const [emailRow, setEmailRow] = useState<Quotation | null>(null)
  const [emailAddress, setEmailAddress] = useState('')
  const [emailFormat, setEmailFormat] = useState<'a4' | 'ticket'>('a4')
  const [emailSubmitting, setEmailSubmitting] = useState(false)

  const fetchPrintData = async (id: number): Promise<PrintData | null> => {
    const d = await quotationsService.get(id)
    if (!d.print_data) {
      toast.error('No hay datos para generar el PDF de la cotización.')
      return null
    }
    return d.print_data
  }

  const openQuotationPdfPreview = async (id: number) => {
    setPdfPreviewBusyId(id)
    try {
      const pd = await fetchPrintData(id)
      if (pd) await openReceiptPdfInNewTab(pd, 'a4')
    } catch (e: unknown) {
      toast.error((e as Error)?.message ?? 'No se pudo abrir el PDF')
    } finally {
      setPdfPreviewBusyId(null)
    }
  }

  const downloadQuotationPdf = async (id: number) => {
    setPdfDownloadBusyId(id)
    try {
      const pd = await fetchPrintData(id)
      if (pd) await downloadReceiptPdf(pd, 'a4')
    } catch (e: unknown) {
      toast.error((e as Error)?.message ?? 'No se pudo descargar el PDF')
    } finally {
      setPdfDownloadBusyId(null)
    }
  }

  const openQuotationPdfTicketPreview = async (id: number) => {
    setPdfTicketPreviewBusyId(id)
    try {
      const pd = await fetchPrintData(id)
      if (pd) await openReceiptPdfInNewTab(pd, 'ticket')
    } catch (e: unknown) {
      toast.error((e as Error)?.message ?? 'No se pudo abrir el PDF ticket')
    } finally {
      setPdfTicketPreviewBusyId(null)
    }
  }

  const downloadQuotationPdfTicket = async (id: number) => {
    setPdfTicketDownloadBusyId(id)
    try {
      const pd = await fetchPrintData(id)
      if (pd) await downloadReceiptPdf(pd, 'ticket')
    } catch (e: unknown) {
      toast.error((e as Error)?.message ?? 'No se pudo descargar el PDF ticket')
    } finally {
      setPdfTicketDownloadBusyId(null)
    }
  }

  const openEmailModal = async (row: Quotation) => {
    setEmailRow(row)
    setEmailFormat('a4')
    setEmailAddress('')
    setEmailOpen(true)
    try {
      const d = await quotationsService.get(row.id)
      setEmailAddress(d.print_data?.client?.email?.trim() ?? '')
    } catch {
      toast.error('No se pudo cargar el correo del cliente')
    }
  }

  const submitEmail = async () => {
    if (!emailRow) return
    const to = emailAddress.trim()
    if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
      toast.error('Ingrese un correo válido')
      return
    }
    setEmailSubmitting(true)
    try {
      const pd = await fetchPrintData(emailRow.id)
      if (!pd) return
      const blob = await printDataToPdfBlob(pd, emailFormat)
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onloadend = () => {
          const result = reader.result
          if (typeof result !== 'string') {
            reject(new Error('No se pudo leer el PDF'))
            return
          }
          const b64 = result.split(',')[1]
          if (!b64) reject(new Error('PDF inválido'))
          else resolve(b64)
        }
        reader.onerror = () => reject(reader.error ?? new Error('Error al leer PDF'))
        reader.readAsDataURL(blob)
      })
      await quotationsService.sendReceiptEmail(emailRow.id, to, base64, emailFormat)
      toast.success('Cotización enviada por correo')
      setEmailOpen(false)
      setEmailRow(null)
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { error?: string } } })?.response?.data?.error
      toast.error(msg ?? 'No se pudo enviar el correo')
    } finally {
      setEmailSubmitting(false)
    }
  }

  const load = useCallback(async () => {
    const seq = ++loadSeqRef.current
    setLoading(true)
    try {
      const res = await quotationsService.list({
        branch_id: activeBranchId || undefined,
        q: debouncedQ.trim() || undefined,
        from: dateRange.from,
        to: dateRange.to,
        limit: perPage,
        offset: (page - 1) * perPage,
      })
      if (seq !== loadSeqRef.current) return
      setRows(res.data ?? [])
      setTotal(res.total ?? 0)
    } catch {
      if (seq !== loadSeqRef.current) return
      toast.error('No se pudieron cargar las cotizaciones')
    } finally {
      if (seq === loadSeqRef.current) setLoading(false)
    }
  }, [activeBranchId, debouncedQ, dateRange.from, dateRange.to, page, perPage])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    if (!actionsMenu) return
    const close = (e: MouseEvent) => {
      const t = e.target as HTMLElement
      if (t.closest('[data-quotation-actions-portal]')) return
      if (t.closest(`[data-quotation-actions-trigger="${actionsMenu.quotationId}"]`)) return
      setActionsMenu(null)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [actionsMenu])

  const actionsMenuRow = useMemo(
    () => (actionsMenu ? rows.find((r) => r.id === actionsMenu.quotationId) ?? null : null),
    [actionsMenu, rows],
  )

  const openConvertDirect = async (row: Quotation) => {
    if (!canConvert) {
      toast.error('No tiene permiso para convertir cotizaciones')
      return
    }
    if (row.status === 'converted') {
      toast.info('Esta cotización ya fue convertida')
      return
    }
    setConvertRow(row)
    setConvertTarget('nota_venta')
    setConvertSeriesId('')
    setConvertIssueDate(getTodayPeru())
    setConvertContactId(null)
    setConvertCustomers([])
    setConvertPaymentMethods([])
    setConvertPaymentMethod('cash')
    setConvertItems([])
    setConvertShortages([])
    setConvertOpen(true)
    setConvertLoading(true)
    try {
      // contactsService.list con catch propio: un rol con acceso a cotizaciones (sales.view)
      // pero sin contacts.view no debe perder también las series/el detalle de la cotización
      // por un 403 ajeno — mismo patrón de bug que rompía Nota de venta (ver company/routes.go).
      const [raw, detail, customerList, methodList] = await Promise.all([
        companyService.listSeries({ branch_id: row.branch_id, category: 'venta' }),
        quotationsService.get(row.id),
        contactsService.list('', 'customer').catch(() => []),
        cashbankService.listPaymentMethods().catch(() => [] as PaymentMethodRecord[]),
      ])
      const methods = (Array.isArray(methodList) ? methodList : []).filter(
        (m) => m.active && (m.kind === undefined || m.kind === 'payment_method'),
      )
      setConvertPaymentMethods(methods)
      const stockItems = (detail.items ?? []).map(documentCheckItem)
      setConvertItems(stockItems)
      void stockAvailabilityService.check(row.branch_id, stockItems).then(setConvertShortages)
      // Si la cotización indicó cómo iba a pagar el cliente, la conversión parte de ese método
      // (sigue siendo editable); solo se usa si ese método existe y está activo.
      let refMethod = ''
      try {
        const refs = detail.quotation.payment_methods_json ? JSON.parse(detail.quotation.payment_methods_json) : []
        refMethod = Array.isArray(refs) ? String(refs[0]?.method ?? '') : ''
      } catch {
        refMethod = ''
      }
      setConvertPaymentMethod(
        refMethod && methods.some((m) => m.code === refMethod) ? refMethod : defaultCashMethodCode(methods),
      )
      setConvertSeriesList((raw as SeriesRow[]) ?? [])
      const customers = Array.isArray(customerList) ? customerList : []
      setConvertCustomers(customers)
      const initialContactId = detail.quotation.contact_id ?? null
      setConvertContactId(initialContactId)
    } catch {
      toast.error('No se pudieron cargar las series')
      setConvertOpen(false)
      setConvertRow(null)
    } finally {
      setConvertLoading(false)
    }
  }

  const filteredSeriesForConvert = useMemo(() => {
    if (convertTarget === 'nota_venta') {
      return convertSeriesList.filter((s) => String(s.sunat_code || '').trim() === '00')
    }
    return convertSeriesList.filter((s) => String(s.sunat_code || '').trim() === convertTarget)
  }, [convertSeriesList, convertTarget])

  const convertCustomersWithRuc = useMemo(
    () => convertCustomers.filter((c) => contactHasValidRuc(c)),
    [convertCustomers],
  )

  const convertCustomerOptions = useMemo(
    () => (convertTarget === '01' ? convertCustomersWithRuc : convertCustomers),
    [convertTarget, convertCustomersWithRuc, convertCustomers],
  )

  /** El documento va en el label para que SearchableSelect permita buscar por RUC/DNI. */
  const convertContactSelectOptions = useMemo(
    () =>
      convertCustomerOptions.map((c) => ({
        value: c.id,
        label: `${c.business_name || c.trade_name}${
          c.doc_number ? ` — ${c.doc_type === '6' ? 'RUC' : 'Doc.'} ${c.doc_number}` : ''
        }`,
      })),
    [convertCustomerOptions],
  )

  const selectedConvertContact = useMemo(
    () => convertCustomers.find((c) => c.id === convertContactId) ?? null,
    [convertCustomers, convertContactId],
  )

  const convertContactOk =
    convertContactId != null &&
    convertContactId > 0 &&
    (convertTarget !== '01' || contactHasValidRuc(selectedConvertContact))

  const convertAddClientDefaultDocType = convertTarget === '01' ? '6' : '1'

  useEffect(() => {
    if (!convertOpen || convertTarget !== '01') return
    if (contactHasValidRuc(selectedConvertContact)) return
    const firstRuc = convertCustomersWithRuc[0]
    setConvertContactId(firstRuc?.id ?? null)
  }, [convertOpen, convertTarget, convertCustomersWithRuc, selectedConvertContact])

  useEffect(() => {
    if (!convertOpen) return
    const first = filteredSeriesForConvert[0]
    setConvertSeriesId((prev) => {
      if (prev && filteredSeriesForConvert.some((s) => String(s.id) === prev)) return prev
      return first ? String(first.id) : ''
    })
  }, [convertOpen, convertTarget, filteredSeriesForConvert])

  const submitConvertDirect = async () => {
    if (!convertRow) return
    const sid = Number(convertSeriesId)
    if (!sid) {
      toast.error('Seleccione una serie')
      return
    }
    if (convertTarget === '01' && !contactHasValidRuc(selectedConvertContact)) {
      toast.error(`La factura requiere un cliente con RUC de ${SUNAT_RUC_LENGTH} dígitos`)
      return
    }
    if (!convertContactId || convertContactId <= 0) {
      toast.error('Seleccione un cliente para la venta')
      return
    }
    // Cotización vencida: se puede convertir (el precio pactado puede seguir vigente), pero no en silencio.
    if (isQuotationExpired(convertRow)) {
      const venceEl = formatDisplayDatePeru(String(convertRow.valid_until).slice(0, 10))
      if (!window.confirm(`La cotización ${convertRow.number} venció el ${venceEl}. ¿Convertirla igualmente?`)) return
    }
    setConvertSubmitting(true)
    try {
      // Se vuelve a revisar al confirmar: el stock pudo reponerse o venderse mientras el diálogo estaba abierto.
      const shortages = await stockAvailabilityService.check(convertRow.branch_id, convertItems)
      setConvertShortages(shortages)
      if (shortages.length > 0) {
        toast.error('Stock insuficiente para convertir la cotización')
        return
      }
      // Sin método elegido distinto del efectivo por defecto no se manda ningún pago: el servidor
      // cobra el total REAL de la venta al contado en efectivo.
      const useOtherMethod = convertPaymentMethod !== defaultCashMethodCode(convertPaymentMethods)
      const res = await quotationsService.convert(convertRow.id, {
        target: convertTarget,
        series_id: sid,
        issue_date: convertIssueDate.trim() || undefined,
        contact_id: convertContactId,
        payments: useOtherMethod ? [{ method: convertPaymentMethod, amount: Number(convertRow.total) }] : undefined,
      })
      const sale = res.sale
      toast.success(
        `Venta generada: ${sale?.doc_type ?? ''} ${formatSaleDocumentNumber(sale?.series ?? '', sale?.number ?? '')}`,
      )
      setConvertOpen(false)
      setConvertRow(null)
      void load()
      if (convertTarget === '01' || convertTarget === '03') {
        navigate('/billing')
      } else {
        navigate('/sales')
      }
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { error?: string } } })?.response?.data?.error
      toast.error(stockErrorInfo(e, canViewStock)?.message ?? msg ?? 'No se pudo convertir la cotización')
    } finally {
      setConvertSubmitting(false)
    }
  }

  const handleDelete = async (row: Quotation) => {
    if (!canDelete) return
    if (row.status === 'converted') {
      toast.error('No se puede eliminar una cotización convertida')
      return
    }
    if (!window.confirm(`¿Eliminar permanentemente la cotización ${row.number}?`)) return
    try {
      await quotationsService.delete(row.id)
      toast.success('Cotización eliminada')
      void load()
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { error?: string } } })?.response?.data?.error
      toast.error(msg ?? 'No se pudo eliminar')
    }
  }

  const openInForm = (row: Quotation, target: 'nota_venta' | 'comprobante') => {
    if (row.status === 'converted') {
      toast.info('Esta cotización ya fue convertida')
      return
    }
    const path =
      target === 'nota_venta'
        ? `/sales/nota-venta?from_quotation=${row.id}`
        : `/sales/register?from_quotation=${row.id}`
    navigate(path)
  }

  const totalPages = Math.max(1, Math.ceil(total / perPage))

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-lg font-bold text-gray-800">Cotizaciones</h2>
          <p className="text-sm text-gray-500">Pre venta — no afectan inventario hasta convertir a venta.</p>
        </div>
        {canCreate && (
          <Link
            to="/quotations/new"
            className="flex items-center gap-2 px-4 py-2 bg-[rgb(var(--p600))] text-white rounded-xl text-sm font-medium hover:opacity-90"
          >
            <Plus size={16} /> Nueva cotización
          </Link>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            className="w-full border border-gray-200 rounded-xl pl-8 pr-3 py-2 text-sm"
            placeholder="Buscar por RUC/DNI, cliente, serie-número o notas..."
            value={q}
            onChange={(e) => {
              setQ(e.target.value)
              setPage(1)
            }}
          />
        </div>
        <input
          type="date"
          className="border border-gray-200 rounded-xl px-3 py-2 text-sm"
          value={dateRange.from}
          onChange={(e) => {
            setDateRange((p) => ({ ...p, from: e.target.value }))
            setPage(1)
          }}
        />
        <input
          type="date"
          className="border border-gray-200 rounded-xl px-3 py-2 text-sm"
          value={dateRange.to}
          onChange={(e) => {
            setDateRange((p) => ({ ...p, to: e.target.value }))
            setPage(1)
          }}
        />
        <select
          className="border border-gray-200 rounded-xl px-3 py-2 text-sm"
          value={perPage}
          onChange={(e) => {
            setPerPage(Number(e.target.value))
            setPage(1)
          }}
        >
          {PER_PAGE_OPTIONS.map((n) => (
            <option key={n} value={n}>
              {n} / pág.
            </option>
          ))}
        </select>
      </div>

      <div className="bg-white rounded-2xl shadow-sm overflow-hidden border border-gray-100">
        <div className="w-full overflow-x-auto">
          <table className="w-full min-w-[880px] text-sm">
            <thead className="bg-gray-50 border-b border-gray-100">
              <tr>
                {['Fecha', 'Número', 'Cliente', 'Total', 'Estado', 'PDF', 'Acciones'].map((h) => (
                  <th key={h} className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="cascade-rows">
              {loading
                ? Array.from({ length: 5 }).map((_, i) => (
                    <tr key={i} className="border-b border-gray-50 animate-pulse">
                      {Array.from({ length: 7 }).map((__, j) => (
                        <td key={j} className="px-4 py-3">
                          <div className="h-4 bg-gray-100 rounded" />
                        </td>
                      ))}
                    </tr>
                  ))
                : rows.map((row) => (
                    <tr key={row.id} className="border-b border-gray-50 hover:bg-gray-50/50">
                      <td className="px-4 py-3 text-gray-600">{formatDisplayDatePeru(row.issue_date)}</td>
                      <td className="px-4 py-3">
                        <span className="font-mono text-gray-800">{row.number}</span>
                        {row.notes?.trim() && (
                          <span className="block max-w-[220px] truncate text-xs text-gray-400" title={row.notes}>
                            {row.notes}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-gray-600">{row.contact_name ?? '—'}</td>
                      <td className="px-4 py-3 font-semibold">
                        {row.currency === 'USD' ? 'US$' : 'S/'} {formatNumber(row.total)}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-lg text-xs font-medium ${
                            row.status === 'converted'
                              ? 'bg-emerald-50 text-emerald-700'
                              : isQuotationExpired(row)
                                ? 'bg-amber-50 text-amber-700'
                                : 'bg-gray-100 text-gray-700'
                          }`}
                        >
                          {isQuotationExpired(row) ? 'Vencida' : statusLabel(row.status)}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={pdfPreviewBusyId === row.id}
                            onClick={() => void openQuotationPdfPreview(row.id)}
                            className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg disabled:opacity-40"
                            title="Ver PDF A4"
                          >
                            {pdfPreviewBusyId === row.id ? (
                              <RefreshCw size={14} className="animate-spin" />
                            ) : (
                              <Eye size={14} />
                            )}
                          </button>
                          <button
                            type="button"
                            disabled={pdfDownloadBusyId === row.id}
                            onClick={() => void downloadQuotationPdf(row.id)}
                            className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg disabled:opacity-40"
                            title="Descargar PDF A4"
                          >
                            {pdfDownloadBusyId === row.id ? (
                              <RefreshCw size={14} className="animate-spin" />
                            ) : (
                              <Download size={14} />
                            )}
                          </button>
                          <button
                            type="button"
                            disabled={pdfTicketPreviewBusyId === row.id}
                            onClick={() => void openQuotationPdfTicketPreview(row.id)}
                            className="p-1.5 text-orange-700 hover:bg-orange-50 rounded-lg disabled:opacity-40"
                            title="Ver PDF ticket"
                          >
                            {pdfTicketPreviewBusyId === row.id ? (
                              <RefreshCw size={14} className="animate-spin" />
                            ) : (
                              <Ticket size={14} />
                            )}
                          </button>
                          <button
                            type="button"
                            disabled={pdfTicketDownloadBusyId === row.id}
                            onClick={() => void downloadQuotationPdfTicket(row.id)}
                            className="p-1.5 text-orange-700 hover:bg-orange-50 rounded-lg disabled:opacity-40"
                            title="Descargar PDF ticket"
                          >
                            {pdfTicketDownloadBusyId === row.id ? (
                              <RefreshCw size={14} className="animate-spin" />
                            ) : (
                              <FileDown size={14} />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => void openEmailModal(row)}
                            className="p-1.5 text-blue-600 hover:bg-blue-50 rounded-lg"
                            title="Enviar por correo"
                          >
                            <Mail size={14} />
                          </button>
                          <PrintDocButton
                            loadPrintData={() => quotationsService.get(row.id).then((d) => d.print_data)}
                            webFormat="ticket"
                            title="Imprimir (ticketera en app / PDF en web)"
                          />
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="relative inline-block">
                          <button
                            type="button"
                            data-quotation-actions-trigger={row.id}
                            disabled={row.status === 'converted' && !canCreate}
                            onClick={(e) => {
                              e.stopPropagation()
                              if (actionsMenu?.quotationId === row.id) {
                                setActionsMenu(null)
                                return
                              }
                              const r = (e.currentTarget as HTMLButtonElement).getBoundingClientRect()
                              const menuW = 224
                              setActionsMenu({
                                quotationId: row.id,
                                top: r.bottom + 6,
                                left: Math.min(window.innerWidth - menuW - 8, Math.max(8, r.right - menuW)),
                              })
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium border border-gray-200 hover:bg-gray-50 disabled:opacity-40"
                          >
                            Acciones <ChevronDown size={12} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
            </tbody>
          </table>
        </div>
        {!loading && rows.length === 0 && (
          <div className="text-center py-10 text-gray-400 text-sm">Sin cotizaciones registradas</div>
        )}
      </div>

      {actionsMenu &&
        actionsMenuRow &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            data-quotation-actions-portal
            className="fixed z-[300] w-56 overflow-hidden rounded-xl border border-gray-200 bg-white py-1 text-sm shadow-xl"
            style={{ top: actionsMenu.top, left: actionsMenu.left }}
            role="menu"
            aria-label="Acciones de cotización"
          >
            {canCreate && (
              <Link
                to={`/quotations/new?copy_quotation=${actionsMenuRow.id}`}
                className="flex items-center gap-2 px-3 py-2 hover:bg-gray-50 text-gray-800"
                role="menuitem"
                onClick={() => setActionsMenu(null)}
              >
                <Copy size={14} /> Duplicar
              </Link>
            )}
            {canEdit && actionsMenuRow.status !== 'converted' && (
              <Link
                to={`/quotations/${actionsMenuRow.id}/edit`}
                className="flex items-center gap-2 px-3 py-2 hover:bg-gray-50 text-gray-800"
                role="menuitem"
                onClick={() => setActionsMenu(null)}
              >
                <Pencil size={14} /> Editar
              </Link>
            )}
            {canDelete && actionsMenuRow.status !== 'converted' && (
              <button
                type="button"
                role="menuitem"
                className="flex w-full items-center gap-2 px-3 py-2 hover:bg-gray-50 text-red-600"
                onClick={() => {
                  setActionsMenu(null)
                  void handleDelete(actionsMenuRow)
                }}
              >
                <Trash2 size={14} /> Eliminar
              </button>
            )}
            {canConvert && actionsMenuRow.status !== 'converted' && (
              <>
                <div className="border-t border-gray-100 my-1" />
                <p className="px-3 py-1 text-[10px] uppercase tracking-wide text-gray-400">Convertir directo</p>
                <button
                  type="button"
                  role="menuitem"
                  className="flex w-full items-center gap-2 px-3 py-2 hover:bg-gray-50 text-gray-800"
                  onClick={() => {
                    setActionsMenu(null)
                    void openConvertDirect(actionsMenuRow)
                  }}
                >
                  <Zap size={14} /> Conversión directa…
                </button>
                <div className="border-t border-gray-100 my-1" />
                <p className="px-3 py-1 text-[10px] uppercase tracking-wide text-gray-400">Abrir formulario</p>
                <button
                  type="button"
                  role="menuitem"
                  className="flex w-full items-center gap-2 px-3 py-2 hover:bg-gray-50 text-gray-800"
                  onClick={() => {
                    setActionsMenu(null)
                    openInForm(actionsMenuRow, 'nota_venta')
                  }}
                >
                  <Receipt size={14} /> Nota de venta
                </button>
                {canEmit && (
                  <button
                    type="button"
                    role="menuitem"
                    className="flex w-full items-center gap-2 px-3 py-2 hover:bg-gray-50 text-gray-800"
                    onClick={() => {
                      setActionsMenu(null)
                      openInForm(actionsMenuRow, 'comprobante')
                    }}
                  >
                    <FileText size={14} /> Comprobante
                  </button>
                )}
              </>
            )}
          </div>,
          document.body,
        )}

      {totalPages > 1 && (
        <div className="flex justify-center gap-2">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
            className="px-3 py-1.5 rounded-lg border text-sm disabled:opacity-40"
          >
            Anterior
          </button>
          <span className="text-sm text-gray-600 self-center">
            Pág. {page} / {totalPages}
          </span>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => p + 1)}
            className="px-3 py-1.5 rounded-lg border text-sm disabled:opacity-40"
          >
            Siguiente
          </button>
        </div>
      )}

      <Modal open={convertOpen} onClose={() => setConvertOpen(false)} contentClassName="max-w-md">
        <div className="space-y-4">
          <h3 className="text-lg font-bold text-gray-900">Conversión directa</h3>
          <p className="text-sm text-gray-600">
            {convertRow ? `Cotización ${convertRow.number}` : ''} — se creará la venta con los ítems actuales.
          </p>
          {convertLoading ? (
            <div className="flex justify-center py-6">
              <div className="w-6 h-6 border-2 border-gray-300 border-t-transparent rounded-full animate-spin" />
            </div>
          ) : (
            <>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Tipo destino</label>
                <select
                  className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm"
                  value={convertTarget}
                  onChange={(e) => setConvertTarget(e.target.value as QuotationConvertTarget)}
                >
                  <option value="nota_venta">Nota de venta (00)</option>
                  {canEmit && <option value="03">Boleta (03)</option>}
                  {canEmit && canFactura && <option value="01">Factura (01)</option>}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Serie</label>
                <select
                  className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm font-mono"
                  value={convertSeriesId}
                  onChange={(e) => setConvertSeriesId(e.target.value)}
                >
                  <option value="">Seleccionar...</option>
                  {filteredSeriesForConvert.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.series} — {getTipoComprobanteLabel(String(s.sunat_code || ''))}
                    </option>
                  ))}
                </select>
              </div>
              {convertRow && isQuotationExpired(convertRow) && (
                <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                  Esta cotización venció el {formatDisplayDatePeru(String(convertRow.valid_until).slice(0, 10))}. Puede convertirla,
                  pero verifique que el precio siga vigente.
                </p>
              )}
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Fecha emisión</label>
                <input
                  type="date"
                  className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm"
                  value={convertIssueDate}
                  onChange={(e) => setConvertIssueDate(e.target.value)}
                />
              </div>
              {convertPaymentMethods.length > 0 && (
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Método de pago</label>
                  <select
                    className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm"
                    value={convertPaymentMethod}
                    onChange={(e) => setConvertPaymentMethod(e.target.value)}
                  >
                    {convertPaymentMethods.map((m) => (
                      <option key={m.id} value={m.code}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                  <p className="text-xs text-gray-500 mt-1">Se registra el pago por el total de la venta.</p>
                </div>
              )}
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="block text-xs font-medium text-gray-600">
                    Cliente
                    {convertTarget === '01' && (
                      <span className="text-red-600"> (RUC obligatorio)</span>
                    )}
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setConvertAddClientQuery('')
                      setConvertAddClientOpen(true)
                    }}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[rgb(var(--p600))] hover:underline"
                  >
                    <UserPlus size={14} /> Nuevo cliente
                  </button>
                </div>
                <SearchableSelect
                  className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm bg-white text-left flex items-center justify-between gap-2 min-h-[42px]"
                  value={convertContactId ?? ''}
                  onChange={(v) => setConvertContactId(v == null || String(v) === '' ? null : Number(v))}
                  options={convertContactSelectOptions}
                  placeholder={convertTarget === '01' ? 'Seleccionar cliente con RUC…' : 'Seleccionar cliente…'}
                  searchable
                  searchPlaceholder="Buscar por nombre o RUC/DNI..."
                  allowClear
                  onCreateNew={(q) => {
                    setConvertAddClientQuery(q)
                    setConvertAddClientOpen(true)
                  }}
                  createNewLabel={(q) => `Agregar cliente "${q}"`}
                />
                {convertTarget === '01' && convertCustomersWithRuc.length === 0 && (
                  <p className="text-xs text-amber-700 mt-1">
                    No hay clientes con RUC válido. Registre uno con «Nuevo cliente».
                  </p>
                )}
                {convertTarget === '01' && convertContactId != null && !contactHasValidRuc(selectedConvertContact) && (
                  <p className="text-xs text-red-600 mt-1">
                    La factura requiere un cliente con RUC válido de {SUNAT_RUC_LENGTH} dígitos.
                  </p>
                )}
                {convertTarget !== '01' && (
                  <p className="text-xs text-gray-500 mt-1">
                    Por defecto el cliente de la cotización; puede elegir otro o registrar uno nuevo.
                  </p>
                )}
              </div>
              <StockShortageList shortages={convertShortages} canViewStock={canViewStock} />
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setConvertOpen(false)}
                  className="px-4 py-2 rounded-xl border text-sm text-gray-600"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={convertSubmitting || !convertSeriesId || !convertContactOk}
                  onClick={() => void submitConvertDirect()}
                  className="px-4 py-2 rounded-xl bg-[rgb(var(--p600))] text-white text-sm font-medium disabled:opacity-50"
                >
                  {convertSubmitting ? 'Convirtiendo…' : 'Convertir'}
                </button>
              </div>
            </>
          )}
        </div>
      </Modal>

      <QuickContactCreateModal
        open={convertAddClientOpen}
        onClose={() => {
          setConvertAddClientOpen(false)
          setConvertAddClientQuery('')
        }}
        {...quickAddDefaultsFromQuery(convertAddClientQuery, convertAddClientDefaultDocType)}
        stacked
        onCreated={(contact) => {
          setConvertCustomers((prev) => [...prev.filter((c) => c.id !== contact.id), contact])
          setConvertContactId(contact.id)
          setConvertAddClientOpen(false)
          if (convertTarget === '01' && !contactHasValidRuc(contact)) {
            toast.error(`Registre un RUC de ${SUNAT_RUC_LENGTH} dígitos para facturar`)
          } else {
            toast.success('Cliente registrado')
          }
        }}
      />

      <Modal open={emailOpen} onClose={() => setEmailOpen(false)} contentClassName="max-w-md">
        <div className="space-y-4">
          <h3 className="text-lg font-bold text-gray-900">Enviar cotización por correo</h3>
          <p className="text-sm text-gray-600">
            {emailRow ? formatSaleDocumentNumber(emailRow.series, emailRow.number) : ''}
          </p>
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Correo destino</label>
            <input
              type="email"
              className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm"
              value={emailAddress}
              onChange={(e) => setEmailAddress(e.target.value)}
              placeholder="cliente@correo.com"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Formato PDF</label>
            <select
              className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm"
              value={emailFormat}
              onChange={(e) => setEmailFormat(e.target.value as 'a4' | 'ticket')}
            >
              <option value="a4">A4</option>
              <option value="ticket">Ticket ({configuredTicketPaperMm()} mm)</option>
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEmailOpen(false)}
              className="px-4 py-2 rounded-xl border text-sm text-gray-600"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={emailSubmitting || !emailAddress.trim()}
              onClick={() => void submitEmail()}
              className="px-4 py-2 rounded-xl bg-[rgb(var(--p600))] text-white text-sm font-medium disabled:opacity-50"
            >
              {emailSubmitting ? 'Enviando…' : 'Enviar'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
