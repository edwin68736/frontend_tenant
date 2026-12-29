import type { Contact } from '@/services/contacts.service'
import type { CompanyConfig } from '@/services/company.service'
import type { PrintData, PrintFiscalContext, PrintItem, PrintPayment } from '@/types/printData'
import { buildPrintBankAccounts } from '@/utils/receiptBankAccounts'
import type { DetraccionPreviewResult } from '@/utils/fiscalDetraction'
import { DETRACCION_PAYMENT_METHOD_CODE } from '@/utils/fiscalDetraction'
import { SUNAT_MEDIO_PAGO } from '@/constants/sunat'
import type { RetentionPreview } from '@/utils/fiscalRetention'
import type { SaleFiscalFormState } from '@/components/sales/SaleAdditionalInfoDrawer'
import { formatModifierLines, parseStoredModifiers } from '@/utils/productModifiers'
import { calcPaymentChange } from '@/utils/money'
import { resolvePublicAssetUrl } from '@/config/apiBaseUrl'
import { getCompanyLogoDataUrlSync, getCompanyLogoForPrint } from '@/lib/companyConfig/store'
import { amountInWords } from '@/utils/amountInWords'

import { igvAffectationLabel } from '@/constants/igvAffectation'

export type SalePreviewFormItem = {
  code: string
  description: string
  unit: string
  quantity: number
  unit_price: number
  igv_affectation_type: string
  modifiers_json?: string
  item_note?: string
  pack_label?: string
}

export type SalePreviewSeries = {
  series: string
  doc_type: string
  sunat_code?: string
  current_number?: number
  correlative?: number
}

export type SalePreviewCompanyDraft = {
  trade_name?: string
  phone?: string
  address?: string
  email?: string
}

export type BuildSalePreviewPrintDataInput = {
  mode: 'nota-venta' | 'comprobante' | 'quotation'
  form: {
    sunat_code: string
    series_id: number | null
    issue_date: string
    due_date: string
    currency: string
    operation_type_code: string
    exchange_rate?: number | null
    notes?: string
  }
  items: SalePreviewFormItem[]
  saleCalc: {
    lines: Array<{
      subtotal: number
      taxAmount: number
      total: number
      storedDiscount?: number
      lineDiscountSubtotal?: number
      globalDiscountSubtotal?: number
    }>
  }
  subtotalGlobal: number
  taxGlobal: number
  /** Ya incluye el recargo al consumo (si hay). */
  totalGlobal: number
  /** Recargo al consumo (sin IGV) incluido en totalGlobal. */
  serviceChargeAmount?: number
  serviceChargeRate?: number
  lineDiscountTotal: number
  checkoutDiscountAmount: number
  selectedSeries: SalePreviewSeries | null
  selectedContact: Contact | null
  companyConfig: CompanyConfig | null
  companyDraft?: SalePreviewCompanyDraft
  branchName: string
  branchAddress?: string
  /** Líneas de exportación (leyenda y datos del huésped/país) que se anteponen a las notas del comprobante. */
  exportNotes?: string[]
  /** Teléfono propio de la sucursal activa; vacío/omitido = el de la empresa. */
  branchPhone?: string
  /** Nombre comercial propio de la sucursal activa; gana sobre el de la empresa. */
  branchTradeName?: string
  /** Logo ya resuelto de la sucursal activa (useBranchIdentity().logo); null/omitido = el de la empresa. */
  branchLogo?: string | null
  payments: Array<{ method: string; amount: string | number; reference?: string }>
  fiscalForm: SaleFiscalFormState
  isNotaVenta: boolean
  isDetraccion: boolean
  detractionPreview: DetraccionPreviewResult
  detraccionGoodCode: string
  detraccionGoodLabel?: string
  detractionBnAccount: string
  detraccionPayConstancyNumber?: string
  /** Solo 1004 (transporte de carga) — sección "DETALLE - SERVICIOS DE TRANSPORTE DE CARGA"
   * del PDF A4, igual que print_data.go en el backend (ver DetraccionPuntoOrigen y afines). */
  isDetraccionTransporte?: boolean
  transporte?: {
    puntoOrigen: string
    puntoDestino: string
    valorReferencialPen: number
    cargaEfectivaTm: number
    cargaUtilTm: number
    tripDetail?: string
    mtcRegistro?: string
    configuracionVehicular?: string
  }
  retentionPreview: RetentionPreview
  sellerName?: string
  paymentConditionCode?: 'cash' | 'credit'
  creditInstallments?: Array<{ due_date: string; amount: number | string }>
  isPrepaymentEmit?: boolean
  prepaymentConfig?: {
    emit_operation_type: string
    pdf_label: string
    affectation_groups: Array<{ value: string; label: string }>
  }
  prepaymentAffectationGroup?: string
  prepaymentDeduction?: {
    total: number
    rows: Array<{ document_number: string; related_doc_type: string; amount: number; total: number }>
  }
  /** Cuentas bancarias activas del tenant (para filtrar por receipt_bank_account_ids). */
  bankAccounts?: Array<{
    id: number
    name?: string
    bank_name?: string
    account_number?: string
    currency?: string
    active?: boolean
  }>
}

function isoDateToReceiptDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso ?? '').trim())
  if (!m) return iso
  return `${m[3]}/${m[2]}/${m[1]}`
}

function peruIssueTime(): string {
  try {
    return new Intl.DateTimeFormat('es-PE', {
      timeZone: 'America/Lima',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(new Date())
  } catch {
    const d = new Date()
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`
  }
}

/** Texto que reemplaza al número de comprobante en la previsualización (con guion para que no se le anteponga la serie). */
const PREVIEW_DOCUMENT_NUMBER = 'PREVIA-SIN-VALIDEZ'

/** Pipe SUNAT para QR (igual que backend); hash "0" porque aún no hay comprobante emitido. */
export function buildPreviewQrData(params: {
  sunatCode: string
  series: string
  documentNumber: string
  taxAmount: number
  total: number
  issueDate: string
  ruc: string
  client: { doc_type: string; doc_number: string } | null
}): string {
  const code = params.sunatCode.trim()
  if (code === '00' || code === 'QT') return ''

  let clienteTipo = '0'
  let clienteNumero = '99999999'
  if (params.client) {
    clienteTipo = String(params.client.doc_type ?? '0').trim() || '0'
    clienteNumero = String(params.client.doc_number ?? '99999999').trim() || '99999999'
  }

  const ruc = params.ruc.trim() || '0'
  let numero = params.documentNumber
  const dash = params.documentNumber.lastIndexOf('-')
  if (dash >= 0 && dash + 1 < params.documentNumber.length) {
    numero = params.documentNumber.slice(dash + 1)
  }

  return [
    ruc,
    code,
    params.series.trim(),
    numero,
    params.taxAmount.toFixed(2),
    params.total.toFixed(2),
    params.issueDate,
    clienteTipo,
    clienteNumero,
    '0',
  ].join('|')
}

// La nota NO se incrusta aquí a propósito: la agrega receiptItemDisplayDescription, que es
// el punto único de impresión. Si se hiciera en ambos sitios saldría duplicada en el preview.
// Tampoco los extras/presentación: modifiers_json viaja en el PrintItem y receiptItemDisplayDescription los
// desglosa (con "Precio base" y el precio de cada uno), igual que en el comprobante emitido.
function itemDescriptionForPrint(it: SalePreviewFormItem): string {
  return it.description.trim() || '—'
}

function resolveLogoUrl(logoUrl?: string): string | undefined {
  const raw = logoUrl?.trim()
  if (!raw) return undefined
  if (raw.startsWith('data:')) return raw
  // Preferir el data URL cacheado (poblado al iniciar sesión): sirve para
  // impresión directa y para el PDF sin CORS ni consultas al backend.
  const cached = getCompanyLogoDataUrlSync(raw)
  if (cached) return cached
  return resolvePublicAssetUrl(raw)
}

function buildFiscalBlock(input: BuildSalePreviewPrintDataInput): PrintFiscalContext | undefined {
  const {
    fiscalForm,
    isNotaVenta,
    isDetraccion,
    detractionPreview,
    detraccionGoodCode,
    detraccionGoodLabel,
    detractionBnAccount,
    detraccionPayConstancyNumber,
    isDetraccionTransporte,
    companyConfig,
    transporte,
    retentionPreview,
  } = input

  const guias = fiscalForm.guias
    .filter((g) => g.document_number.trim())
    .map((g) => ({ kind: g.reference_kind, number: g.document_number.trim() }))

  const fiscal: PrintFiscalContext = {}

  if (fiscalForm.purchase_order_number.trim()) {
    fiscal.purchase_order_number = fiscalForm.purchase_order_number.trim()
  }
  if (fiscalForm.fiscal_observations.trim()) {
    fiscal.fiscal_observations = fiscalForm.fiscal_observations.trim()
  }
  if (guias.length) fiscal.guias = guias

  if (!isNotaVenta && isDetraccion && detractionPreview.applicable) {
    fiscal.has_detraccion = true
    fiscal.detraccion_good_code = detraccionGoodCode
    fiscal.detraccion_good_label = detraccionGoodLabel
    fiscal.detraccion_rate_percent = detractionPreview.ratePercent
    fiscal.detraccion_amount = detractionPreview.detractionAmount
    fiscal.detraccion_bank_account = detractionBnAccount
    // Medio de pago de la detracción (catálogo 59): el mismo que usa la venta real (config de la
    // empresa o 001). Antes se ponía el código interno del pago ("detraccion_bn") y el PDF lo
    // mostraba tal cual como "MEDIO DE PAGO".
    const detPayCode = companyConfig?.detraction_default_payment_method?.trim() || '001'
    fiscal.detraccion_payment_method_code = detPayCode
    fiscal.detraccion_payment_method_label = SUNAT_MEDIO_PAGO[detPayCode]
    fiscal.detraccion_net_payable = detractionPreview.netPayable
    if (detraccionPayConstancyNumber?.trim()) {
      fiscal.detraccion_pay_constancy_number = detraccionPayConstancyNumber.trim()
    }
    // Sección "DETALLE - SERVICIOS DE TRANSPORTE DE CARGA" del PDF A4 — mismos campos que
    // print_data.go arma para la venta ya guardada (ver DetraccionPuntoOrigen y afines).
    if (isDetraccionTransporte && transporte) {
      fiscal.detraccion_punto_origen = transporte.puntoOrigen
      fiscal.detraccion_punto_destino = transporte.puntoDestino
      // Valor referencial, carga efectiva y carga útil son opcionales (ver
      // validateTransporteFields en el backend): si el usuario las dejó en blanco llegan en 0, y
      // no deben mostrarse en la previsualización como "S/ 0.00" / "0.00 TM" — el comprobante real
      // tampoco las enviará (ver transporteAttributes).
      if (transporte.valorReferencialPen > 0) fiscal.detraccion_valor_referencial = transporte.valorReferencialPen
      if (transporte.cargaEfectivaTm > 0) fiscal.detraccion_carga_efectiva_tm = transporte.cargaEfectivaTm
      if (transporte.cargaUtilTm > 0) fiscal.detraccion_carga_util_tm = transporte.cargaUtilTm
      if (transporte.tripDetail) fiscal.detraccion_trip_detail = transporte.tripDetail
      if (transporte.mtcRegistro) fiscal.detraccion_mtc_registro = transporte.mtcRegistro
      if (transporte.configuracionVehicular) {
        fiscal.detraccion_config_vehicular = transporte.configuracionVehicular
      }
    }
  } else if (!isNotaVenta && fiscalForm.has_igv_retention && retentionPreview.applicable) {
    fiscal.has_igv_retention = true
    fiscal.retention_applied = true
    fiscal.igv_retention_amount = retentionPreview.retentionAmount
    fiscal.net_collectible = retentionPreview.netCollectible
  }

  if (fiscalForm.show_terms_conditions) {
    fiscal.show_terms_conditions = true
    const terms = input.companyConfig?.terms_and_conditions?.trim()
    if (terms) fiscal.terms_text = terms
  }

  if (input.isPrepaymentEmit && input.prepaymentConfig) {
    fiscal.has_prepayment_emit = true
    fiscal.prepayment_label = input.prepaymentConfig.pdf_label
    fiscal.prepayment_affectation_group = input.prepaymentAffectationGroup
    fiscal.prepayment_related_doc_type = input.form.sunat_code === '01' ? '02' : '03'
  }

  if (input.prepaymentDeduction && input.prepaymentDeduction.rows.length > 0) {
    fiscal.has_prepayment_deduction = true
    fiscal.prepayment_deduction_total = input.prepaymentDeduction.total
    fiscal.prepayment_deductions = input.prepaymentDeduction.rows.map((r) => ({
      document_number: r.document_number,
      related_doc_type: r.related_doc_type,
      amount: r.amount,
      total: r.total,
    }))
  }

  if (
    !fiscal.has_detraccion &&
    !fiscal.has_igv_retention &&
    !fiscal.has_prepayment_emit &&
    !fiscal.has_prepayment_deduction &&
    !fiscal.purchase_order_number &&
    !fiscal.fiscal_observations &&
    !fiscal.guias?.length &&
    !fiscal.show_terms_conditions
  ) {
    return undefined
  }

  return fiscal
}

export function buildSalePreviewPrintData(input: BuildSalePreviewPrintDataInput): PrintData {
  const {
    mode,
    form,
    items,
    saleCalc,
    subtotalGlobal,
    taxGlobal,
    totalGlobal,
    serviceChargeAmount,
    serviceChargeRate,
    lineDiscountTotal,
    checkoutDiscountAmount,
    selectedSeries,
    selectedContact,
    companyConfig,
    companyDraft,
    branchName,
    branchAddress,
    exportNotes,
    branchPhone,
    branchTradeName,
    branchLogo,
    payments,
    fiscalForm,
    isNotaVenta,
    isDetraccion,
    detractionPreview,
    retentionPreview,
    sellerName,
  } = input

  const sunatCode =
    mode === 'quotation'
      ? 'QT'
      : (selectedSeries?.sunat_code ?? form.sunat_code).trim() || form.sunat_code

  const companyTradeName = (branchTradeName?.trim() || (companyDraft?.trade_name ?? companyConfig?.trade_name ?? '')).trim()
  // El teléfono propio de la sucursal gana sobre el de la empresa (misma regla que dirección y logo).
  const companyPhone = (branchPhone?.trim() || (companyDraft?.phone ?? companyConfig?.phone ?? '')).trim()
  const companyEmail = (companyDraft?.email ?? companyConfig?.email ?? '').trim()
  const companyAddress = (companyDraft?.address ?? companyConfig?.address ?? '').trim()
  const branchAddr = branchAddress?.trim() ?? ''

  const printItems: PrintItem[] = items.map((it, idx) => {
    const line = saleCalc.lines[idx]
    return {
      code: it.code || '—',
      description: itemDescriptionForPrint(it),
      unit: it.unit || 'NIU',
      quantity: it.quantity,
      unit_price: it.unit_price,
      discount: line?.storedDiscount ?? 0,
      line_discount_subtotal: line?.lineDiscountSubtotal ?? 0,
      global_discount_subtotal: line?.globalDiscountSubtotal ?? 0,
      subtotal: line?.subtotal ?? 0,
      tax_amount: line?.taxAmount ?? 0,
      total: line?.total ?? 0,
      igv_affectation_type: it.igv_affectation_type || '10',
      modifiers_json: it.modifiers_json,
      item_note: it.item_note,
      pack_label: it.pack_label,
    }
  })

  const totalsByAffectation: PrintData['totals_by_affectation'] = {}
  items.forEach((it, idx) => {
    const code = it.igv_affectation_type || '10'
    const line = saleCalc.lines[idx]
    if (!totalsByAffectation[code]) {
      totalsByAffectation[code] = {
        code,
        description: igvAffectationLabel(code),
        subtotal: 0,
        tax_amount: 0,
        total: 0,
      }
    }
    totalsByAffectation[code].subtotal += line?.subtotal ?? 0
    totalsByAffectation[code].tax_amount += line?.taxAmount ?? 0
    totalsByAffectation[code].total += line?.total ?? 0
  })

  const directPayments: PrintPayment[] = payments
    .filter((p) => Number(p.amount) > 0)
    .map((p) => ({
      method: p.method,
      amount: Number(p.amount),
      reference: p.reference?.trim() || undefined,
    }))

  const printPayments = [...directPayments]
  if (!isNotaVenta && isDetraccion && detractionPreview.applicable) {
    printPayments.push({
      method: DETRACCION_PAYMENT_METHOD_CODE,
      amount: detractionPreview.detractionAmount,
    })
  }

  let payable = totalGlobal
  if (!isNotaVenta && isDetraccion && detractionPreview.applicable) {
    payable = detractionPreview.netPayable
  } else if (!isNotaVenta && fiscalForm.has_igv_retention && retentionPreview.applicable) {
    payable = (retentionPreview.netCollectible ?? 0) + (serviceChargeAmount ?? 0)
  }

  const directPaid = directPayments.reduce((s, p) => s + p.amount, 0)
  const changeAmount = calcPaymentChange(directPaid, payable)

  const fiscal = buildFiscalBlock(input)

  const walletProvider = companyConfig?.wallet_provider?.trim().toLowerCase()
  const walletPhone = companyConfig?.wallet_phone?.trim()
  const walletQr = companyConfig?.wallet_qr_url?.trim()

  const seriesCode = selectedSeries?.series ?? 'PREVIEW'
  // El número real todavía no existe: mostrar el correlativo siguiente hacía que un ticket de
  // previsualización impreso pareciera una boleta emitida (y chocara con la que sí se emite después).
  // La marca de agua sola no basta: en impresoras térmicas el gris claro no se imprime.
  const documentNumber = PREVIEW_DOCUMENT_NUMBER
  const issueDateReceipt = isoDateToReceiptDate(form.issue_date)
  return {
    doc_type: selectedSeries?.doc_type ?? (mode === 'quotation' ? 'COTIZACION' : 'BOLETA'),
    sunat_code: sunatCode,
    series: seriesCode,
    number: documentNumber,
    issue_date: issueDateReceipt,
    issue_time: peruIssueTime(),
    currency: form.currency,
    exchange_rate: form.currency === 'USD' ? form.exchange_rate ?? null : null,
    operation_type_code: input.isPrepaymentEmit && input.prepaymentConfig
      ? input.prepaymentConfig.emit_operation_type
      : form.operation_type_code,
    // Sin QR: la previsualización no es un comprobante.
    qr_data: '',
    legend_text: amountInWords(totalGlobal, form.currency),
    valid_until: mode === 'quotation' ? isoDateToReceiptDate(form.due_date) : undefined,
    notes:
      mode === 'quotation' || mode === 'nota-venta'
        ? form.notes?.trim() || undefined
        : undefined,
    client: selectedContact
      ? {
          doc_type: selectedContact.doc_type,
          doc_number: selectedContact.doc_number,
          business_name: selectedContact.business_name,
          address: selectedContact.address,
          email: selectedContact.email,
        }
      : null,
    company: {
      ruc: companyConfig?.ruc ?? '',
      business_name: companyConfig?.business_name ?? '',
      trade_name: companyTradeName || undefined,
      // Sucursal primero (como el logo); la dirección de la empresa es el respaldo.
      address: branchAddr || companyAddress || undefined,
      phone: companyPhone || undefined,
      email: companyEmail || undefined,
      website: companyConfig?.website?.trim() || undefined,
      // Logo de la sucursal activa (mismo criterio que el backend en el ticket final); si no tiene,
      // getCompanyLogoForPrint da el de la empresa, que incluye el logo_data_url embebido.
      logo_url: branchLogo || getCompanyLogoForPrint() || resolveLogoUrl(companyConfig?.logo_url),
      additional_notes: [...(exportNotes ?? []), companyConfig?.additional_notes?.trim() ?? ''].filter(Boolean).join('\n') || undefined,
      // Nuevo RUS: no discriminar IGV en el impreso (solo el total). El XML sí lo lleva.
      show_igv_breakdown: String(companyConfig?.taxpayer_regime ?? '').toLowerCase() !== 'nrus',
      show_terms_on_ticket: Boolean(companyConfig?.show_terms_on_ticket),
      show_business_name_on_sale_note: companyConfig?.show_business_name_on_sale_note !== false,
      show_igv_breakdown_on_sale_note: companyConfig?.show_igv_breakdown_on_sale_note !== false,
      logo_size_ticket: companyConfig?.logo_size_ticket,
      logo_size_a4: companyConfig?.logo_size_a4,
      pdf_a4_design: companyConfig?.pdf_a4_design,
    },
    branch: {
      name: branchName || 'Principal',
      address: branchAddr || undefined,
    },
    items: printItems,
    subtotal: subtotalGlobal,
    tax_amount: taxGlobal,
    total: totalGlobal,
    service_charge_amount: serviceChargeAmount && serviceChargeAmount > 0 ? serviceChargeAmount : undefined,
    service_charge_rate: serviceChargeAmount && serviceChargeAmount > 0 ? serviceChargeRate : undefined,
    global_discount_amount: checkoutDiscountAmount > 0 ? checkoutDiscountAmount : undefined,
    line_discount_total: lineDiscountTotal > 0 ? lineDiscountTotal : undefined,
    totals_by_affectation: Object.keys(totalsByAffectation).length ? totalsByAffectation : undefined,
    payments: printPayments,
    change_amount: changeAmount > 0.009 ? changeAmount : undefined,
    seller_name: sellerName,
    payment_condition: input.paymentConditionCode === 'credit' ? 'Crédito' : 'Contado',
    credit_installments:
      input.paymentConditionCode === 'credit' && input.creditInstallments?.length
        ? input.creditInstallments.map((row, idx) => ({
            installment_no: idx + 1,
            due_date: isoDateToReceiptDate(row.due_date),
            amount: Number(row.amount) || 0,
            currency: form.currency,
            status: 'pending',
          }))
        : undefined,
    fiscal,
    payment_wallet:
      walletProvider && walletPhone && walletQr
        ? {
            provider: walletProvider,
            phone: walletPhone,
            qr_url: walletQr.startsWith('data:') ? walletQr : resolvePublicAssetUrl(walletQr),
            show_on_a4: Boolean(companyConfig?.wallet_show_on_a4),
            show_on_ticket: Boolean(companyConfig?.wallet_show_on_ticket),
          }
        : undefined,
    bank_accounts: (() => {
      const banks = buildPrintBankAccounts(
        companyConfig?.receipt_bank_account_ids,
        input.bankAccounts ?? [],
      )
      return banks.length > 0 ? banks : undefined
    })(),
  }
}

export function validateSalePreviewInput(input: BuildSalePreviewPrintDataInput): string | null {
  if (!input.items.length) return 'Agregue al menos un ítem para previsualizar'
  if (!input.form.series_id) return 'Seleccione una serie'
  for (const it of input.items) {
    if (!it.description.trim()) return 'Todos los ítems deben tener descripción'
  }
  return null
}
