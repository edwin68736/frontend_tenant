import { useEffect, useMemo, useRef, useState } from 'react'
import { formatPackLabel } from '@/utils/packLabel'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { Plus, Trash2, X, Package, UserPlus, ScanBarcode, Pencil, Loader2, Wallet, StickyNote, AlertTriangle } from 'lucide-react'
import { clsx } from 'clsx'
import { salesService, type CreateSaleInput } from '@/services/sales.service'
import { checkoutErrorMessage } from '@/utils/checkoutError'
import { contactsService, type Contact } from '@/services/contacts.service'
import { productsService, type Product } from '@/services/products.service'
import { companyService, tenantCanEmitFactura, type CompanyConfig } from '@/services/company.service'
import { BRAND_APP_LOGO } from '@/config/branding'
import { resolveCompanyLogoDisplayUrl } from '@/config/apiBaseUrl'
import { useAuth } from '@/contexts/AuthContext'
import { useBranch, useOnBranchChange } from '@/contexts/BranchContext'
import { useBranchIdentity } from '@/lib/branchIdentity/store'
import { usePendingWork } from '@/lib/branchScope/pendingWork'
import RequireModule from '@/components/ui/RequireModule'
import { Modal } from '@/components/ui/Modal'
import { ContactAddressPicker } from '@/components/contacts/ContactAddressPicker'
import { SearchableSelect } from '@/components/SearchableSelect'
import { ReceiptPrintModal } from '@/components/ui/ReceiptPrintModal'
import { QuickContactCreateModal } from '@/components/contacts/QuickContactCreateModal'
import { ProductPickerModal } from '@/components/sales/ProductPickerModal'
import { AddProductForm, type AddProductValues } from '@/components/sales/AddProductForm'
import { QuickProductCreateModal } from '@/components/products/QuickProductCreateModal'
import { PaymentMethodSelect } from '@/components/sales/PaymentMethodSelect'
import { PaymentDestinationSelect } from '@/components/sales/PaymentDestinationSelect'
import { SalePaymentConditionSection } from '@/components/sales/SalePaymentConditionSection'
import { ProductConfigureModal, productNeedsSaleConfiguration } from '@/components/pos/ProductConfigureModal'
import { ComboConfigureModal } from '@/components/pos/ComboConfigureModal'
import { MoneyAmountInput } from '@/components/pos/MoneyAmountInput'
import { TenantCompanyEditModal } from '@/components/sales/TenantCompanyEditModal'
import { SaleReceiptPreviewModal } from '@/components/sales/SaleReceiptPreviewModal'
import {
  catalogLineComboJson,
  catalogLineModifiersJson,
  createCatalogCartLine,
  type CatalogCartLine,
} from '@/utils/posCart'
import {
  descriptionWithPresentation,
  formatModifierLines,
  parseStoredModifiers,
  presentationIdFromSelection,
} from '@/utils/productModifiers'
import {
  SaleAdditionalInfoDrawer,
  emptySaleFiscalForm,
  type SaleFiscalFormState,
} from '@/components/sales/SaleAdditionalInfoDrawer'
import { SaleTermsConditionsControl } from '@/components/sales/SaleTermsConditionsControl'
import { usersService, type TenantUser } from '@/services/users.service'
import { buildFiscalReferences, hasFiscalContextContent, previewIgvRetention, validateIgvRetentionAtSave } from '@/utils/fiscalRetention'
import { formatSaleMoney, saleCurrencySymbol } from '@/utils/formatMoney'
import { useExchangeRate } from '@/hooks/useExchangeRate'
import { catalogsService, type DetraccionGood } from '@/services/catalogs.service'
import { UbigeoCascadeSelect } from '@/components/UbigeoCascadeSelect'
import { ExportServiceFields } from '@/components/sales/ExportServiceFields'
import { EMPTY_EXPORT_FORM, buildExportPayload, exportFormError, exportPrintLines, type ExportFormState } from '@/utils/exportService'
import { previewDetraccion, DETRACCION_PAYMENT_METHOD_CODE, DETRACCION_PAYMENT_METHOD_NAME } from '@/utils/fiscalDetraction'
import { filterOperationalPaymentMethods, findOperationalPaymentMethod, missingRequiredReference } from '@/utils/operationalPaymentMethods'
import {
  formatTipoDocIdentidadDisplay,
  EXPORT_OPERATION_OPTIONS,
  SALES_OPERATION_TYPE_OPTIONS,
  isExportOperation,
  SUNAT_TIPO_OPERACION_EXPORT_HOSPEDAJE,
  SUNAT_TIPO_OPERACION_DETRACCION,
  SUNAT_TIPO_OPERACION_NO_DOMICILIADOS,
  SUNAT_TIPO_OPERACION_TRANSPORTE_CARGA,
  SUNAT_TIPO_OPERACION_VENTA_INTERNA,
} from '@/constants/sunat'
import {
  applyPrepaymentDeductionToTotals,
  inferPrepaymentAffectationGroup,
  inferPrepaymentRelatedDocType,
  saleDeductibleBaseForGroup,
  validatePrepaymentItems,
  type PrepaymentAffectationGroup,
  type PrepaymentDeductionRow,
} from '@/utils/fiscalPrepayment'
import { usePrepaymentConfig } from '@/hooks/usePrepaymentConfig'
import { PrepaymentEmitSummary } from '@/components/prepayment/PrepaymentEmitSummary'
import type { PrintData } from '@/types/printData'
import { getTipoComprobanteLabel } from '@/constants/sunat'
import { SUNAT_MAX_MONTO_CLIENTE_SIN_RUC, SUNAT_RUC_LENGTH } from '@/constants/sunat'
import { cashbankService, type BankAccount, type CashSession, type PaymentMethodRecord } from '@/services/cashbank.service'
import { baseDiscountToDisplayAmount, calcSaleCheckout } from '@/utils/saleEngine'
import { calcItem, calcItemWithSubtotalDiscount, getAfectacionGroup, type SunatAfectacionGroup } from '@/utils/taxCalc'
import { addDaysToDateString, clampIssueDatePeru, getMaxIssueDatePeru, getMinIssueDatePeru, getTodayPeru, isIssueDateAllowed } from '@/utils/datesPeru'
import {
  normalizeQuantityForUnit,
  normalizeSunatUnit,
  sunatUnitSelectOptions,
  unitAllowsDecimals,
} from '@/constants/sunatUnits'
import { UnitQuantityInput } from '@/components/ui/UnitQuantityInput'
import { PRODUCT_IGV_AFFECTATION_OPTIONS, stripAffectationCodePrefix } from '@/constants/igvAffectation'
import type { CheckoutDiscountMode } from '@/utils/checkoutDiscount'
import { serviceChargeAmount, serviceChargeLabel } from '@/utils/serviceCharge'
import { roundSunat, calcPaymentChange, sumMoney, nonCashOverpay } from '@/utils/money'
import { quotationsService, type Quotation } from '@/services/quotations.service'
import { documentCopyService, type CopyDraftItem } from '@/services/documentCopy'
import { useBarcodeProductScanner } from '@/hooks/useBarcodeProductScanner'
import { useStockAvailability } from '@/hooks/useStockAvailability'
import { stockAvailabilityService } from '@/services/stockAvailability.service'
import {
  documentCheckItem,
  exceededLines,
  formStockLine,
  isSoldOut,
  limitQuantityChange,
  lineStockMessage,
  maxQuantity,
  planAdd,
  remainingStock,
  shortageMarks,
  shortageText,
  soldOutMessage,
  stockErrorInfo,
  stockLimitMessage, shownMax,
  stockProductIds,
  stockSignature,
  type StockShortage,
} from '@/utils/stockAvailability'
import { BarcodeScannerModal } from '@/components/barcode/BarcodeScannerModal'
import { ScannerModeControl } from '@/components/barcode/ScannerModeControl'
import {
  buildSalePreviewPrintData,
  validateSalePreviewInput,
  type SalePreviewSeries,
} from '@/utils/salePreviewPrintData'
import {
  type CreditInstallmentDraft,
  type CreditInstallmentMode,
  type PaymentConditionCode,
  roundMoney,
  splitIntoInstallments,
  sumInstallmentAmounts,
} from '@/utils/saleCreditPayment'
import { formatNumber } from '@/utils/formatNumber'

/** Tipo de serie de venta (desde API). */
type SeriesRow = SalePreviewSeries & {
  id: number
  doc_type: string
  branch_id?: number
  active?: boolean
  /** Comprobante preferido de la sucursal (Ajustes → Series). A lo sumo una serie lo trae en true. */
  is_default?: boolean
}

/** Ítem del detalle en el formulario (incluye datos para cálculo y envío). */
export interface SaleFormItem {
  product_id: number | null
  /** Variante/presentación elegida (ej. color), cuando el producto tiene presentaciones con
   *  stock propio. Sin esto, la venta descontaría el agregado del producto en vez de la variante. */
  presentation_id?: number
  /**
   * Unidad de venta elegida (ej. "Caja x12") — mismo contrato ya aceptado por
   * CreateSaleInput.items[].sale_unit_id desde Fase 7A (sales.service.ts:253). undefined = línea
   * legacy sin conversión (comportamiento previo, intacto). El backend resuelve toda la
   * conversión comercial→base; este campo solo identifica QUÉ SaleUnit se usó.
   */
  sale_unit_id?: number
  /**
   * Solo UI (nueva fase, mismo patrón que PurchaseLineItem en PurchaseRegisterPage.tsx/Fase 7H.5):
   * allow_fraction de la SaleUnit elegida, para que UnitQuantityInput sepa si esta línea admite
   * decimales sin volver a pedir la lista de SaleUnits al backend. NUNCA se envía al backend —
   * se omite explícitamente al construir el payload de POST /api/sales (ver handleSave).
   */
  sale_unit_allow_fraction?: boolean
  code: string
  description: string
  unit: string
  quantity: number
  unit_price: number
  /**
   * Solo UI: precio de catálogo en SOLES con el que entró la línea (el catálogo está en soles). Mientras la línea no se
   * edite a mano, su precio en el documento se recalcula como pen_unit_price ÷ TC cuando el documento es en USD (o queda
   * igual en PEN), de modo que cambiar la moneda o el TC nunca deja precios en soles etiquetados como dólares. Se
   * descarta al construir el payload y se pierde si el usuario teclea el precio.
   */
  pen_unit_price?: number
  /** Solo UI, al duplicar un documento: precio de catálogo vigente (soles) para avisar y aplicar «Usar precios actuales». */
  copy_pen_price?: number
  copy_includes_igv?: boolean
  igv_affectation_type: string
  /** Solo UI: afectación original de la línea mientras la operación es una exportación (IGV 0); se restaura al salir de la exportación. */
  igv_affectation_original?: string
  price_includes_igv: boolean
  line_discount_mode?: CheckoutDiscountMode
  line_discount_value?: number
  /** Solo para productos con series; no usado en registro avanzado por defecto */
  serials?: string[]
  /** Clave de fusión cuando el mismo producto tiene distinta configuración */
  line_key?: string
  modifiers_json?: string
  /** Selección del combo; vacío en productos normales. */
  combo_json?: string
  item_note?: string
  /** Contenido de la unidad de venta («12 UND»); solo alimenta la vista previa (el comprobante usa el que congela el servidor). */
  pack_label?: string
  /** Solo UI (tope de stock): factor de la unidad de venta y componentes elegidos del combo. No se envían. */
  sale_unit_factor?: number
  combo_components?: { productId: number; quantity: number }[]
}

/** ¿La cantidad de la línea admite decimales? */
function saleItemAllowsDecimals(it: SaleFormItem): boolean {
  if (it.sale_unit_id != null) return Boolean(it.sale_unit_allow_fraction)
  if (it.combo_json) return false
  return unitAllowsDecimals(it.unit)
}

/** Series guardadas en la línea de la cotización (JSON de strings); vacío si no hay o es inválido. */
function parseSerialsJson(raw?: string): string[] | undefined {
  if (!raw) return undefined
  try {
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) && parsed.every((x) => typeof x === 'string') ? (parsed as string[]) : undefined
  } catch {
    return undefined
  }
}

const PER_PAGE = 10
const IGV_AFFECTATION_OPTIONS = PRODUCT_IGV_AFFECTATION_OPTIONS
/** Igual que la columna item_note del backend (varchar 255). */
const ITEM_NOTE_MAX_LENGTH = 255
/** Igual que la columna description de tenant_sale_items/tenant_quotation_items (varchar 255).
 *  Pasarse hace fallar el INSERT ("Data too long") y aborta la emisión del comprobante. */
const ITEM_DESCRIPTION_MAX_LENGTH = 255

type ManualItemDraft = Omit<SaleFormItem, 'product_id' | 'serials'>

const INITIAL_MANUAL_ITEM_DRAFT: ManualItemDraft = {
  code: 'MANUAL',
  description: '',
  unit: 'NIU',
  quantity: 1,
  unit_price: 0,
  igv_affectation_type: '10',
  price_includes_igv: true,
}

function docTypeToSunatCode(docType: string): string {
  const u = (docType || '').toUpperCase()
  if (u.includes('NOTA') && u.includes('VENTA')) return '00'
  if (u === 'BOLETA') return '03'
  if (u === 'FACTURA') return '01'
  return ''
}

export type SalesRegisterMode = 'nota-venta' | 'comprobante' | 'quotation'

function seriesCategoryForMode(mode: SalesRegisterMode): string {
  return mode === 'quotation' ? 'cotizacion' : 'venta'
}

function codesForMode(mode: SalesRegisterMode, billingOk: boolean, canFactura = true): string[] {
  if (mode === 'quotation') return ['QT']
  if (mode === 'nota-venta') return ['00']
  if (!billingOk) return []
  return canFactura ? ['03', '01'] : ['03'] // p. ej. Nuevo RUS: sin factura
}

function defaultCodeForMode(mode: SalesRegisterMode): string {
  if (mode === 'quotation') return 'QT'
  return mode === 'nota-venta' ? '00' : '03'
}

/**
 * Comprobante inicial a mostrar: el marcado como is_default en Ajustes → Series para esta
 * sucursal (mismo criterio que ya usa el checkout POS), si aplica al modo actual y sigue
 * disponible. 'nota-venta' y 'quotation' tienen un único tipo fijo y no consultan is_default;
 * si ninguna serie de 'comprobante' trae el flag, cae al comportamiento previo (Boleta).
 */
function pickDefaultSalesCode(mode: SalesRegisterMode, ventaSeries: SeriesRow[], availableCodes: string[]): string {
  const fallback = defaultCodeForMode(mode)
  if (mode !== 'comprobante') return fallback
  const preferred = ventaSeries.find((s) => {
    if (!s.is_default) return false
    const code = (s.sunat_code ?? '').trim() || docTypeToSunatCode(s.doc_type)
    return availableCodes.includes(code)
  })
  if (!preferred) return fallback
  return (preferred.sunat_code ?? '').trim() || docTypeToSunatCode(preferred.doc_type)
}

function resolveCashMethodCode(methods: PaymentMethodRecord[]): string {
  const cash = methods.find(
    (m) => m.code === 'cash' || String(m.destination_type ?? '').toLowerCase() === 'cash',
  )
  return cash?.code ?? methods[0]?.code ?? 'cash'
}

function catalogLineToSaleItem(line: CatalogCartLine): SaleFormItem {
  const p = line.product
  return {
    product_id: p.id,
    presentation_id: presentationIdFromSelection(line.modifiers),
    sale_unit_id: line.sale_unit?.id,
    sale_unit_allow_fraction: line.sale_unit?.allow_fraction,
    line_key: line.configureKey,
    code: p.code ?? '',
    // Con presentación, "Producto - Presentación" (igual que el POS): la descripción es lo que
    // llega al XML y al A4/ticket, que no leen modifiers_json. Antes solo el nombre: la
    // previsualización mostraba la presentación pero el comprobante emitido no.
    description: descriptionWithPresentation(p.name, line.modifiers),
    // Con unidad de venta (Gramo, Caja…) la línea se declara con SU unidad SUNAT, no con la del producto.
    unit: line.sale_unit?.unit || normalizeSunatUnit(p.unit ?? '', p.type ?? 'product'),
    quantity: line.quantity,
    unit_price: line.unit_price,
    igv_affectation_type: p.igv_affectation_type ?? '10',
    price_includes_igv: p.price_includes_igv ?? true,
    modifiers_json: catalogLineModifiersJson(line),
    combo_json: catalogLineComboJson(line),
    item_note: line.notes?.trim() || undefined,
    pack_label: formatPackLabel(line.sale_unit?.conversion_factor, p.unit) || undefined,
    serials: line.serials,
    sale_unit_factor: line.sale_unit?.conversion_factor,
    combo_components: line.combo?.components.map((c) => ({ productId: c.product_id, quantity: c.quantity })),
  }
}

function saleItemFromProduct(p: Product): SaleFormItem {
  return catalogLineToSaleItem(createCatalogCartLine(p))
}

function saleItemMergeKey(it: SaleFormItem): string {
  // La identidad del producto (ID + código) SIEMPRE forma parte de la clave.
  // line_key (configureKey) solo distingue configuraciones del MISMO producto
  // (modificadores/notas/precio/series); por sí solo colisiona entre productos
  // distintos con el mismo precio, por eso no debe usarse aislado.
  const productPart = `pid-${it.product_id ?? 'manual'}-${it.code ?? ''}`
  const variantPart = it.line_key ?? `u-${it.unit_price}`
  return `${productPart}::${variantPart}`
}

/** Dos líneas del mismo producto solo se suman si todo lo que se puede definir al agregar es igual. */
function sameSaleLineTerms(a: SaleFormItem, b: SaleFormItem): boolean {
  const discount = (it: SaleFormItem) => ((it.line_discount_value ?? 0) > 0 ? `${it.line_discount_mode ?? 'amount'}:${it.line_discount_value}` : '')
  return (
    a.unit_price === b.unit_price &&
    a.igv_affectation_type === b.igv_affectation_type &&
    a.price_includes_igv === b.price_includes_igv &&
    (a.item_note ?? '') === (b.item_note ?? '') &&
    discount(a) === discount(b)
  )
}

/**
 * Línea a la que se suma lo agregado (-1 = línea nueva). Desde el formulario («exact») solo una idéntica; el escáner
 * prefiere la idéntica y, si no hay, la del mismo producto y configuración, como siempre.
 */
function findMergeIndex(items: SaleFormItem[], item: SaleFormItem, exact: boolean): number {
  const key = saleItemMergeKey(item)
  const same = items.findIndex((it) => saleItemMergeKey(it) === key && sameSaleLineTerms(it, item))
  if (same >= 0 || exact) return same
  return items.findIndex((it) => saleItemMergeKey(it) === key)
}

type SaleAddOptions = {
  /** El precio ya viene en la moneda del documento (escrito a mano): no se convierte ni sigue al catálogo. */
  docPrice?: boolean
  exact?: boolean
}

type SalesRegisterPageProps = { mode?: SalesRegisterMode; quotationId?: number }

export default function SalesRegisterPage({ mode = 'comprobante', quotationId }: SalesRegisterPageProps) {
  // Cambiar esta key re-monta el formulario desde cero ("Nueva venta" sin recargar la página).
  const [resetKey, setResetKey] = useState(0)
  return (
    <RequireModule moduleKey="sales">
      <SalesRegisterContent
        key={resetKey}
        mode={mode}
        quotationId={quotationId}
        onRequestNewDocument={() => setResetKey((k) => k + 1)}
      />
    </RequireModule>
  )
}

function SalesRegisterContent({
  mode,
  quotationId,
  onRequestNewDocument,
}: {
  mode: SalesRegisterMode
  quotationId?: number
  onRequestNewDocument: () => void
}) {
  const navigate = useNavigate()
  const location = useLocation()
  const [searchParams] = useSearchParams()
  const fromQuotationParam = searchParams.get('from_quotation')
  const fromQuotationId =
    fromQuotationParam && Number.isFinite(Number(fromQuotationParam)) ? Number(fromQuotationParam) : null
  const isNotaVenta = mode === 'nota-venta'
  const isQuotation = mode === 'quotation'
  const editingQuotationId = isQuotation && quotationId && quotationId > 0 ? quotationId : null
  const linkQuotationId = fromQuotationId ?? null
  // «Duplicar»: precarga las líneas de otro documento en uno nuevo. No lo enlaza ni lo marca convertido (eso es from_quotation).
  const copyParam = Number(searchParams.get(isQuotation ? 'copy_quotation' : 'copy_sale'))
  const copyId = !editingQuotationId && (isQuotation || isNotaVenta) && copyParam > 0 ? copyParam : null
  const { user, hasModule, hasPermission } = useAuth()
  // sales.override_price (incidente 2026-09-17): sin el permiso, el precio unitario queda de
  // solo lectura — protección de UI, el backend igual re-valida contra el catálogo por su cuenta.
  const canOpenCash = hasPermission('cashbank.open')
  const canEditPrice = hasPermission('sales.override_price')
  const { activeBranchId, activeBranch } = useBranch()
  // Identidad impresa de la sucursal activa (dirección, logo) con respaldo a la empresa; BranchBrief no la trae.
  const branchIdentity = useBranchIdentity()
  const [series, setSeries] = useState<SeriesRow[]>([])
  const [customers, setCustomers] = useState<Contact[]>([])
  const [taxRate, setTaxRate] = useState(18)
  const [taxConfig, setTaxConfig] = useState<{ taxRate: number; igvRegime?: string; taxBenefitZone?: boolean }>({ taxRate: 18 })
  const [showProductPicker, setShowProductPicker] = useState(false)
  const [showAddForm, setShowAddForm] = useState(false)
  /** Producto elegido en el formulario, ya configurado y con precio de catálogo (soles). */
  const [formPick, setFormPick] = useState<{ key: number; product: Product; item: SaleFormItem } | null>(null)
  const [showQuickProduct, setShowQuickProduct] = useState(false)
  /** A dónde va lo que salga de «Configurar»: al formulario o directo al detalle (escáner). */
  const addTargetRef = useRef<'form' | 'detail'>('detail')
  const [productToConfigure, setProductToConfigure] = useState<Product | null>(null)
  // Caché de "¿este producto tiene SaleUnits activas?" — mismo patrón que saleUnitsCacheRef en
  // POSPage.tsx (Fase 7E), duplicado aquí a propósito en vez de extraerlo a un helper compartido
  // (extraerlo obligaría a tocar POSPage.tsx, fuera de alcance de esta fase). Vive por sesión del
  // formulario, sin necesidad de persistir entre documentos.
  const saleUnitsCacheRef = useRef<Map<number, boolean>>(new Map())
  const [comboToConfigure, setComboToConfigure] = useState<Product | null>(null)
  const [showManualItemModal, setShowManualItemModal] = useState(false)
  /** Índice de la línea del carrito que se está editando (null = ninguno). */
  const [editItemIdx, setEditItemIdx] = useState<number | null>(null)
  const [form, setForm] = useState<{
    branch_id: number
    contact_id: number | null
    sunat_code: string
    series_id: number | null
    issue_date: string
    due_date: string
    currency: string
    operation_type_code: string
    exchange_rate: string
    payment_method: string
    notes: string
  }>({
    branch_id: 0,
    contact_id: null,
    sunat_code: '03',
    series_id: null,
    issue_date: getTodayPeru(),
    due_date: getTodayPeru(),
    currency: 'PEN',
    operation_type_code: SUNAT_TIPO_OPERACION_VENTA_INTERNA,
    exchange_rate: '',
    payment_method: 'efectivo',
    notes: '',
  })
  const [items, setItems] = useState<SaleFormItem[]>([])
  // Stock: venta y nota de venta no dejan pasarse; la cotización no mueve stock y solo advierte.
  const blockStock = !isQuotation
  const canViewStock = hasPermission('pos.view_stock')
  const stock = useStockAvailability(activeBranchId)
  const itemsRef = useRef(items)
  itemsRef.current = items
  /** Faltantes que informó el servidor, por línea; dejan de valer si cambian los ítems revisados. */
  const [serverStockMarks, setServerStockMarks] = useState<{ signature: string; byIndex: Record<number, string> }>({ signature: '', byIndex: {} })
  // Exportación de servicios (0201/0202/0208): datos que pide la operación elegida.
  const [exportForm, setExportForm] = useState<ExportFormState>(EMPTY_EXPORT_FORM)
  usePendingWork(
    isQuotation ? 'cotización en edición' : isNotaVenta ? 'nota de venta en edición' : 'venta en edición',
    items.length > 0,
  )
  const [lastAddedProductId, setLastAddedProductId] = useState<number | null>(null)
  const [saving, setSaving] = useState(false)
  const [loading, setLoading] = useState(true)
  const [sunatEnabled, setSunatEnabled] = useState(true)
  const [canFactura, setCanFactura] = useState(true)
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethodRecord[]>([])
  /** Cotización: métodos de pago de REFERENCIA (cómo piensa pagar el cliente). No registran cobro. */
  const [refPayments, setRefPayments] = useState<{ method: string; amount: string; reference: string }[]>([])
  const [payments, setPayments] = useState<{ method: string; amount: string; reference: string; destination_account_id?: string }[]>([
    { method: 'cash', amount: '0.00', reference: '' },
  ])
  const [paymentConditionCode, setPaymentConditionCode] = useState<PaymentConditionCode>('cash')
  const [creditMode, setCreditMode] = useState<CreditInstallmentMode>('single')
  const [installmentCount, setInstallmentCount] = useState(3)
  const [creditFirstDueDate, setCreditFirstDueDate] = useState(getTodayPeru())
  const [creditInstallments, setCreditInstallments] = useState<CreditInstallmentDraft[]>([])
  const [cashSession, setCashSession] = useState<CashSession | null>(null)
  const [openingCash, setOpeningCash] = useState(false)
  const [cashOpeningBalance, setCashOpeningBalance] = useState(0)
  const [bankAccounts, setBankAccounts] = useState<BankAccount[]>([])
  const [printData, setPrintData] = useState<PrintData | null>(null)
  const [receiptModalOpen, setReceiptModalOpen] = useState(false)
  const [lastSale, setLastSale] = useState<{ id: number; number: string; total: number } | null>(null)
  const [addClientOpen, setAddClientOpen] = useState(false)
  // Dirección del cliente elegida para el comprobante (null = la principal). Solo ventas/NV, no cotizaciones.
  const [contactAddressId, setContactAddressId] = useState<number | null>(null)
  /** Texto tecleado en el buscador de cliente cuando no hubo match — precarga el modal de nuevo cliente. */
  const [newClientQuery, setNewClientQuery] = useState('')
  /** Índice de la línea cuya nota se está editando; null = modal cerrado. */
  const [itemNoteIdx, setItemNoteIdx] = useState<number | null>(null)
  const [itemNoteDraft, setItemNoteDraft] = useState('')
  const [companyConfig, setCompanyConfig] = useState<CompanyConfig | null>(null)
  const logoInputRef = useRef<HTMLInputElement>(null)
  const [uploadingLogo, setUploadingLogo] = useState(false)
  const [companyEditOpen, setCompanyEditOpen] = useState(false)
  const [previewPrintData, setPreviewPrintData] = useState<PrintData | null>(null)
  const [previewModalOpen, setPreviewModalOpen] = useState(false)
  const [previewLoading, setPreviewLoading] = useState(false)
  const [discountMode, setDiscountMode] = useState<CheckoutDiscountMode>('percent')
  const [discountValue, setDiscountValue] = useState(0)
  const [fiscalDrawerOpen, setFiscalDrawerOpen] = useState(false)
  const [fiscalForm, setFiscalForm] = useState<SaleFiscalFormState>(() => {
    let sellerId: number | null = null
    try {
      const raw = localStorage.getItem('user')
      if (raw) {
        const parsed = JSON.parse(raw) as { id?: number }
        if (typeof parsed.id === 'number') sellerId = parsed.id
      }
    } catch {
      /* ignore */
    }
    return emptySaleFiscalForm(sellerId)
  })
  const [tenantUsers, setTenantUsers] = useState<TenantUser[]>([])
  const [detraccionGoods, setDetraccionGoods] = useState<DetraccionGood[]>([])
  const [detraccionTransportGoods, setDetraccionTransportGoods] = useState<DetraccionGood[]>([])
  const [detraccionGoodCode, setDetraccionGoodCode] = useState('')
  // N° de constancia de pago (1001 y 1004): solo referencia impresa, no viaja a SUNAT — ver
  // database.TenantSaleDetraccion.PayConstancyNumber. Campo que tenía el sistema anterior y
  // Tukifac no, agregado a pedido del usuario (14-sep-2026).
  const [detraccionPayConstancyNumber, setDetraccionPayConstancyNumber] = useState('')
  // Autodetracción: el cliente paga el total (neto + detracción) y yo deposito la detracción en el BN.
  const [selfDetraction, setSelfDetraction] = useState(false)
  // Campos exclusivos de 1004 (transporte de carga) — se envían al comprobante como
  // AdditionalItemProperty (catálogo 55 SUNAT), captura manual (ver internal/detraccion/service.go).
  // Registro MTC y configuración vehicular quedan OPCIONALES: el sistema anterior nunca los pidió
  // ni los envió a SUNAT y jamás tuvo problemas de validación por eso (ver
  // validateTransporteFields en el backend) — se siguen aceptando si el usuario los completa, pero
  // ya no bloquean el guardado.
  // Origen/destino se capturan como ubigeo (selector en cascada departamento→provincia→distrito,
  // un solo campo) + dirección, igual que el sistema anterior — se componen en un solo string al
  // guardar porque el backend/XML SUNAT siguen esperando punto_origen/punto_destino como texto libre.
  // trip_detail ("Detalle del viaje", obligatorio como en el sistema anterior) es solo referencia
  // interna/impresión — este sistema no tiene un nodo UBL equivalente en la factura, a diferencia
  // del sistema anterior (cac:Despatch/Instructions); ver TripDetail en migrations.go.
  const [transporteForm, setTransporteForm] = useState({
    valor_referencial_pen: '',
    mtc_registro: '',
    configuracion_vehicular: '',
    origen_ubigeo: '',
    origen_ubigeo_label: '',
    origen_direccion: '',
    destino_ubigeo: '',
    destino_ubigeo_label: '',
    destino_direccion: '',
    carga_efectiva_tm: '',
    carga_util_tm: '',
    valor_ref_carga_efectiva_pen: '',
    valor_ref_carga_util_pen: '',
    trip_detail: '',
  })
  const [emitPrepayment, setEmitPrepayment] = useState(false)
  // Recargo al consumo (DL 25988): marcado por defecto cuando el tenant lo tiene activado.
  const [applyServiceCharge, setApplyServiceCharge] = useState(true)
  const [copyInfo, setCopyInfo] = useState<{
    number: string
    skipped: { description: string; reason: string }[]
    contactMissing: boolean
    /** Líneas que entraron con un precio distinto al del original por no tener permiso de cambiar precios. */
    repriced: number
  } | null>(null)
  const [deductPrepayment, setDeductPrepayment] = useState(false)
  const [prepaymentDeductionRows, setPrepaymentDeductionRows] = useState<PrepaymentDeductionRow[]>([])
  const [prepaymentAffectationGroup, setPrepaymentAffectationGroup] =
    useState<PrepaymentAffectationGroup>('gravado')

  const {
    loading: tcLoading,
    error: tcError,
    exchangeRate: tcAutoRate,
    isFallback: tcIsFallback,
    meta: tcMeta,
  } = useExchangeRate(form.issue_date, { enabled: true })

  const isDetraccionTransporte = form.operation_type_code === SUNAT_TIPO_OPERACION_TRANSPORTE_CARGA
  // isDetraccion cubre ambas variantes (1001 general, 1004 transporte de carga): comparten toda
  // la infraestructura ya construida — moneda forzada a PEN, exclusión con retención IGV y
  // anticipo, preview, payload de guardado — y solo 1004 difiere en el combo de bien/servicio
  // (limitado a 027) y los campos adicionales de transporte.
  const isDetraccion =
    form.operation_type_code === SUNAT_TIPO_OPERACION_DETRACCION || isDetraccionTransporte
  const isPrepaymentEmit = emitPrepayment
  const prepaymentDeductionBase = useMemo(
    () => prepaymentDeductionRows.reduce((s, r) => s + (r.amount > 0 ? r.amount : 0), 0),
    [prepaymentDeductionRows],
  )
  const prepaymentDeductionRowsTotal = useMemo(
    () => prepaymentDeductionRows.reduce((s, r) => s + (r.amount > 0 && r.total > 0 ? r.total : 0), 0),
    [prepaymentDeductionRows],
  )
  const isPrepaymentDeduct =
    deductPrepayment && prepaymentDeductionRows.some((r) => r.source_sale_id && r.amount > 0)
  const prepaymentConfigQuery = usePrepaymentConfig(!isNotaVenta && !isQuotation)
  const prepaymentConfig = prepaymentConfigQuery.config

  const parsedExchangeRate = useMemo(() => {
    const n = parseFloat(form.exchange_rate.replace(',', '.'))
    return Number.isFinite(n) && n > 0 ? n : null
  }, [form.exchange_rate])

  // Moneda del documento: el catálogo está en soles; en un documento en USD cada precio se convierte con el TC (÷ TC).
  const usdRate = form.currency === 'USD' ? parsedExchangeRate : null
  const toDocPrice = (penPrice: number) => (usdRate ? Math.round((penPrice / usdRate) * 1e6) / 1e6 : penPrice)
  const [pendingConvertFrom, setPendingConvertFrom] = useState<'PEN' | 'USD' | null>(null)
  /** Cambia la moneda del documento y reconvierte (sin perder valor) las líneas manuales y los descuentos en monto. */
  const changeCurrency = (next: string) => {
    if (next === form.currency) return
    setPendingConvertFrom(form.currency === 'USD' ? 'USD' : 'PEN')
    setForm((f) => ({ ...f, currency: next }))
  }
  // Líneas de catálogo (con precio en soles de origen): el precio del documento se deriva siempre de ese precio y del TC.
  useEffect(() => {
    setItems((prev) => {
      let changed = false
      const next = prev.map((it) => {
        if (it.pen_unit_price == null) return it
        const target = form.currency === 'USD' ? (parsedExchangeRate ? Math.round((it.pen_unit_price / parsedExchangeRate) * 1e6) / 1e6 : null) : it.pen_unit_price
        if (target == null || Math.abs(target - it.unit_price) < 1e-9) return it
        changed = true
        return { ...it, unit_price: target }
      })
      return changed ? next : prev
    })
  }, [form.currency, parsedExchangeRate])
  // Al cambiar de moneda: líneas manuales (sin precio de catálogo) y descuentos en monto conservan su valor (PEN→USD divide,
  // USD→PEN multiplica) con el TC vigente; si el TC aún no está, la conversión espera.
  useEffect(() => {
    if (!pendingConvertFrom) return
    if (!parsedExchangeRate) return
    const factor = pendingConvertFrom === 'PEN' ? 1 / parsedExchangeRate : parsedExchangeRate
    const r6 = (v: number) => Math.round(v * 1e6) / 1e6
    setItems((prev) =>
      prev.map((it) => ({
        ...it,
        unit_price: it.pen_unit_price == null ? r6(it.unit_price * factor) : it.unit_price,
        line_discount_value:
          it.line_discount_mode === 'amount' && it.line_discount_value ? r6(it.line_discount_value * factor) : it.line_discount_value,
      })),
    )
    if (discountMode === 'amount' && discountValue > 0) setDiscountValue(r6(discountValue * factor))
    setPendingConvertFrom(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingConvertFrom, parsedExchangeRate])

  const moneySym = saleCurrencySymbol(form.currency)
  const fmt = (n: number) => formatSaleMoney(n, form.currency)

  // Cotización: el TC automático solo rellena un campo vacío o uno que aún tiene el TC anterior;
  // si la cotización guardada (o el usuario) ya fijó un TC propio, no se pisa.
  const prevAutoRateRef = useRef('')
  useEffect(() => {
    if (!tcAutoRate) return
    if (isQuotation) {
      const prevAuto = prevAutoRateRef.current
      setForm((f) =>
        !f.exchange_rate || f.exchange_rate === prevAuto ? { ...f, exchange_rate: tcAutoRate } : f,
      )
      prevAutoRateRef.current = tcAutoRate
      return
    }
    setForm((f) => (f.exchange_rate === tcAutoRate ? f : { ...f, exchange_rate: tcAutoRate }))
  }, [tcAutoRate, isQuotation])

  useEffect(() => {
    if (!user?.id) return
    setFiscalForm((f) => (f.seller_user_id == null ? { ...f, seller_user_id: user.id } : f))
  }, [user?.id])

  useEffect(() => {
    if (isNotaVenta || isQuotation) return
    catalogsService.detraccionGoods().then(setDetraccionGoods).catch(() => {})
    catalogsService.detraccionTransportGoods().then(setDetraccionTransportGoods).catch(() => {})
  }, [isNotaVenta, isQuotation])

  useEffect(() => {
    if (form.sunat_code !== '01' && form.operation_type_code === SUNAT_TIPO_OPERACION_DETRACCION) {
      setForm((f) => ({ ...f, operation_type_code: SUNAT_TIPO_OPERACION_VENTA_INTERNA }))
      setDetraccionGoodCode('')
    }
    // 0401 (ventas no domiciliados) también es exclusivo de factura — mismo criterio que 1001.
    if (form.sunat_code !== '01' && form.operation_type_code === SUNAT_TIPO_OPERACION_NO_DOMICILIADOS) {
      setForm((f) => ({ ...f, operation_type_code: SUNAT_TIPO_OPERACION_VENTA_INTERNA }))
    }
    // 1004 (transporte de carga) también es exclusiva de factura.
    if (form.sunat_code !== '01' && form.operation_type_code === SUNAT_TIPO_OPERACION_TRANSPORTE_CARGA) {
      setForm((f) => ({ ...f, operation_type_code: SUNAT_TIPO_OPERACION_VENTA_INTERNA }))
      setDetraccionGoodCode('')
    }
    // Exportación de servicios: solo factura o boleta, y solo si la empresa la habilitó.
    if (
      isExportOperation(form.operation_type_code) &&
      (!['01', '03'].includes(form.sunat_code) ||
        companyConfig?.exports_enabled !== true ||
        (form.operation_type_code === SUNAT_TIPO_OPERACION_EXPORT_HOSPEDAJE && form.sunat_code !== '01'))
    ) {
      setForm((f) => ({ ...f, operation_type_code: SUNAT_TIPO_OPERACION_VENTA_INTERNA }))
    }
  }, [form.sunat_code, form.operation_type_code, companyConfig?.exports_enabled])

  // Exportación = sin IGV: todas las líneas pasan a afectación 40 (el servidor también lo fuerza) y recuperan la suya al salir.
  const isExportOp = isExportOperation(form.operation_type_code)
  useEffect(() => {
    setItems((prev) => {
      if (isExportOp) {
        if (prev.every((it) => it.igv_affectation_type === '40')) return prev
        return prev.map((it) =>
          it.igv_affectation_type === '40' ? it : { ...it, igv_affectation_original: it.igv_affectation_type, igv_affectation_type: '40' },
        )
      }
      if (prev.every((it) => !it.igv_affectation_original)) return prev
      return prev.map((it) =>
        it.igv_affectation_original ? { ...it, igv_affectation_type: it.igv_affectation_original, igv_affectation_original: undefined } : it,
      )
    })
  }, [isExportOp, items])

  useEffect(() => {
    if (!emitPrepayment) return
    const inferred = inferPrepaymentAffectationGroup(items)
    if (inferred) setPrepaymentAffectationGroup(inferred)
  }, [emitPrepayment, items])

  useEffect(() => {
    if (isDetraccion) {
      setEmitPrepayment(false)
      setDeductPrepayment(false)
      setPrepaymentDeductionRows([])
    } else {
      setSelfDetraction(false)
    }
  }, [isDetraccion])

  useEffect(() => {
    if (isDetraccion && form.currency !== 'PEN') {
      setForm((f) => ({ ...f, currency: 'PEN' }))
    }
  }, [isDetraccion, form.currency])

  useEffect(() => {
    const seriesCategory = seriesCategoryForMode(mode)
    Promise.all([
      // force: true — esta pantalla decide qué se imprime (términos y condiciones, logo,
      // cuentas bancarias, etc.); un caché viejo aquí podía dejar "Términos y condiciones"
      // sin mostrarse aunque ya estuviera configurado y guardado correctamente en el backend.
      companyService.getConfig({ force: true }),
      companyService.listSeries({ branch_id: activeBranchId, category: seriesCategory }),
      companyService.getSunat(),
      contactsService.list('', 'customer'),
      contactsService.getDefault(),
      cashbankService.listPaymentMethods(),
      cashbankService.getOpenSession(activeBranchId || undefined),
      usersService.listUsers().catch(() => []),
      cashbankService.listBankAccounts(true).catch(() => [] as BankAccount[]),
    ])
      .then(([company, seriesList, sunat, customerList, defaultClient, methods, session, users, banks]) => {
        setCompanyConfig(company ?? null)
        setBankAccounts(Array.isArray(banks) ? banks : [])
        // Preferencia global de empresa (no solo la venta actual).
        if (!editingQuotationId) {
          setFiscalForm((prev) => ({
            ...prev,
            show_terms_conditions: Boolean(company?.show_terms_conditions),
          }))
        }
        setCashSession(session)
        setTenantUsers(Array.isArray(users) ? users : [])
        setSunatEnabled(sunat?.sunat_enabled ?? true)
        const ventaSeries = (seriesList ?? []) as SeriesRow[]
        setSeries(ventaSeries)
        setTaxRate(sunat?.tax_rate ?? 18)
        setTaxConfig({ taxRate: sunat?.tax_rate ?? 18, igvRegime: sunat?.igv_regime, taxBenefitZone: sunat?.tax_benefit_zone })
        setCustomers(Array.isArray(customerList) ? customerList : [])
        const billingOk = hasModule('billing') && (sunat?.sunat_enabled ?? true)
        setCanFactura(tenantCanEmitFactura(sunat))
        const modeCodes = codesForMode(mode, billingOk, tenantCanEmitFactura(sunat))
        const availableCodes = isQuotation
          ? ventaSeries.map((s) => (s.sunat_code ?? '').trim() || 'QT').filter(Boolean)
          : [
              ...new Set(
                ventaSeries
                  .map((s) => (s.sunat_code ?? '').trim() || docTypeToSunatCode(s.doc_type))
                  .filter((c) => c && modeCodes.includes(c)),
              ),
            ]
        let defaultCode = pickDefaultSalesCode(mode, ventaSeries, availableCodes)
        if (!availableCodes.includes(defaultCode)) defaultCode = availableCodes[0] ?? defaultCode
        const matchSeries = isQuotation
          ? ventaSeries[0]
          : ventaSeries.find(
              (s) => ((s.sunat_code ?? '').trim() || docTypeToSunatCode(s.doc_type)) === defaultCode,
            )
        setForm(f => ({
          ...f,
          branch_id: activeBranchId,
          sunat_code: defaultCode,
          series_id: matchSeries?.id ?? null,
          // El cliente por defecto solo se asigna si aún no hay uno: este efecto se vuelve a
          // ejecutar (cambia hasModule/sucursal) y antes pisaba al cliente real de la cotización
          // que se estaba editando con "Clientes Varios".
          contact_id: f.contact_id ?? defaultClient?.id ?? null,
        }))
        if (Array.isArray(methods) && methods.length > 0) {
          const cashCode = resolveCashMethodCode(methods as PaymentMethodRecord[])
          setPaymentMethods(methods as PaymentMethodRecord[])
          setPayments((prev) =>
            prev.length === 1
              ? [{ method: cashCode, amount: prev[0].amount || '0.00', reference: prev[0].reference ?? '' }]
              : prev,
          )
        }
      })
      .catch(() => toast.error('Error cargando datos'))
      .finally(() => setLoading(false))
  }, [hasModule, mode, activeBranchId])

  useOnBranchChange(() => {
    setLoading(true)
    setItems([])
    setDiscountValue(0)
    setDiscountMode('percent')
    // Este callback corre también al MONTAR. El reinicio al cliente por defecto se hace aquí, al
    // inicio (antes de que la precarga de una cotización fije su cliente), y la respuesta tardía
    // de abajo solo lo completa si sigue vacío: antes pisaba al cliente real de la cotización en
    // edición con "Clientes Varios" cuando su respuesta llegaba después de la precarga.
    setForm((f) => ({ ...f, branch_id: activeBranchId, contact_id: null }))
    const seriesCategory = seriesCategoryForMode(mode)
    Promise.all([
      companyService.listSeries({ branch_id: activeBranchId, category: seriesCategory }),
      companyService.getSunat(),
      contactsService.list('', 'customer'),
      contactsService.getDefault(),
      cashbankService.listPaymentMethods(),
      cashbankService.getOpenSession(activeBranchId || undefined),
    ])
      .then(([seriesList, sunat, customerList, defaultClient, methods, session]) => {
        setCashSession(session)
        setSunatEnabled(sunat?.sunat_enabled ?? true)
        const ventaSeries = (seriesList ?? []) as SeriesRow[]
        setSeries(ventaSeries)
        setTaxRate(sunat?.tax_rate ?? 18)
        setCustomers(Array.isArray(customerList) ? customerList : [])
        if (Array.isArray(methods) && methods.length > 0) {
          const cashCode = resolveCashMethodCode(methods as PaymentMethodRecord[])
          setPaymentMethods(methods as PaymentMethodRecord[])
          setPayments((prev) =>
            prev.length === 1
              ? [{ method: cashCode, amount: prev[0].amount || '0.00', reference: prev[0].reference ?? '' }]
              : prev,
          )
        }
        const billingOk = hasModule('billing') && (sunat?.sunat_enabled ?? true)
        setCanFactura(tenantCanEmitFactura(sunat))
        const modeCodes = codesForMode(mode, billingOk, tenantCanEmitFactura(sunat))
        const availableCodes = isQuotation
          ? ventaSeries.map((s) => (s.sunat_code ?? '').trim() || 'QT').filter(Boolean)
          : [
              ...new Set(
                ventaSeries
                  .map((s) => (s.sunat_code ?? '').trim() || docTypeToSunatCode(s.doc_type))
                  .filter((c) => c && modeCodes.includes(c)),
              ),
            ]
        let defaultCode = pickDefaultSalesCode(mode, ventaSeries, availableCodes)
        if (!availableCodes.includes(defaultCode)) defaultCode = availableCodes[0] ?? defaultCode
        const matchSeries = isQuotation
          ? ventaSeries[0]
          : ventaSeries.find(
              (s) => ((s.sunat_code ?? '').trim() || docTypeToSunatCode(s.doc_type)) === defaultCode,
            )
        setForm((f) => ({
          ...f,
          contact_id: f.contact_id ?? defaultClient?.id ?? null,
          branch_id: activeBranchId,
          sunat_code: defaultCode,
          series_id: matchSeries?.id ?? null,
        }))
      })
      .finally(() => setLoading(false))
  })

  /** Avisa y marca los faltantes de los ítems dados (no quita ni cambia líneas). */
  const reportShortages = (list: SaleFormItem[], shortages: StockShortage[]) => {
    setServerStockMarks({
      signature: stockSignature(list.map(documentCheckItem)),
      byIndex: shortageMarks(shortages, canViewStock),
    })
    const notify = blockStock ? toast.error : toast.warning
    notify(blockStock ? 'Stock insuficiente' : 'Aviso: hay ítems sin stock suficiente', {
      description: shortages.map((s) => shortageText(s, canViewStock)).join('\n'),
      style: { whiteSpace: 'pre-line' },
      duration: 8000,
    })
    void stock.refresh()
  }

  /** Borrador de copia con la forma del detalle de una cotización, para cargarlo con la misma precarga. */
  const loadCopyAsDetail = async (id: number) => {
    const draft = await (isQuotation ? documentCopyService.quotation(id) : documentCopyService.notaVenta(id))
    const h = draft.header
    const today = getTodayPeru()
    const validUntil = new Date(`${today}T12:00:00Z`)
    validUntil.setUTCDate(validUntil.getUTCDate() + h.validity_days)
    const skipped = (draft.skipped ?? []).map((s) => ({ description: s.description, reason: s.reason }))
    let repriced = 0
    const rows = (draft.items ?? []).filter((it) => {
      // Sin permiso de cambiar precios el servidor solo acepta el precio vigente: sin él, la línea no se puede guardar.
      if (!canEditPrice && it.price_unresolved) {
        skipped.push({ description: it.description, reason: 'no se pudo obtener su precio vigente: agréguelo de nuevo' })
        return false
      }
      if (!canEditPrice && h.currency !== 'USD' && it.catalog_price_pen != null && Math.abs(it.catalog_price_pen - it.unit_price) > 0.000001) {
        repriced++
      }
      return true
    })
    setCopyInfo({ number: draft.source.number, skipped, contactMissing: h.contact_missing, repriced })
    if (isNotaVenta) setApplyServiceCharge(h.had_service_charge)
    return {
      quotation: {
        number: draft.source.number,
        status: 'draft',
        contact_id: h.contact_id,
        issue_date: today,
        valid_until: h.validity_days > 0 ? validUntil.toISOString().slice(0, 10) : null,
        currency: h.currency,
        exchange_rate: null,
        notes: h.notes,
        series_id: null,
        show_terms_conditions: h.show_terms_conditions,
        payment_methods_json: h.payment_methods_json,
        global_discount_mode: h.global_discount_mode,
        global_discount_value: h.global_discount_value,
      },
      items: rows,
    }
  }

  const applyQuotationPrefill = (qId: number) => {
    const request: Promise<{
      quotation: Pick<
        Quotation,
        | 'number'
        | 'status'
        | 'contact_id'
        | 'issue_date'
        | 'valid_until'
        | 'currency'
        | 'exchange_rate'
        | 'notes'
        | 'show_terms_conditions'
        | 'payment_methods_json'
        | 'global_discount_mode'
        | 'global_discount_value'
      > & { series_id: number | null }
      items: CopyDraftItem[]
    }> = copyId ? loadCopyAsDetail(copyId) : quotationsService.get(qId)
    request
      .then(async (detail) => {
        const q = detail.quotation
        if (q.status === 'converted') {
          toast.error('Esta cotización ya fue convertida')
          return
        }
        // Una cotización conserva su fecha de emisión tal cual: el rango "hoy − 3 días" es de las
        // ventas (SUNAT), y aplicarlo aquí movía en silencio la fecha de cotizaciones antiguas.
        const rawIssueYmd = (q.issue_date ?? '').slice(0, 10) || getTodayPeru()
        const issueYmd = isQuotation ? rawIssueYmd : clampIssueDatePeru(rawIssueYmd)
        const validYmd = q.valid_until ? String(q.valid_until).slice(0, 10) : issueYmd
        setForm((f) => ({
          ...f,
          contact_id: q.contact_id ?? f.contact_id,
          // Al editar la cotización sí se respeta su fecha de emisión; al generar la venta desde
          // ella, la venta debe llevar la fecha actual (f.issue_date, ya inicializada con hoy),
          // no la fecha en que se cotizó.
          issue_date: isQuotation ? issueYmd || f.issue_date : f.issue_date,
          due_date: isQuotation ? validYmd : f.due_date,
          currency: q.currency || f.currency,
          exchange_rate: q.exchange_rate != null ? String(q.exchange_rate) : f.exchange_rate,
          notes: q.notes || '',
          series_id: isQuotation ? (q.series_id ?? f.series_id) : f.series_id,
        }))
        if (isQuotation) {
          setFiscalForm((prev) => ({
            ...prev,
            show_terms_conditions: Boolean(q.show_terms_conditions),
          }))
          try {
            const refs = q.payment_methods_json ? JSON.parse(q.payment_methods_json) : []
            setRefPayments(
              Array.isArray(refs)
                ? refs.map((r: { method?: string; amount?: number; reference?: string }) => ({
                    method: String(r.method ?? ''),
                    amount: Number(r.amount) > 0 ? String(r.amount) : '',
                    reference: String(r.reference ?? ''),
                  }))
                : [],
            )
          } catch {
            setRefPayments([])
          }
        }
        // Descuento global: se rehidrata tal como se tecleó. Sin esto, abrir la cotización para
        // editarla o convertirla mostraba el descuento en 0 y el total subía en silencio.
        // El servidor guarda los montos sobre la BASE imponible; el formulario los muestra en los
        // términos del precio (con IGV si el precio lo incluye), así que se convierten al abrir.
        const gMode = q.global_discount_mode === 'percent' || q.global_discount_mode === 'amount' ? q.global_discount_mode : null
        // Con descuentos estructurados (global o por línea, modo + valor), `discount` es solo informativo e INCLUYE la parte
        // repartida del global: cargarlo como descuento propio de la línea aplicaba el global dos veces (218.50 → 216.13).
        const structuredDiscounts =
          gMode != null || (detail.items ?? []).some((it) => Boolean(it.line_discount_mode) || (it.line_discount_value ?? 0) > 0)
        const qItems = (detail.items ?? []).map((it) => {
          const aff = it.igv_affectation_type || '10'
          const includes = it.price_includes_igv ?? true
          const gravado = /^1[0-7]$/.test(aff)
          const rate = gravado ? taxConfig.taxRate : 0
          const factor = rate > 0 ? 1 + rate / 100 : 1
          let lineMode: 'percent' | 'amount' | undefined
          let lineValue: number | undefined
          if ((it.line_discount_mode === 'percent' || it.line_discount_mode === 'amount') && (it.line_discount_value ?? 0) > 0) {
            lineMode = it.line_discount_mode
            lineValue = lineMode === 'amount' ? baseDiscountToDisplayAmount(it.line_discount_value ?? 0, factor) : it.line_discount_value
          } else if (!structuredDiscounts && (it.discount ?? 0) > 0) {
            // Cotización anterior a v151: solo existe el monto bruto (formato CalcItem). Con IGV
            // incluido ya es el importe con IGV tecleado; con precio sin IGV es base y se lleva al total.
            lineMode = 'amount'
            lineValue = includes ? roundSunat(it.discount) : baseDiscountToDisplayAmount(it.discount, factor)
          }
          return { it, aff, includes, lineMode, lineValue }
        })
        let globalShown = q.global_discount_value ?? 0
        if (gMode === 'amount' && globalShown > 0) {
          const factorCalc = calcSaleCheckout({
            lines: qItems.map((x) => ({
              unitPrice: x.it.unit_price,
              quantity: x.it.quantity,
              igvAffectationType: x.aff,
              priceIncludesIgv: x.includes,
              lineDiscountMode: x.lineMode,
              lineDiscountValue: x.lineValue,
            })),
            taxRate: taxConfig.taxRate,
            taxConfig,
          })
          globalShown = baseDiscountToDisplayAmount(globalShown, factorCalc.globalFactor)
        }
        if (gMode && (q.global_discount_value ?? 0) > 0) {
          setDiscountMode(gMode)
          setDiscountValue(globalShown)
        } else {
          setDiscountMode('percent')
          setDiscountValue(0)
        }
        // allow_fraction de cada unidad de venta: el detalle de la cotización solo trae sale_unit_id. Sin
        // esto la línea reabierta cae a la regla por código SUNAT (GRM admite decimales aunque la
        // unidad de venta no; BX no los admite aunque la unidad sí) y se comporta distinto que al agregarla.
        const fractionBySaleUnit = new Map<number, boolean>()
        const factorBySaleUnit = new Map<number, number>()
        const saleUnitProductIds = [
          ...new Set(qItems.filter((x) => x.it.sale_unit_id && x.it.product_id).map((x) => Number(x.it.product_id))),
        ]
        await Promise.all(
          saleUnitProductIds.map((pid) =>
            productsService
              .listSaleUnits(pid)
              .then((units) =>
                units.forEach((u) => {
                  if (u.id == null) return
                  fractionBySaleUnit.set(u.id, u.allow_fraction)
                  factorBySaleUnit.set(u.id, u.conversion_factor)
                }),
              )
              .catch(() => undefined),
          ),
        )
        const loaded: SaleFormItem[] = qItems.map(({ it, aff, includes, lineMode, lineValue }) => {
            const catalog = copyId && it.catalog_price_pen != null ? it.catalog_price_pen : undefined
            const useCatalog = catalog != null && !canEditPrice
            return {
              product_id: it.product_id ?? null,
              presentation_id: it.presentation_id ?? undefined,
              code: it.code || '',
              description: it.description,
              unit: it.unit || 'NIU',
              quantity: it.quantity,
              // En dólares el precio vigente se convierte al llegar el TC (efecto de pen_unit_price).
              unit_price: useCatalog && q.currency !== 'USD' ? catalog : it.unit_price,
              pen_unit_price: useCatalog ? catalog : undefined,
              copy_pen_price: catalog,
              copy_includes_igv: it.catalog_price_includes_igv ?? false,
              line_discount_mode: lineMode,
              line_discount_value: lineValue,
              sale_unit_id: it.sale_unit_id ?? undefined,
              sale_unit_allow_fraction: it.sale_unit_id ? fractionBySaleUnit.get(it.sale_unit_id) : undefined,
              sale_unit_factor: it.sale_unit_id ? factorBySaleUnit.get(it.sale_unit_id) : undefined,
              combo_json: it.combo_json || undefined,
              serials: parseSerialsJson(it.serials_json),
              igv_affectation_type: aff,
              price_includes_igv: useCatalog ? (it.catalog_price_includes_igv ?? false) : includes,
              modifiers_json: it.modifiers_json || undefined,
              item_note: it.item_note || undefined,
            }
          })
        setItems(loaded)
        if (linkQuotationId) {
          toast.success(`Cotización ${q.number} cargada — puede modificar ítems antes de registrar la venta`)
        }
        void stockAvailabilityService.check(activeBranchId, loaded.map(documentCheckItem)).then((shortages) => {
          if (shortages.length > 0) reportShortages(loaded, shortages)
        })
      })
      .catch((e: unknown) => {
        const msg = (e as { response?: { data?: { error?: string } } })?.response?.data?.error
        toast.error(msg ?? (copyId ? 'No se pudo cargar el documento a duplicar' : 'No se pudo cargar la cotización'))
      })
  }

  useEffect(() => {
    const qId = editingQuotationId ?? linkQuotationId ?? copyId
    if (!qId || loading) return
    applyQuotationPrefill(qId)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- prefill once after initial load
  }, [editingQuotationId, linkQuotationId, copyId, loading])

  const billingOk = hasModule('billing') && sunatEnabled
  // Una serie desactivada no puede emitirse: el backend ya no la envía, y aquí se vuelve
  // a descartar para que ni el selector ni los tipos de documento la ofrezcan si quedara
  // en una respuesta cacheada. Mismo criterio que el POS y las guías.
  const activeSeries = series.filter((s) => s.active !== false)
  const seriesFiltered = isQuotation
    ? activeSeries
    : activeSeries.filter(
        (s) => ((s.sunat_code ?? '').trim() || docTypeToSunatCode(s.doc_type)) === form.sunat_code,
      )
  const tipoOptions = codesForMode(mode, billingOk, canFactura).filter((code) =>
    activeSeries.some((s) => ((s.sunat_code ?? '').trim() || docTypeToSunatCode(s.doc_type)) === code),
  )

  useEffect(() => {
    const first = seriesFiltered[0]
    setForm(f => ({
      ...f,
      series_id: first?.id ?? null,
    }))
  }, [form.sunat_code])

  // Lo cargado (cotización) o ya agregado también necesita su disponibilidad para marcar y topar.
  const stockIdsKey = stockProductIds(items.map(formStockLine)).join(',')
  useEffect(() => {
    if (stockIdsKey) void stock.ensure(stockIdsKey.split(',').map(Number))
  }, [stockIdsKey, stock.ensure])

  // Al abrir el selector se actualiza también lo ya consultado, para topar con el mismo dato que muestra.
  useEffect(() => {
    if (showProductPicker) void stock.refresh()
  }, [showProductPicker, stock.refresh])

  /** Aplica el tope de stock (en cotización solo avisa) y agrega la línea. */
  const appendSaleItem = (item: SaleFormItem, options: SaleAddOptions = {}) =>
    stock.whenKnown(stockProductIds([formStockLine(item)]), () => {
      const plan = planAdd(stock.map, itemsRef.current.map(formStockLine), formStockLine(item), saleItemAllowsDecimals(item))
      const short = plan.quantity < item.quantity
      const message = stockLimitMessage(item.description, plan.max, canViewStock)
      if (!blockStock) {
        if (short) toast.warning(message)
        insertSaleItem(item, options)
        return true
      }
      if (plan.quantity <= 0) {
        toast.error(message)
        return false
      }
      if (short) toast.warning(message)
      insertSaleItem(short ? { ...item, quantity: plan.quantity } : item, options)
      return true
    })

  const insertSaleItem = (rawItem: SaleFormItem, { docPrice = false, exact = false }: SaleAddOptions = {}) => {
    // El catálogo está en soles: se guarda como origen de la línea y, si el documento es en USD, se convierte con el TC.
    const item: SaleFormItem =
      rawItem.product_id != null && !docPrice
        ? { ...rawItem, pen_unit_price: rawItem.unit_price, unit_price: toDocPrice(rawItem.unit_price) }
        : rawItem
    const merge = (list: SaleFormItem[]) => {
      const at = findMergeIndex(list, item, exact)
      return at < 0 ? [...list, item] : list.map((it, i) => (i === at ? { ...it, quantity: it.quantity + item.quantity } : it))
    }
    // Al día antes del repintado: la siguiente lectura del escáner ya cuenta esta línea.
    itemsRef.current = merge(itemsRef.current)
    setItems(merge)
    if (item.product_id != null) {
      setLastAddedProductId(item.product_id)
    }
    toast.success(`"${item.description}" agregado`)
  }

  const cartProductIds = useMemo(
    () => [...new Set(items.map((it) => it.product_id).filter((id): id is number => id != null))],
    [items],
  )

  const pickerLastAddedProductId =
    lastAddedProductId != null && cartProductIds.includes(lastAddedProductId)
      ? lastAddedProductId
      : null

  const openConfigureForSale = (p: Product) => {
    setShowProductPicker(false)
    setProductToConfigure(p)
    toast.message(`Configura «${p.name}» antes de agregarlo`, { duration: 3500 })
  }

  const addProductToItems = (p: Product, target: 'form' | 'detail' = 'detail') =>
    stock.whenKnown([p.id], () => {
      if (blockStock) {
        if (isSoldOut(stock.map.get(p.id))) {
          toast.error(soldOutMessage(p.name))
          return false
        }
        // Todo lo disponible ya está en el detalle: no se abre ningún modal para no agregar nada.
        if (!p.has_combo && remainingStock(stock.map, itemsRef.current.map(formStockLine), p.id) === 0) {
          toast.error(stockLimitMessage(p.name, 0, canViewStock))
          return false
        }
      }
      addTargetRef.current = target
      routeProductToItems(p)
      return true
    })

  const routeProductToItems = (p: Product) => {
    // Un combo necesita elegir sus opciones antes de entrar al detalle.
    if (p.has_combo) {
      setShowProductPicker(false)
      setComboToConfigure(p)
      return
    }
    if (productNeedsSaleConfiguration(p)) {
      openConfigureForSale(p)
      return
    }
    // Producto "simple" para presentaciones/extras/series — puede tener SaleUnits activas
    // configuradas (Fase 7B: el catálogo no las trae, hay que preguntar). Mismo criterio que
    // addToCart en POSPage.tsx:383-420 (Fase 7E), duplicado aquí a propósito — ver comentario en
    // saleUnitsCacheRef sobre por qué no se extrae a un helper compartido.
    const hasSaleUnits = saleUnitsCacheRef.current.get(p.id)
    if (hasSaleUnits === true) {
      openConfigureForSale(p)
      return
    }
    if (hasSaleUnits === false) {
      deliverSaleItem(p, saleItemFromProduct(p))
      return
    }
    productsService
      .listSaleUnits(p.id)
      .then((units) => {
        const found = (units ?? []).length > 0
        saleUnitsCacheRef.current.set(p.id, found)
        if (found) openConfigureForSale(p)
        else deliverSaleItem(p, saleItemFromProduct(p))
      })
      .catch(() => {
        saleUnitsCacheRef.current.set(p.id, false)
        deliverSaleItem(p, saleItemFromProduct(p))
      })
  }

  /** Entrega lo elegido: al formulario (para definir cantidad y precio) o directo al detalle. */
  const deliverSaleItem = (p: Product, item: SaleFormItem) => {
    if (addTargetRef.current !== 'form') {
      void appendSaleItem(item)
      return
    }
    setShowProductPicker(false)
    setFormPick((prev) => ({ key: (prev?.key ?? 0) + 1, product: p, item }))
  }

  const handleSaleConfigureConfirm = (line: CatalogCartLine) => {
    deliverSaleItem(line.product, catalogLineToSaleItem(line))
    setProductToConfigure(null)
  }

  /** Cierra el modal de éxito y navega a la lista del documento correspondiente. */
  const goToDocumentList = () => {
    setReceiptModalOpen(false)
    setPrintData(null)
    const id = lastSale?.id
    setLastSale(null)
    if (isQuotation) {
      navigate('/quotations')
      return
    }
    navigate(isNotaVenta ? '/sales' : '/billing', { state: id ? { created: id } : undefined })
  }

  /** Cierra el modal y deja un formulario en blanco para registrar otro documento. */
  const goToNewDocument = () => {
    setReceiptModalOpen(false)
    setPrintData(null)
    setLastSale(null)
    const target = isQuotation ? '/quotations/new' : isNotaVenta ? '/sales/nota-venta' : '/sales/register'
    // Si ya estamos en la ruta "nueva" limpia, re-montamos para vaciar el formulario;
    // si hay query (p. ej. from_quotation) o es edición, navegamos a la ruta limpia.
    if (location.pathname === target && !location.search) {
      onRequestNewDocument()
    } else {
      navigate(target)
      // Misma ruta con parámetros (cotización de origen o copia): navegar no re-monta, hay que vaciar el formulario.
      if (location.pathname === target) onRequestNewDocument()
    }
  }

  const barcodeScan = useBarcodeProductScanner({
    branchId: activeBranchId,
    onProductFound: (p) => addProductToItems(p),
    showSuccessToast: false,
  })

  const openAddForm = () => {
    setFormPick(null)
    setShowAddForm(true)
    void stock.refresh()
  }

  const addFromForm = async (v: AddProductValues): Promise<boolean> => {
    if (!formPick) return false
    const base = formPick.item
    // Sin tocar el precio la línea sigue al catálogo (soles) y al TC; escrito a mano, queda tal cual.
    const item: SaleFormItem = {
      ...base,
      quantity: base.serials?.length ? base.quantity : v.quantity,
      unit_price: v.priceEdited ? v.unit_price : base.unit_price,
      igv_affectation_type: v.igv_affectation_type,
      price_includes_igv: v.price_includes_igv,
      line_discount_mode: v.line_discount_value > 0 ? v.line_discount_mode : undefined,
      line_discount_value: v.line_discount_value > 0 ? v.line_discount_value : undefined,
      item_note: v.item_note.trim() || undefined,
    }
    return Boolean(await appendSaleItem(item, { docPrice: v.priceEdited, exact: true }))
  }

  // F2 abre el formulario, como en el sistema anterior.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'F2') return
      if (showAddForm || showManualItemModal || editItemIdx != null || itemNoteIdx != null || receiptModalOpen || previewModalOpen) return
      e.preventDefault()
      openAddForm()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const addManualItem = (draft: ManualItemDraft) => {
    const description = draft.description.trim()
    if (!description) {
      toast.error('Ingrese la descripción del ítem')
      return
    }
    if (draft.quantity <= 0) {
      toast.error('La cantidad debe ser mayor a 0')
      return
    }
    if (!(Number(draft.unit_price) > 0)) {
      toast.error('El precio unitario debe ser mayor a S/ 0')
      return
    }
    // Sin catálogo no hay tipo de producto: la unidad elegida manda (ZZ = servicio). Pasar siempre
    // 'product' degradaba ZZ→NIU y el comprobante salía como unidades.
    const unit = normalizeSunatUnit(draft.unit, draft.unit.trim().toUpperCase() === 'ZZ' ? 'service' : 'product')
    setItems(prev => [
      ...prev,
      {
        product_id: null,
        code: draft.code.trim() || 'MANUAL',
        description,
        unit,
        // Divisibilidad según la unidad guardada: Kilos admite 0.5; Unidades redondea a entero.
        quantity: normalizeQuantityForUnit(draft.quantity, unit),
        unit_price: Math.max(0, draft.unit_price),
        igv_affectation_type: draft.igv_affectation_type,
        price_includes_igv: draft.price_includes_igv,
      },
    ])
    toast.success(`"${description}" agregado`)
    setShowManualItemModal(false)
  }

  const handleLogoFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (!file.type.startsWith('image/')) {
      toast.error('Selecciona una imagen (PNG, JPG, etc.)')
      return
    }
    setUploadingLogo(true)
    companyService
      .uploadLogo(file)
      .then(res => {
        const logo_url = res.logo_url ?? res.data?.logo_url ?? ''
        if (res.data) {
          setCompanyConfig({ ...res.data, logo_url: logo_url || res.data.logo_url })
        } else if (logo_url) {
          setCompanyConfig(prev => (prev ? { ...prev, logo_url } : prev))
        }
        toast.success('Logo actualizado')
      })
      .catch((err: { response?: { data?: { error?: string } } }) => {
        toast.error(err.response?.data?.error ?? 'Error al guardar el logo')
      })
      .finally(() => {
        setUploadingLogo(false)
        if (logoInputRef.current) logoInputRef.current.value = ''
      })
  }

  /** Máximo que admite la línea `idx`; null = sin tope (o cotización, que no topa). */
  const maxItemQuantity = (idx: number) => {
    if (!blockStock || !items[idx]) return null
    const lines = items.map(formStockLine)
    return maxQuantity(stock.map, lines, lines[idx], idx)
  }

  const updateItem = (idx: number, field: keyof SaleFormItem, rawValue: string | number | boolean) => {
    let value = rawValue
    const current = items[idx]
    if (field === 'quantity' && current) {
      const max = maxItemQuantity(idx)
      value = limitQuantityChange(current.quantity, Number(rawValue), max, saleItemAllowsDecimals(current))
      if (value < Number(rawValue)) {
        toast.warning(stockLimitMessage(current.description, shownMax(max, saleItemAllowsDecimals(current)), canViewStock), { id: `stock-line-${idx}` })
      }
    }
    // Teclear el precio rompe el vínculo con el precio de catálogo (precio pactado): ya no se re-deriva del TC.
    setItems(prev => prev.map((it, i) => (i !== idx ? it : { ...it, [field]: value, ...(field === 'unit_price' ? { pen_unit_price: undefined } : {}) })))
  }

  const removeItem = (idx: number) => setItems(prev => prev.filter((_, i) => i !== idx))

  /** Aplica los cambios del modal de edición a la línea correspondiente. */
  const applyItemEdit = (patch: Partial<SaleFormItem>) => {
    setItems(prev =>
      prev.map((it, i) => {
        if (i !== editItemIdx) return it
        const priceEdited = patch.unit_price !== undefined && Math.abs(patch.unit_price - it.unit_price) > 1e-9
        return { ...it, ...patch, ...(priceEdited ? { pen_unit_price: undefined } : {}) }
      }),
    )
    setEditItemIdx(null)
  }

  const openItemNoteModal = (idx: number) => {
    setItemNoteDraft(items[idx]?.item_note ?? '')
    setItemNoteIdx(idx)
  }

  const closeItemNoteModal = () => {
    setItemNoteIdx(null)
    setItemNoteDraft('')
  }

  /** La nota viaja en el snapshot del documento; nunca toca el producto del catálogo. */
  const saveItemNote = () => {
    if (itemNoteIdx == null) return
    const note = itemNoteDraft.trim().slice(0, ITEM_NOTE_MAX_LENGTH)
    setItems(prev =>
      prev.map((it, i) => (i !== itemNoteIdx ? it : { ...it, item_note: note || undefined })),
    )
    closeItemNoteModal()
  }

  const saleCalc = useMemo(
    () =>
      calcSaleCheckout({
        lines: items.map((it) => ({
          unitPrice: it.unit_price,
          quantity: it.quantity,
          igvAffectationType: it.igv_affectation_type,
          priceIncludesIgv: it.price_includes_igv,
          lineDiscountMode: it.line_discount_mode,
          lineDiscountValue: it.line_discount_value,
        })),
        globalDiscountMode: discountMode,
        globalDiscountValue: discountValue,
        taxRate,
        taxConfig,
      }),
    [items, discountMode, discountValue, taxRate, taxConfig],
  )

  const lineDiscountTotal = useMemo(
    () => roundSunat(saleCalc.lines.reduce((s, l) => s + l.lineDiscountSubtotal, 0)),
    [saleCalc],
  )
  // Lo que ve el cliente en el resumen (con IGV si el precio lo incluye); la vista previa de
  // impresión y el XML siguen usando los montos sobre la base de arriba.
  const lineDiscountShown = useMemo(
    () => roundSunat(saleCalc.lines.reduce((s, l) => s + l.lineDiscountDisplay, 0)),
    [saleCalc],
  )
  const checkoutDiscountShown = saleCalc.globalDiscountDisplay
  const checkoutDiscountAmount = saleCalc.globalDiscountAmount
  const subtotalGlobal = saleCalc.subtotal
  const taxGlobal = saleCalc.taxAmount
  const totalGlobal = saleCalc.total

  // Factura/boleta: una línea cuya base sin IGV queda en 0.00 hace que SUNAT rechace todo el comprobante (3105), aunque
  // el total con IGV muestre 0.01. El servidor aplica la misma regla (sale_line_base_validation.go).
  const lineBaseIsZero = (idx: number) => {
    const l = saleCalc.lines[idx]
    if (isQuotation || !l || !['01', '03'].includes(form.sunat_code)) return false
    return Math.round((l.subtotal + l.globalDiscountSubtotal) * 100) <= 0
  }

  const getItemTotals = (_it: SaleFormItem, idx: number) => {
    const l = saleCalc.lines[idx]
    return { subtotal: l?.subtotal ?? 0, taxAmount: l?.taxAmount ?? 0, total: l?.total ?? 0 }
  }

  /** Totales por tipo de afectación SUNAT (gravado, exonerado, inafecto, exportación). */
  const totalsByAfectacion = items.reduce(
    (acc, it, idx) => {
      const { subtotal, taxAmount, total } = getItemTotals(it, idx)
      const group = getAfectacionGroup(it.igv_affectation_type)
      acc[group].subtotal += subtotal
      acc[group].taxAmount += taxAmount
      acc[group].total += total
      return acc
    },
    { gravado: { subtotal: 0, taxAmount: 0, total: 0 }, exonerado: { subtotal: 0, taxAmount: 0, total: 0 }, inafecto: { subtotal: 0, taxAmount: 0, total: 0 }, exportacion: { subtotal: 0, taxAmount: 0, total: 0 } } as Record<SunatAfectacionGroup, { subtotal: number; taxAmount: number; total: number }>
  )

  const prepaymentAdjustedTotals = useMemo(() => {
    if (!isPrepaymentDeduct || prepaymentDeductionBase <= 0) return null
    return applyPrepaymentDeductionToTotals({
      group: prepaymentAffectationGroup,
      gravadoSubtotal: totalsByAfectacion.gravado.subtotal,
      gravadoTax: totalsByAfectacion.gravado.taxAmount,
      exoneradoSubtotal: totalsByAfectacion.exonerado.subtotal,
      inafectoSubtotal: totalsByAfectacion.inafecto.subtotal,
      subtotal: subtotalGlobal,
      taxAmount: taxGlobal,
      total: totalGlobal,
      deductionBase: prepaymentDeductionBase,
      deductionTotal: prepaymentDeductionRowsTotal,
      taxRate,
    })
  }, [
    isPrepaymentDeduct,
    prepaymentDeductionBase,
    prepaymentDeductionRowsTotal,
    prepaymentAffectationGroup,
    totalsByAfectacion,
    subtotalGlobal,
    taxGlobal,
    totalGlobal,
    taxRate,
  ])

  const checkoutSubtotal = prepaymentAdjustedTotals?.subtotal ?? subtotalGlobal
  const checkoutTax = prepaymentAdjustedTotals?.taxAmount ?? taxGlobal
  const checkoutTotal = prepaymentAdjustedTotals?.total ?? totalGlobal
  const prepaymentDeductionTotal = prepaymentAdjustedTotals?.deductionTotal ?? 0
  const prepaymentPayableTotal = Math.max(0, checkoutTotal)
  const prepaymentCoversAll = isPrepaymentDeduct && prepaymentPayableTotal <= 0.009
  // Recargo al consumo: % sobre el subtotal SIN IGV tras descuentos (saleCalc.subtotal excluye bonificaciones).
  // No se combina con anticipos, detracción ni exportación de servicios; el servidor toma el % de la configuración.
  const serviceChargeRate = Number(companyConfig?.service_charge_rate) || 0
  const serviceChargeAvailable =
    companyConfig?.service_charge_enabled === true &&
    !isQuotation &&
    !isPrepaymentEmit &&
    !isPrepaymentDeduct &&
    !isDetraccion &&
    !isExportOperation(form.operation_type_code)
  const serviceChargeApplied = serviceChargeAvailable && applyServiceCharge
  const serviceChargeValue = serviceChargeApplied ? serviceChargeAmount(saleCalc.subtotal, serviceChargeRate) : 0
  const payableWithCharge = roundSunat(checkoutTotal + serviceChargeValue)
  const saleDeductibleBase = saleDeductibleBaseForGroup(prepaymentAffectationGroup, totalsByAfectacion)

  const selectedContact = form.contact_id ? customers.find(c => c.id === form.contact_id!) : null

  /**
   * El documento va dentro del label a propósito: SearchableSelect filtra por label,
   * así que esto es lo que habilita buscar al cliente tecleando su RUC o DNI.
   */
  const customerOptions = useMemo(
    () =>
      customers.map(c => {
        const doc = formatTipoDocIdentidadDisplay(c.doc_type, c.doc_number)
        const isDefault = c.doc_type === '0' && c.doc_number === '99999999'
        return {
          value: c.id,
          label: `${c.business_name}${isDefault ? ' (por defecto)' : ''}${doc ? ` — ${doc}` : ''}`,
        }
      }),
    [customers],
  )

  /**
   * Campo de cliente. Se monta en dos sitios distintos según el ancho (en móvil justo debajo
   * de Serie, en escritorio junto a Moneda), por eso está extraído: solo uno queda visible.
   * Debe declararse después de `customerOptions`, que consume al construirse.
   */
  const clientField = (
    <>
      <label className="block text-xs font-medium text-gray-600 mb-1">Cliente *</label>
      <div className="flex gap-2 items-stretch">
        <div className="flex-1 min-w-0">
          <SearchableSelect
            className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm bg-white text-left flex items-center justify-between gap-2 min-h-[42px]"
            value={form.contact_id ?? ''}
            onChange={v =>
              setForm(f => ({ ...f, contact_id: v == null || String(v) === '' ? null : Number(v) }))
            }
            options={customerOptions}
            placeholder="Seleccionar cliente..."
            searchable
            searchPlaceholder="Buscar por nombre o RUC/DNI..."
            allowClear
            onCreateNew={q => {
              setNewClientQuery(q)
              setAddClientOpen(true)
            }}
            createNewLabel={q => `Agregar cliente "${q}"`}
          />
        </div>
        <button
          type="button"
          onClick={() => {
            setNewClientQuery('')
            setAddClientOpen(true)
          }}
          className="shrink-0 inline-flex items-center justify-center rounded-xl border border-gray-200 px-3 py-2 text-[rgb(var(--p600))] hover:bg-[rgb(var(--p50))] min-h-[42px]"
          title="Nuevo cliente"
          aria-label="Nuevo cliente"
        >
          <UserPlus size={18} />
        </button>
      </div>
      {!isQuotation && (
        <ContactAddressPicker contactId={form.contact_id} value={contactAddressId} onChange={setContactAddressId} className="mt-2" />
      )}
    </>
  )

  const retentionPreview = previewIgvRetention(
    fiscalForm.has_igv_retention && !isDetraccion,
    form.sunat_code,
    selectedContact ?? null,
    checkoutTotal,
    fiscalForm.igv_retention_manual_override,
    form.currency,
    parsedExchangeRate,
  )

  // 1004 usa el catálogo de transporte (solo 027); 1001 usa el resto — nunca mezclados.
  const selectedGood = (isDetraccionTransporte ? detraccionTransportGoods : detraccionGoods).find(
    (g) => g.code === detraccionGoodCode,
  )
  const detractionBnAccount = companyConfig?.detraction_bn_account?.trim() ?? ''
  const transporteValorReferencial = parseFloat(transporteForm.valor_referencial_pen.replace(',', '.')) || 0
  const detractionPreview = previewDetraccion({
    sunatCode: form.sunat_code,
    operationTypeCode: form.operation_type_code,
    currency: form.currency,
    gravadoTotal: totalsByAfectacion.gravado.total,
    saleTotal: totalGlobal,
    goodCode: detraccionGoodCode,
    goodRatePercent: selectedGood?.rate_percent ?? 0,
    minAmountPen: selectedGood?.min_amount_pen ?? 700,
    bankAccount: detractionBnAccount,
    contactEsPercepcion: selectedContact?.es_agente_de_percepcion,
    valorReferencialPen: isDetraccionTransporte ? transporteValorReferencial : undefined,
  })

  const issueDateMin = getMinIssueDatePeru()
  const issueDateMax = getMaxIssueDatePeru()

  const handleIssueDateChange = (raw: string) => {
    const newIssue = clampIssueDatePeru(raw)
    setForm((f) => ({
      ...f,
      issue_date: newIssue,
      due_date: f.due_date === f.issue_date ? newIssue : f.due_date,
    }))
  }

  const directPaymentMethods = useMemo(() => filterOperationalPaymentMethods(paymentMethods, 'income'), [paymentMethods])

  // Autodetracción: se cobra el TOTAL (neto + detracción); sin ella, solo el neto (la detracción la deposita el cliente en el BN).
  const detractionCollectible =
    selfDetraction && detractionPreview.applicable ? totalGlobal : detractionPreview.netPayable

  const directPayableTarget =
    isDetraccion && detractionPreview.applicable
      ? detractionCollectible
      : !isNotaVenta && fiscalForm.has_igv_retention && retentionPreview.applicable
        ? roundSunat(retentionPreview.netCollectible + serviceChargeValue)
        : isPrepaymentDeduct
          ? prepaymentPayableTotal
          : payableWithCharge

  const paymentsTotalPaid = useMemo(
    () => sumMoney(...payments.map(p => Number(p.amount) || 0)),
    [payments],
  )

  const paymentChange = useMemo(
    () => calcPaymentChange(paymentsTotalPaid, directPayableTarget),
    [paymentsTotalPaid, directPayableTarget],
  )

  const blockedOverpay = useMemo(
    () => nonCashOverpay(payments, directPayableTarget),
    [payments, directPayableTarget],
  )

  const creditAmount = useMemo(
    () => roundMoney(Math.max(0, directPayableTarget - paymentsTotalPaid)),
    [directPayableTarget, paymentsTotalPaid],
  )

  // SUNAT rechaza (código 3267) si el vencimiento de una cuota es igual o anterior a la
  // fecha de emisión. `creditFirstDueDate` arrancaba en "hoy" y nunca se resincronizaba al
  // cambiar `form.issue_date` (p. ej. al emitir con fecha atrasada) — bug reportado: F001-75
  // salió con la cuota en la misma fecha que la emisión y SUNAT la rechazó. Si la fecha
  // elegida deja de ser válida (igual o anterior a la emisión), se ajusta al mínimo permitido.
  useEffect(() => {
    if (paymentConditionCode !== 'credit') return
    if (!form.issue_date) return
    if (!creditFirstDueDate || creditFirstDueDate <= form.issue_date) {
      setCreditFirstDueDate(addDaysToDateString(form.issue_date, 1))
    }
  }, [paymentConditionCode, form.issue_date])

  useEffect(() => {
    if (paymentConditionCode !== 'credit') return
    if (creditAmount <= 0) {
      setCreditInstallments([])
      return
    }
    if (!creditFirstDueDate?.trim()) return
    if (creditMode === 'monthly') {
      setCreditInstallments(splitIntoInstallments(creditAmount, installmentCount, creditFirstDueDate))
    } else {
      setCreditInstallments([{ due_date: creditFirstDueDate, amount: creditAmount.toFixed(2) }])
    }
  }, [paymentConditionCode, creditMode, installmentCount, creditAmount, creditFirstDueDate])

  // Mismas reglas que se validan recién al guardar (más abajo en handleSave) — se repiten acá
  // para bloquear "Generar" apenas hay una inconsistencia, en vez de dejar que el usuario
  // llegue al toast de error después de llenar todo el formulario.
  const creditInvalid = useMemo(() => {
    if (isQuotation || paymentConditionCode !== 'credit' || creditAmount <= 0.009) return false
    if (creditInstallments.length === 0) return true
    for (const row of creditInstallments) {
      if (!row.due_date?.trim()) return true
      if (row.due_date <= form.issue_date) return true
    }
    return Math.abs(sumInstallmentAmounts(creditInstallments) - creditAmount) > 0.02
  }, [isQuotation, paymentConditionCode, creditAmount, creditInstallments, form.issue_date])

  const handlePaymentConditionChange = (code: PaymentConditionCode) => {
    setPaymentConditionCode(code)
    if (code === 'credit' && payments.length === 1 && paymentsTotalPaid >= directPayableTarget - 0.01) {
      setPayments(prev => prev.map((p, i) => (i === 0 ? { ...p, amount: '0.00' } : p)))
    }
  }

  const documentDueDate =
    !isQuotation && paymentConditionCode === 'credit' && creditInstallments.length > 0
      ? creditInstallments[creditInstallments.length - 1].due_date
      : form.due_date

  // Un solo método de pago directo: el monto sigue al neto cobrable (1001) o al total (contado).
  useEffect(() => {
    if (paymentConditionCode !== 'cash') return
    if (payments.length !== 1) return
    const formatted = directPayableTarget.toFixed(2)
    setPayments((prev) => {
      if (prev.length !== 1 || prev[0].amount === formatted) return prev
      return [{ ...prev[0], amount: formatted }]
    })
  }, [directPayableTarget, payments.length, paymentConditionCode])

  useEffect(() => {
    if (!prepaymentCoversAll) return
    if (paymentConditionCode !== 'cash') setPaymentConditionCode('cash')
  }, [prepaymentCoversAll, paymentConditionCode])

  const operationTypeOptions = useMemo(() => {
    const base =
      form.sunat_code === '01'
        ? SALES_OPERATION_TYPE_OPTIONS
        : SALES_OPERATION_TYPE_OPTIONS.filter((o) => o.code === SUNAT_TIPO_OPERACION_VENTA_INTERNA)
    // La exportación de servicios sirve para factura y boleta, y solo se ofrece si la empresa la habilitó en Ajustes.
    // El hospedaje (0202) solo se admite en factura (SUNAT, catálogo 51: no hay 0202 para boleta).
    const exportOps =
      companyConfig?.exports_enabled === true && ['01', '03'].includes(form.sunat_code)
        ? EXPORT_OPERATION_OPTIONS.filter((o) => o.code !== SUNAT_TIPO_OPERACION_EXPORT_HOSPEDAJE || form.sunat_code === '01')
        : []
    return [...base, ...exportOps]
  }, [form.sunat_code, companyConfig?.exports_enabled])

  // Bug reportado: con detracción activa, "Observaciones" (y O/C, vendedor, guías, términos)
  // quedaba sin efecto en el PDF — el submit mandaba fiscal_context COMPLETO como undefined
  // cada vez que isDetraccion era true (ver el llamado más abajo), no solo los campos de
  // retención. Retención IGV y detracción sí son mutuamente excluyentes para SUNAT, así que
  // esos dos campos se fuerzan a false acá — pero el resto (observaciones, O/C, vendedor,
  // guías, términos) no tiene ninguna razón para depender de si la venta es con detracción.
  const buildFiscalPayload = () => ({
    has_igv_retention: isDetraccion ? false : fiscalForm.has_igv_retention,
    igv_retention_manual_override: isDetraccion ? false : fiscalForm.igv_retention_manual_override,
    show_terms_conditions: fiscalForm.show_terms_conditions,
    fiscal_observations: fiscalForm.fiscal_observations.trim() || undefined,
    purchase_order_number: fiscalForm.purchase_order_number.trim() || undefined,
    seller_user_id: fiscalForm.seller_user_id ?? undefined,
    references: buildFiscalReferences(fiscalForm),
  })

  const selectedSeries = useMemo(
    () => series.find((s) => s.id === form.series_id) ?? null,
    [series, form.series_id],
  )

  const sellerName = useMemo(() => {
    const id = fiscalForm.seller_user_id
    if (id) {
      const u = tenantUsers.find((tu) => tu.id === id)
      if (u?.name?.trim()) return u.name.trim()
    }
    return user?.name?.trim() || undefined
  }, [fiscalForm.seller_user_id, tenantUsers, user?.name])

  const buildSalePreviewInput = () => ({
    mode,
    form: {
      sunat_code: form.sunat_code,
      series_id: form.series_id,
      issue_date: form.issue_date,
      due_date: form.due_date,
      currency: form.currency,
      operation_type_code: form.operation_type_code,
      exchange_rate: parsedExchangeRate,
      notes: form.notes,
    },
    items,
    saleCalc,
    subtotalGlobal: prepaymentAdjustedTotals?.subtotal ?? subtotalGlobal,
    taxGlobal: prepaymentAdjustedTotals?.taxAmount ?? taxGlobal,
    totalGlobal: prepaymentAdjustedTotals?.total ?? roundSunat(totalGlobal + serviceChargeValue),
    serviceChargeAmount: serviceChargeValue,
    serviceChargeRate: serviceChargeValue > 0 ? serviceChargeRate : undefined,
    lineDiscountTotal,
    checkoutDiscountAmount,
    selectedSeries,
    selectedContact: selectedContact ?? null,
    companyConfig,
    branchName: activeBranch?.name ?? 'Principal',
    branchAddress: branchIdentity.hasOwnAddress ? branchIdentity.address : '',
    exportNotes: exportPrintLines(form.operation_type_code, exportForm, selectedContact),
    branchPhone: branchIdentity.hasOwnPhone ? branchIdentity.phone : '',
    branchTradeName: branchIdentity.ownTradeName,
    branchLogo: branchIdentity.logo,
    payments,
    fiscalForm,
    isNotaVenta,
    isDetraccion,
    detractionPreview,
    detraccionGoodCode,
    detraccionGoodLabel: selectedGood?.description,
    detractionBnAccount,
    detraccionPayConstancyNumber,
    isDetraccionTransporte,
    transporte: isDetraccionTransporte
      ? {
          puntoOrigen: `${transporteForm.origen_direccion.trim()} - ${transporteForm.origen_ubigeo_label}`,
          puntoDestino: `${transporteForm.destino_direccion.trim()} - ${transporteForm.destino_ubigeo_label}`,
          valorReferencialPen: transporteValorReferencial,
          cargaEfectivaTm: parseFloat(transporteForm.carga_efectiva_tm) || 0,
          cargaUtilTm: parseFloat(transporteForm.carga_util_tm) || 0,
          tripDetail: transporteForm.trip_detail.trim() || undefined,
          mtcRegistro: transporteForm.mtc_registro.trim() || undefined,
          configuracionVehicular: transporteForm.configuracion_vehicular.trim() || undefined,
        }
      : undefined,
    retentionPreview,
    sellerName,
    paymentConditionCode,
    creditInstallments:
      paymentConditionCode === 'credit'
        ? creditInstallments.map(r => ({ due_date: r.due_date, amount: r.amount }))
        : undefined,
    bankAccounts,
    isPrepaymentEmit,
    prepaymentConfig,
    prepaymentAffectationGroup,
    prepaymentDeduction:
      isPrepaymentDeduct && prepaymentDeductionTotal > 0
        ? {
            total: prepaymentDeductionTotal,
            rows: prepaymentDeductionRows
              .filter((r) => r.source_sale_id && r.document_number && r.total > 0)
              .map((r) => ({
                document_number: r.document_number,
                related_doc_type: inferPrepaymentRelatedDocType(r.document_number),
                amount: r.amount,
                total: r.total,
              })),
          }
        : undefined,
  })

  const handleSalePreview = async () => {
    let input = buildSalePreviewInput()
    // La vista previa muestra la dirección ELEGIDA para este documento, no la principal que trae el contacto en memoria.
    if (contactAddressId != null && input.selectedContact) {
      try {
        const full = await contactsService.get(input.selectedContact.id)
        const chosen = (full.addresses ?? []).find((a) => a.id === contactAddressId)
        if (chosen) input = { ...input, selectedContact: { ...input.selectedContact, address: chosen.address, ubigeo: chosen.ubigeo } }
      } catch {
        /* sin la lista se muestra la dirección del contacto */
      }
    }
    const err = validateSalePreviewInput(input)
    if (err) {
      toast.error(err)
      return
    }
    setPreviewLoading(true)
    try {
      setPreviewPrintData(buildSalePreviewPrintData(input))
      setPreviewModalOpen(true)
    } catch (e) {
      console.error(e)
      toast.error('No se pudo generar la previsualización')
    } finally {
      setPreviewLoading(false)
    }
  }

  const handleOpenCashSession = async () => {
    if (!activeBranchId) {
      toast.error('No hay sucursal activa')
      return
    }
    setOpeningCash(true)
    try {
      const sess = await cashbankService.openSession({
        branch_id: activeBranchId,
        opening_balance: cashOpeningBalance,
      })
      setCashSession(sess)
      toast.success('Caja abierta. Ya puede registrar ventas.')
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { error?: string } } })?.response?.data?.error
      toast.error(msg ?? 'No se pudo abrir la caja')
    } finally {
      setOpeningCash(false)
    }
  }

  const handleSave = async () => {
    if (!activeBranchId) {
      toast.error('No hay sucursal activa')
      return
    }
    if (!isQuotation && !cashSession?.id) {
      toast.error('Debe abrir una sesión de caja antes de registrar ventas')
      return
    }
    if (!form.contact_id) {
      toast.error(
        isQuotation
          ? 'Seleccione un cliente para la cotización'
          : 'Toda venta debe tener un cliente. Configure el cliente por defecto (doc. 0, número 99999999) en Contactos.',
      )
      return
    }
    if (items.length === 0) {
      toast.error('Agregue al menos un ítem')
      return
    }
    if (!form.series_id) {
      toast.error('Seleccione una serie')
      return
    }
    for (const [idx, it] of items.entries()) {
      if (!it.description.trim()) {
        toast.error('Todos los ítems deben tener descripción')
        return
      }
      // Ninguna línea puede tener precio 0 (ni bonificación — ahí lo que se zerea es el total
      // cobrado, no el precio de referencia).
      if (!(Number(it.unit_price) > 0)) {
        toast.error(`«${it.description.trim()}» no tiene precio de venta. Corrígelo antes de continuar.`)
        return
      }
      if (lineBaseIsZero(idx)) {
        toast.error(`«${it.description.trim()}» queda en S/ 0.00 sin IGV y SUNAT rechazaría el comprobante. Baje el descuento; si es un regalo, regístrelo como bonificación (afectación IGV 15).`)
        return
      }
    }

    // Documento en dólares: sin un tipo de cambio válido los precios del catálogo (en soles) quedarían como dólares.
    if (form.currency === 'USD' && !(parsedExchangeRate && parsedExchangeRate > 0)) {
      toast.error('Ingrese un tipo de cambio válido para registrar el documento en dólares')
      return
    }

    if (!isQuotation && !isIssueDateAllowed(form.issue_date)) {
      toast.error('La fecha de emisión debe ser hoy o hasta 3 días anteriores (hora Perú).')
      return
    }

    if (isQuotation) {
      setSaving(true)
      try {
        const payload = {
          branch_id: activeBranchId,
          contact_id: form.contact_id || null,
          series_id: form.series_id!,
          issue_date: form.issue_date,
          valid_until: form.due_date || undefined,
          currency: form.currency,
          // Referencia de cómo piensa pagar el cliente: el servidor la guarda sin crear ningún cobro.
          payment_methods: refPayments
            .filter((p) => p.method)
            .map((p) => ({
              method: p.method,
              amount: Number(p.amount) > 0 ? Number(p.amount) : 0,
              reference: p.reference.trim() || undefined,
            })),
          exchange_rate: form.currency === 'USD' ? parsedExchangeRate ?? undefined : undefined,
          notes: form.notes || undefined,
          show_terms_conditions: fiscalForm.show_terms_conditions,
          // El descuento viaja como se tecleó (modo + valor), línea y global: así el servidor
          // calcula con el mismo motor que la venta y puede devolverlo al editar o convertir.
          global_discount_mode: discountValue > 0 ? discountMode : undefined,
          global_discount_value: discountValue > 0 ? saleCalc.globalPayloadValue : undefined,
          items: items.map((it, idx) => ({
            product_id: it.product_id ?? null,
            presentation_id: it.presentation_id ?? undefined,
            code: it.code,
            description: it.description.trim(),
            unit: it.unit,
            quantity: it.quantity,
            unit_price: it.unit_price,
            discount: saleCalc.lines[idx]?.storedDiscount ?? 0,
            line_discount_mode: (it.line_discount_value ?? 0) > 0 ? (it.line_discount_mode ?? 'amount') : undefined,
            line_discount_value: (it.line_discount_value ?? 0) > 0 ? saleCalc.lines[idx]?.payloadDiscountValue : undefined,
            // La unidad de venta viaja con la línea: sin ella la venta convertida descontaba el
            // inventario como si se hubieran vendido unidades sueltas.
            sale_unit_id: it.sale_unit_id,
            igv_affectation_type: it.igv_affectation_type,
            price_includes_igv: it.price_includes_igv,
            modifiers_json: it.modifiers_json ?? '',
            combo_json: it.combo_json ?? '',
            item_note: it.item_note?.trim() || undefined,
            serials: it.serials ?? [],
          })),
        }
        let result
        if (editingQuotationId) {
          result = await quotationsService.update(editingQuotationId, payload)
          toast.success('Cotización actualizada')
        } else {
          result = await quotationsService.create(payload)
          toast.success('Cotización registrada')
        }
        setPrintData(result.print_data ?? null)
        setLastSale({
          id: result.quotation.id,
          number: result.quotation.number,
          total: result.quotation.total,
        })
        setReceiptModalOpen(true)
      } catch (e: unknown) {
        const msg = (e as { response?: { data?: { error?: string } } })?.response?.data?.error
        toast.error(msg ?? 'Error al guardar cotización')
      } finally {
        setSaving(false)
      }
      return
    }

    const sunatCode = form.sunat_code
    const isVentasNoDomiciliados = form.operation_type_code === SUNAT_TIPO_OPERACION_NO_DOMICILIADOS
    const isExport = isExportOperation(form.operation_type_code)
    if (isExport) {
      const exportError = exportFormError(form.operation_type_code, exportForm, selectedContact)
      if (exportError) {
        toast.error(exportError)
        return
      }
    }
    if (sunatCode === '01') {
      if (!selectedContact) {
        toast.error('Factura (01) requiere un cliente seleccionado')
        return
      }
      if (selectedContact.es_agente_de_percepcion && form.operation_type_code === SUNAT_TIPO_OPERACION_DETRACCION) {
        toast.error('No se permite detracción con cliente agente de percepción')
        return
      }
      // 0401 (ventas no domiciliados): el cliente es extranjero/no domiciliado sin RUC peruano
      // —pasaporte, carné de extranjería, doc. trib. no dom. sin RUC—, así que no se exige RUC.
      // Exportación: el adquirente está en el exterior; la factura lo identifica con «-» y no se exige RUC.
      if (!isVentasNoDomiciliados && !isExport && selectedContact.doc_type !== '6') {
        toast.error('La factura solo puede emitirse a clientes con RUC')
        return
      }
      if (!isVentasNoDomiciliados && !isExport) {
        const docNum = (selectedContact.doc_number ?? '').trim()
        if (docNum.length !== SUNAT_RUC_LENGTH || !/^\d+$/.test(docNum)) {
          toast.error(`El RUC del cliente debe tener ${SUNAT_RUC_LENGTH} dígitos numéricos`)
          return
        }
      }
    }
    // Solo la boleta (03): es la que se declara. La nota de venta (00) es interna y no
    // hereda el tope de SUNAT.
    if (selectedContact?.doc_type === '0' && sunatCode === '03') {
      // El tope es en soles: un documento en USD se compara con su equivalente (total × TC), igual que el servidor.
      const totalPenForCap = form.currency === 'USD' && parsedExchangeRate ? totalGlobal * parsedExchangeRate : totalGlobal
      if (totalPenForCap > SUNAT_MAX_MONTO_CLIENTE_SIN_RUC) {
        toast.error(`Con cliente sin RUC el monto máximo en boleta es S/ ${SUNAT_MAX_MONTO_CLIENTE_SIN_RUC}. Total: S/ ${formatNumber(totalPenForCap)}`)
        return
      }
    }

    const validPayments = payments.filter(p => Number(p.amount) > 0)
    const noRef = missingRequiredReference(paymentMethods, validPayments)
    if (noRef) {
      toast.error(`El método «${noRef.name}» exige el N° de operación o referencia`)
      return
    }
    const totalPaid = validPayments.reduce((s, p) => s + Number(p.amount), 0)
    const requiredDirect =
      isDetraccion && detractionPreview.applicable
        ? detractionCollectible
        : !isNotaVenta && fiscalForm.has_igv_retention && retentionPreview.applicable
          ? roundSunat(retentionPreview.netCollectible + serviceChargeValue)
          : isPrepaymentDeduct
            ? prepaymentPayableTotal
            : payableWithCharge
    const noPaymentRequired = requiredDirect <= 0.009

    if (paymentConditionCode === 'cash') {
      if (!noPaymentRequired) {
        if (validPayments.length === 0) {
          toast.error('Ingrese al menos un método de pago')
          return
        }
        if (totalPaid < requiredDirect - 0.01) {
          toast.error(
            isDetraccion && detractionPreview.applicable
              ? 'Los pagos directos no cubren el neto cobrable'
              : 'El total de pagos no cubre el monto de la venta',
          )
          return
        }
        if (nonCashOverpay(validPayments, requiredDirect) > 0) {
          toast.error('Los métodos electrónicos no admiten vuelto — ajusta el monto o agrega efectivo por el excedente')
          return
        }
      }
    } else {
      if (noPaymentRequired) {
        toast.error('El total está cubierto por anticipos. Use condición de pago al contado.')
        return
      }
      const creditBalance = roundMoney(Math.max(0, requiredDirect - totalPaid))
      if (creditBalance <= 0.009) {
        toast.error('El saldo a crédito debe ser mayor a cero. Reduzca el anticipo o elija contado.')
        return
      }
      if (creditInstallments.length === 0) {
        toast.error('Indique la fecha de vencimiento de la(s) cuota(s)')
        return
      }
      for (const row of creditInstallments) {
        if (!row.due_date?.trim()) {
          toast.error('Todas las cuotas deben tener fecha de vencimiento')
          return
        }
        // SUNAT rechaza (código 3267) si una cuota vence el mismo día que la emisión o
        // antes — bug reportado (F001-75). Se valida acá además de en el backend para dar
        // feedback inmediato en vez de un rechazo SUNAT recién al procesar la venta.
        if (row.due_date <= form.issue_date) {
          toast.error('El vencimiento de cada cuota debe ser posterior a la fecha de emisión')
          return
        }
      }
      const instSum = sumInstallmentAmounts(creditInstallments)
      if (Math.abs(instSum - creditBalance) > 0.02) {
        toast.error('Las cuotas deben igualar el saldo a crédito')
        return
      }
    }
    if (isDetraccion) {
      if (!detractionPreview.applicable) {
        toast.error(detractionPreview.reason || 'Verifique los datos de detracción')
        return
      }
      if (isDetraccionTransporte) {
        // SUNAT rechaza (3116-3126) si el XML no trae ubigeo y dirección de origen y destino, el
        // detalle del viaje y los 3 valores referenciales (ver
        // internal/detraccion/service.go:validateTransporteFields). Registro MTC, config.
        // vehicular y las TM de carga quedan opcionales. El valor referencial no cambia la
        // detracción: se calcula siempre sobre el importe de la venta.
        const positive = (v: string) => (parseFloat(v.replace(',', '.')) || 0) > 0
        const faltan: string[] = []
        if (!/^\d{6}$/.test(transporteForm.origen_ubigeo)) faltan.push('ubigeo de origen')
        if (!transporteForm.origen_direccion.trim()) faltan.push('dirección de origen')
        if (!/^\d{6}$/.test(transporteForm.destino_ubigeo)) faltan.push('ubigeo de destino')
        if (!transporteForm.destino_direccion.trim()) faltan.push('dirección de destino')
        if (!transporteForm.trip_detail.trim()) faltan.push('detalle del viaje')
        if (!positive(transporteForm.valor_referencial_pen)) faltan.push('valor referencial del servicio')
        if (!positive(transporteForm.valor_ref_carga_efectiva_pen)) faltan.push('valor referencial de la carga efectiva')
        if (!positive(transporteForm.valor_ref_carga_util_pen)) faltan.push('valor referencial de la carga útil nominal')
        if (faltan.length > 0) {
          toast.error(`SUNAT exige para transporte de carga: ${faltan.join(', ')}`)
          return
        }
      }
    }
    if (isPrepaymentEmit) {
      const prepErr = validatePrepaymentItems(prepaymentAffectationGroup, items)
      if (prepErr) {
        toast.error(prepErr)
        return
      }
      if (isDetraccion) {
        toast.error('No se puede combinar anticipo con detracción')
        return
      }
    }
    if (isPrepaymentDeduct) {
      const prepErr = validatePrepaymentItems(prepaymentAffectationGroup, items)
      if (prepErr) {
        toast.error(prepErr)
        return
      }
      if (isDetraccion) {
        toast.error('No se puede combinar deducción de anticipos con detracción')
        return
      }
      if (!form.contact_id) {
        toast.error('Seleccione un cliente para deducir anticipos')
        return
      }
      if (prepaymentDeductionTotal > totalGlobal + 0.02) {
        toast.error('El anticipo deducido no puede superar el total de la venta')
        return
      }
      if (prepaymentDeductionBase > saleDeductibleBase + 0.02) {
        toast.error('El monto base deducido supera el total de la venta')
        return
      }
    }
    if (!isNotaVenta && !isDetraccion && fiscalForm.has_igv_retention) {
      const retentionErr = validateIgvRetentionAtSave(
        fiscalForm.has_igv_retention,
        form.sunat_code,
        selectedContact ?? null,
        totalGlobal,
        fiscalForm.igv_retention_manual_override,
        form.currency,
        parsedExchangeRate,
      )
      if (retentionErr) {
        toast.error(retentionErr)
        return
      }
    }

    setSaving(true)
    try {
      const shortages = await stockAvailabilityService.check(activeBranchId, items.map(documentCheckItem))
      if (shortages.length > 0) {
        reportShortages(items, shortages)
        return
      }
      let notes = isNotaVenta ? form.notes.trim() : ''
      if (linkQuotationId) {
        const refNote = `(Desde cotización #${linkQuotationId})`
        notes = notes ? `${notes} ${refNote}` : refNote
      }
      const payload: CreateSaleInput = {
        branch_id: activeBranchId,
        apply_service_charge: serviceChargeApplied ? true : undefined,
        contact_id: form.contact_id || null,
        contact_address_id: form.contact_id ? contactAddressId : null,
        doc_type: series.find(s => s.id === form.series_id)?.doc_type ?? 'BOLETA',
        series_id: form.series_id,
        currency: form.currency,
        operation_type_code: form.operation_type_code,
        export: buildExportPayload(form.operation_type_code, exportForm),
        exchange_rate: form.currency === 'USD' ? parsedExchangeRate ?? undefined : undefined,
        cash_session_id: cashSession?.id ?? null,
        issue_date: form.issue_date,
        due_date:
          paymentConditionCode === 'credit' && creditInstallments.length > 0
            ? creditInstallments[creditInstallments.length - 1].due_date
            : form.due_date,
        payment_condition_code: paymentConditionCode,
        credit_installments:
          paymentConditionCode === 'credit'
            ? creditInstallments.map(r => ({
                due_date: r.due_date,
                amount: Number(r.amount),
              }))
            : undefined,
        payments: validPayments.map((p) => ({
          method: p.method,
          amount: Number(p.amount),
          reference: p.reference.trim() || undefined,
          destination_account_id: p.destination_account_id ? Number(p.destination_account_id) : undefined,
        })),
        notes: notes || undefined,
        from_quotation_id: linkQuotationId ?? undefined,
        fiscal_context: hasFiscalContextContent(fiscalForm) ? buildFiscalPayload() : undefined,
        detraccion: isDetraccion && detraccionGoodCode
          ? {
              good_code: detraccionGoodCode,
              pay_constancy_number: detraccionPayConstancyNumber.trim() || undefined,
              ...(selfDetraction ? { self_detraction: true } : {}),
              ...(isDetraccionTransporte
                ? {
                    valor_referencial_pen: transporteValorReferencial,
                    mtc_registro: transporteForm.mtc_registro.trim(),
                    configuracion_vehicular: transporteForm.configuracion_vehicular.trim(),
                    // punto_origen/punto_destino: etiqueta legible (impresión). Lo que viaja a SUNAT
                    // (cac:Delivery) son el ubigeo de 6 dígitos y la dirección detallada.
                    punto_origen: `${transporteForm.origen_direccion.trim()} - ${transporteForm.origen_ubigeo_label}`,
                    punto_destino: `${transporteForm.destino_direccion.trim()} - ${transporteForm.destino_ubigeo_label}`,
                    origin_ubigeo: transporteForm.origen_ubigeo,
                    origin_address: transporteForm.origen_direccion.trim(),
                    destination_ubigeo: transporteForm.destino_ubigeo,
                    destination_address: transporteForm.destino_direccion.trim(),
                    valor_ref_carga_efectiva_pen: parseFloat(transporteForm.valor_ref_carga_efectiva_pen.replace(',', '.')) || 0,
                    valor_ref_carga_util_pen: parseFloat(transporteForm.valor_ref_carga_util_pen.replace(',', '.')) || 0,
                    carga_efectiva_tm: parseFloat(transporteForm.carga_efectiva_tm) || 0,
                    carga_util_tm: parseFloat(transporteForm.carga_util_tm) || 0,
                    trip_detail: transporteForm.trip_detail.trim(),
                  }
                : {}),
            }
          : undefined,
        prepayment: isPrepaymentEmit
          ? { emit: true, affectation_group: prepaymentAffectationGroup }
          : isPrepaymentDeduct
            ? {
                affectation_group: prepaymentAffectationGroup,
                deductions: prepaymentDeductionRows
                  .filter((r) => r.source_sale_id && r.amount > 0)
                  .map((r) => ({ source_sale_id: r.source_sale_id!, amount: r.amount })),
              }
            : undefined,
        global_discount_mode: discountValue > 0 ? discountMode : undefined,
        global_discount_value: discountValue > 0 ? saleCalc.globalPayloadValue : undefined,
        items: items.map((it, idx) => ({
          product_id: it.product_id ?? null,
          presentation_id: it.presentation_id,
          // sale_unit_id: contrato real (sales.service.ts:253, aceptado por el backend desde
          // Fase 7A). sale_unit_allow_fraction NO se incluye a propósito — es solo-UI, nunca
          // formó parte de CreateSaleInput.items[].
          sale_unit_id: it.sale_unit_id,
          code: it.code,
          description: it.description.trim(),
          unit: it.unit,
          quantity: it.quantity,
          unit_price: it.unit_price,
          line_discount_mode: (it.line_discount_value ?? 0) > 0 ? (it.line_discount_mode ?? 'amount') : undefined,
          line_discount_value: (it.line_discount_value ?? 0) > 0 ? saleCalc.lines[idx]?.payloadDiscountValue : undefined,
          igv_affectation_type: it.igv_affectation_type,
          price_includes_igv: it.price_includes_igv,
          modifiers_json: it.modifiers_json ?? '',
          combo_json: it.combo_json ?? '',
          item_note: it.item_note?.trim() || undefined,
          serials: it.serials ?? [],
        })),
      }
      const sale = await salesService.create(payload)
      toast.success('Venta registrada')
      setPrintData(sale.print_data ?? null)
      setLastSale({ id: sale.id, number: sale.number, total: sale.total })
      setReceiptModalOpen(true)
      // La cámara del escáner quedaba abierta detrás del recibo tras generar la venta.
      barcodeScan.closeScanner()
      void stock.refresh()
    } catch (e: any) {
      const rejected = stockErrorInfo(e, canViewStock)
      if (rejected) {
        setServerStockMarks({
          signature: stockSignature(items.map(documentCheckItem)),
          byIndex: shortageMarks(rejected.shortages, canViewStock),
        })
        void stock.refresh()
      }
      toast.error(rejected?.message ?? checkoutErrorMessage(e, 'Error al registrar venta'), { duration: 8000 })
    } finally {
      setSaving(false)
    }
  }

  // Al duplicar con permiso de cambiar precios se conservan los del original; estas líneas difieren del catálogo de hoy.
  const outdatedPriceLines = items.filter((it) => {
    if (it.copy_pen_price == null || it.pen_unit_price != null) return false
    if (form.currency === 'USD' && !usdRate) return false
    const current = toDocPrice(it.copy_pen_price)
    return Math.abs(current - it.unit_price) > (form.currency === 'USD' ? Math.min(0.005, current * 0.001) + 1e-6 : 0.000001)
  })
  const applyCurrentPrices = () => {
    const outdated = new Set(outdatedPriceLines)
    setItems((prev) =>
      prev.map((it) =>
        outdated.has(it) && it.copy_pen_price != null
          ? { ...it, unit_price: toDocPrice(it.copy_pen_price), pen_unit_price: it.copy_pen_price, price_includes_igv: it.copy_includes_igv ?? it.price_includes_igv }
          : it,
      ),
    )
  }

  const exceededStock = exceededLines(stock.map, items.map(formStockLine))
  const serverMarksApply = serverStockMarks.signature === stockSignature(items.map(documentCheckItem))
  const itemStockNote = (idx: number) =>
    (serverMarksApply ? serverStockMarks.byIndex[idx] : undefined) ??
    (exceededStock[idx] !== undefined ? lineStockMessage(exceededStock[idx], canViewStock) : undefined)

  if (loading) {
    return (
      <div className="flex justify-center py-16">
        <div className="w-6 h-6 border-2 border-gray-300 border-t-transparent rounded-full animate-spin" />
      </div>
    )
  }

  if (!isNotaVenta && !isQuotation && !billingOk) {
    return (
      <div className="max-w-lg mx-auto py-12 px-4 text-center space-y-4">
        <h2 className="text-lg font-bold text-gray-800">Nuevo comprobante</h2>
        <p className="text-sm text-gray-600">
          La facturación electrónica no está habilitada. Use notas de venta o active SUNAT en configuración.
        </p>
        <Link
          to="/sales/nota-venta"
          className="inline-flex px-5 py-2.5 bg-[rgb(var(--p600))] text-white rounded-xl text-sm font-medium hover:opacity-90"
        >
          Registrar nota de venta
        </Link>
      </div>
    )
  }

  if (!isNotaVenta && !isQuotation && tipoOptions.length === 0) {
    return (
      <div className="max-w-lg mx-auto py-12 px-4 text-center space-y-4">
        <h2 className="text-lg font-bold text-gray-800">Nuevo comprobante</h2>
        <p className="text-sm text-gray-600">
          No hay series de boleta o factura para esta sucursal. Configúrelas en Empresa → Series.
        </p>
      </div>
    )
  }

  if (isQuotation && series.length === 0) {
    return (
      <div className="max-w-lg mx-auto py-12 px-4 text-center space-y-4">
        <h2 className="text-lg font-bold text-gray-800">Nueva cotización</h2>
        <p className="text-sm text-gray-600">
          No hay series de cotización para esta sucursal. Configúrelas en Empresa → Series (categoría cotización).
        </p>
        <Link
          to="/company/series"
          className="inline-flex px-5 py-2.5 bg-[rgb(var(--p600))] text-white rounded-xl text-sm font-medium hover:opacity-90"
        >
          Ir a series
        </Link>
        <Link
          to="/quotations"
          className="inline-flex px-5 py-2.5 border border-gray-200 rounded-xl text-sm text-gray-600 hover:bg-gray-50"
        >
          Volver al listado
        </Link>
      </div>
    )
  }

  const companyDisplayName = (branchIdentity.ownTradeName || companyConfig?.trade_name || companyConfig?.business_name || '').trim()
  // Contacto del encabezado: el teléfono es el de la sucursal activa si lo tiene (con respaldo al de la empresa); el correo es de la empresa.
  const companyContactLine = [companyConfig?.email?.trim(), (branchIdentity.hasOwnPhone ? branchIdentity.phone : companyConfig?.phone)?.trim()].filter(Boolean).join(' - ')
  const companyLogoSrc = resolveCompanyLogoDisplayUrl(companyConfig?.logo_url)

  /** Preferencia de empresa: aplica a ventas futuras hasta que se desactive. */
  const handleShowTermsPreferenceChange = (checked: boolean) => {
    setFiscalForm((prev) => ({ ...prev, show_terms_conditions: checked }))
    setCompanyConfig((c) => (c ? { ...c, show_terms_conditions: checked } : c))
    void companyService
      .updateConfig({ show_terms_conditions: checked })
      .catch(() => {
        toast.error('No se pudo guardar la preferencia de términos y condiciones')
        setFiscalForm((prev) => ({ ...prev, show_terms_conditions: !checked }))
        setCompanyConfig((c) => (c ? { ...c, show_terms_conditions: !checked } : c))
      })
  }
  // Logo del encabezado: el propio de la sucursal activa si lo tiene; si no, el de la empresa.
  const headerLogoSrc = (branchIdentity.hasOwnLogo ? branchIdentity.logo : null) || companyLogoSrc || BRAND_APP_LOGO

  return (
    <div className="cascade-cards space-y-4 relative">
      {!isQuotation && !cashSession && !loading && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-start gap-2 min-w-0">
            <Wallet size={18} className="text-amber-700 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-amber-900">Caja cerrada</p>
              <p className="text-xs text-amber-800 mt-0.5">
                {canOpenCash
                  ? 'Debe abrir su sesión de caja para registrar ventas (incluye administrador).'
                  : 'No tienes permiso para abrir caja. Pide a un usuario autorizado que la abra para registrar ventas.'}
              </p>
            </div>
          </div>
          {canOpenCash && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <label className="text-xs text-amber-900 flex items-center gap-1.5">
              Saldo inicial
              <input
                type="number"
                min={0}
                step={0.01}
                className="w-24 border border-amber-200 rounded-lg px-2 py-1.5 text-sm bg-white"
                value={cashOpeningBalance}
                onChange={(e) => setCashOpeningBalance(Number(e.target.value) || 0)}
              />
            </label>
            <button
              type="button"
              onClick={() => void handleOpenCashSession()}
              disabled={openingCash || !activeBranchId}
              className="px-4 py-2 bg-amber-700 text-white rounded-xl text-sm font-medium hover:bg-amber-800 disabled:opacity-50"
            >
              {openingCash ? 'Abriendo…' : 'Abrir caja'}
            </button>
            <Link to="/cashbank/cash" className="text-xs text-amber-800 underline hover:text-amber-950">
              Ir a Caja
            </Link>
          </div>
          )}
        </div>
      )}
      {linkQuotationId && !isQuotation && (
        <div className="rounded-xl border border-[rgb(var(--p200))] bg-[rgb(var(--p50))] px-4 py-3 text-sm text-[rgb(var(--p800))]">
          Cotización #{linkQuotationId} precargada — puede agregar o quitar productos antes de registrar la venta.
        </div>
      )}
      {copyInfo && (
        <div className="rounded-xl border border-[rgb(var(--p200))] bg-[rgb(var(--p50))] px-4 py-3 text-sm text-[rgb(var(--p800))] space-y-2">
          <p>
            Copia de {copyInfo.number}. Puede agregar o quitar productos; se guardará como {isQuotation ? 'una cotización nueva' : 'una nota de venta nueva'} y
            el original no cambia.
          </p>
          {copyInfo.contactMissing && <p className="text-amber-800">El cliente del original ya no está disponible: revise el cliente.</p>}
          {copyInfo.skipped.length > 0 && (
            <div className="text-amber-800">
              <p className="font-semibold">No se copiaron:</p>
              <ul className="list-disc pl-5">
                {copyInfo.skipped.map((s, i) => (
                  <li key={i}>
                    {s.description}: {s.reason}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {copyInfo.repriced > 0 && (
            <p className="text-amber-800">
              {copyInfo.repriced === 1 ? '1 línea entró' : `${copyInfo.repriced} líneas entraron`} con el precio actual del catálogo, distinto al del
              original.
            </p>
          )}
          {!canEditPrice && form.currency === 'USD' && (
            <p className="text-amber-800">Los productos entran con el precio de catálogo al tipo de cambio de hoy.</p>
          )}
          {outdatedPriceLines.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-amber-800">
              <span>
                Se conservan los precios del original; {outdatedPriceLines.length === 1 ? '1 línea difiere' : `${outdatedPriceLines.length} líneas difieren`} del
                precio actual.
              </span>
              <button
                type="button"
                onClick={applyCurrentPrices}
                className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-900 hover:bg-amber-100"
              >
                Usar precios actuales
              </button>
            </div>
          )}
        </div>
      )}
      {!isNotaVenta && !isQuotation && (
        <SaleAdditionalInfoDrawer
          open={fiscalDrawerOpen}
          onOpenChange={setFiscalDrawerOpen}
          value={fiscalForm}
          onChange={setFiscalForm}
          sunatCode={form.sunat_code}
          saleTotal={checkoutTotal}
          currency={form.currency}
          exchangeRate={parsedExchangeRate}
          contact={selectedContact ?? null}
          users={tenantUsers}
          disabled={saving}
          termsText={companyConfig?.terms_and_conditions ?? ''}
          onTermsSaved={(terms) =>
            setCompanyConfig((c) => (c ? { ...c, terms_and_conditions: terms } : c))
          }
          onShowTermsChange={handleShowTermsPreferenceChange}
          prepayment={
            form.sunat_code === '01' || form.sunat_code === '03'
              ? {
                  emit: emitPrepayment,
                  onEmitChange: (checked) => {
                    setEmitPrepayment(checked)
                    if (checked) {
                      setDeductPrepayment(false)
                      setPrepaymentDeductionRows([])
                      setDetraccionGoodCode('')
                    }
                  },
                  affectationGroup: prepaymentAffectationGroup,
                  onAffectationGroupChange: setPrepaymentAffectationGroup,
                  config: prepaymentConfig,
                  configLoading: prepaymentConfigQuery.loading,
                  configError: prepaymentConfigQuery.error,
                  items,
                  sunatCode: form.sunat_code,
                  total: checkoutTotal,
                  currency: form.currency,
                  disabled: saving || isDetraccion || deductPrepayment,
                  formatMoney: fmt,
                }
              : undefined
          }
          prepaymentDeduction={
            form.sunat_code === '01' || form.sunat_code === '03'
              ? {
                  deduct: deductPrepayment,
                  onDeductChange: (checked) => {
                    setDeductPrepayment(checked)
                    if (checked) {
                      setEmitPrepayment(false)
                      setDetraccionGoodCode('')
                      const inferred = inferPrepaymentAffectationGroup(items)
                      if (inferred) setPrepaymentAffectationGroup(inferred)
                    } else {
                      setPrepaymentDeductionRows([])
                    }
                  },
                  affectationGroup: prepaymentAffectationGroup,
                  onAffectationGroupChange: (group) => {
                    setPrepaymentAffectationGroup(group)
                    setPrepaymentDeductionRows([])
                  },
                  rows: prepaymentDeductionRows,
                  onRowsChange: setPrepaymentDeductionRows,
                  config: prepaymentConfig,
                  contactId: form.contact_id,
                  items,
                  saleAfectacionTotals: totalsByAfectacion,
                  taxRate,
                  disabled: saving || isDetraccion || emitPrepayment,
                  formatMoney: fmt,
                }
              : undefined
          }
        />
      )}
      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-4 md:p-6 space-y-5">
        {/* Cabecera: logo + empresa (izq.) y fechas en fila (der.).
            Ojo: aquí `sm` son 390px (ver tailwind.config), así que ponerlas en fila desde sm
            aplastaba los datos de la empresa en cualquier teléfono. El corte real es md. */}
        <header className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between pb-4 border-b border-gray-100">
          <div className="flex items-start gap-3 min-w-0 md:gap-5">
            <input
              ref={logoInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleLogoFile}
            />
            <button
              type="button"
              onClick={() => logoInputRef.current?.click()}
              disabled={uploadingLogo}
              className="relative shrink-0 rounded-lg p-0.5 hover:ring-2 hover:ring-[rgb(var(--p300))] focus:outline-none focus:ring-2 focus:ring-[rgb(var(--p400))] disabled:opacity-60"
              title="Clic para cambiar el logo de la empresa"
            >
              <img
                key={companyConfig?.logo_url ?? 'default-logo'}
                src={headerLogoSrc}
                alt="Logo empresa"
                className="h-11 w-auto max-w-[7.5rem] object-contain"
                decoding="async"
              />
              {uploadingLogo && (
                <span className="absolute inset-0 flex items-center justify-center rounded-lg bg-white/70">
                  <span className="w-4 h-4 border-2 border-gray-300 border-t-transparent rounded-full animate-spin" />
                </span>
              )}
            </button>
            <div className="min-w-0 text-left pt-0.5">
              {companyDisplayName ? (
                <p className="text-sm font-bold text-gray-900 uppercase leading-snug">{companyDisplayName}</p>
              ) : null}
              {branchIdentity.address ? (
                <p className="text-xs text-gray-600 mt-0.5 leading-snug">{branchIdentity.address}</p>
              ) : null}
              <div className="mt-0.5 flex items-center gap-1 min-w-0">
                {companyContactLine ? (
                  <p className="text-xs text-gray-500 leading-snug min-w-0">{companyContactLine}</p>
                ) : (
                  <p className="text-xs text-gray-400 leading-snug">Sin teléfono / correo</p>
                )}
                <button
                  type="button"
                  onClick={() => setCompanyEditOpen(true)}
                  className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-amber-600 hover:bg-amber-50 hover:text-amber-700"
                  title="Editar datos de la empresa"
                  aria-label="Editar datos de la empresa"
                >
                  <Pencil size={14} strokeWidth={2.25} />
                </button>
              </div>
            </div>
          </div>
          <div className="flex flex-col items-stretch gap-1 shrink-0 md:items-end md:ml-4">
            <div className="flex flex-row flex-wrap items-end gap-3">
              {/* En móvil las fechas reparten el ancho; desde md vuelven a su ancho fijo. */}
              <div className="flex-1 min-w-[8.5rem] md:flex-none md:w-[9.5rem]">
                <label className="block text-xs font-medium text-gray-600 mb-1">Fec. Emisión</label>
                <input
                  type="date"
                  className="w-full border border-gray-200 rounded-xl px-2.5 py-2 text-sm"
                  value={form.issue_date}
                  min={issueDateMin}
                  max={issueDateMax}
                  title={`Entre ${issueDateMin} y ${issueDateMax} (hora Perú)`}
                  onChange={(e) => handleIssueDateChange(e.target.value)}
                />
              </div>
              <div className="flex-1 min-w-[8.5rem] md:flex-none md:w-[9.5rem]">
                <label className="block text-xs font-medium text-gray-600 mb-1">
                  {isQuotation ? 'Vigencia hasta' : paymentConditionCode === 'credit' ? 'Vencimiento doc.' : 'Fec. Vencimiento'}
                </label>
                <input
                  type="date"
                  className="w-full border border-gray-200 rounded-xl px-2.5 py-2 text-sm"
                  value={documentDueDate}
                  onChange={e => setForm(f => ({ ...f, due_date: e.target.value }))}
                  disabled={!isQuotation && paymentConditionCode === 'credit'}
                  title={
                    !isQuotation && paymentConditionCode === 'credit'
                      ? 'Para crédito, configure las fechas en Condición de pago'
                      : undefined
                  }
                />
              </div>
            </div>
            {form.sunat_code === '01' && (
              <p className="text-[10px] text-gray-500 text-right">Para factura se envía a SUNAT (cbc:DueDate).</p>
            )}
          </div>
        </header>

        {/* Documento y condiciones comerciales.
            grid-cols-2 desde el arranque: con `grid-cols-1` los campos quedaban apilados
            en celulares pequeños (en Tukifac `sm` es 390px). */}
        <div className="grid grid-cols-2 lg:grid-cols-12 gap-3">
          <div className="lg:col-span-4">
            <label className="block text-xs font-medium text-gray-600 mb-1">Tipo comprobante</label>
            {isNotaVenta ? (
              <div className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm bg-gray-50 text-gray-700">
                {getTipoComprobanteLabel('00')}
              </div>
            ) : isQuotation ? (
              <div className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm bg-gray-50 text-gray-700">
                Cotización
              </div>
            ) : (
              <select
                className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm"
                value={form.sunat_code}
                onChange={(e) => setForm((f) => ({ ...f, sunat_code: e.target.value }))}
              >
                {tipoOptions.map((code) => (
                  <option key={code} value={code}>
                    {getTipoComprobanteLabel(code)}
                  </option>
                ))}
              </select>
            )}
          </div>
          <div className={isNotaVenta || isQuotation ? 'lg:col-span-8' : 'lg:col-span-2'}>
            <label className="block text-xs font-medium text-gray-600 mb-1">Serie</label>
            <select
              className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm font-mono"
              value={form.series_id ?? ''}
              onChange={e => setForm(f => ({ ...f, series_id: e.target.value ? Number(e.target.value) : null }))}
            >
              <option value="">Seleccionar...</option>
              {seriesFiltered.map(s => (
                <option key={s.id} value={s.id}>{s.series}</option>
              ))}
            </select>
          </div>
          {/* En móvil el cliente va aquí, entre Serie y Tipo operación. En pantalla grande
              se oculta y manda la instancia de la grilla siguiente (junto a Moneda). */}
          <div className="col-span-2 lg:hidden">{clientField}</div>
          {!isNotaVenta && !isQuotation && (
            <div className="lg:col-span-6">
              <label className="block text-xs font-medium text-gray-600 mb-1">Tipo operación</label>
              <select
                className={`w-full border border-gray-200 rounded-xl px-3 py-2 text-sm ${operationTypeOptions.length <= 1 ? 'bg-gray-50' : ''}`}
                value={form.operation_type_code}
                disabled={operationTypeOptions.length <= 1}
                onChange={(e) => {
                  const code = e.target.value
                  const goesToDetraccion =
                    code === SUNAT_TIPO_OPERACION_DETRACCION || code === SUNAT_TIPO_OPERACION_TRANSPORTE_CARGA
                  setForm((f) => ({
                    ...f,
                    operation_type_code: code,
                    currency: goesToDetraccion ? 'PEN' : f.currency,
                  }))
                  if (goesToDetraccion) changeCurrency('PEN')
                  // El código de bien no es intercambiable entre 1001 y 1004 (catálogos
                  // distintos): limpiar siempre que cambie el modo, no solo al salir de detracción.
                  if (code !== form.operation_type_code) {
                    setDetraccionGoodCode('')
                    setDetraccionPayConstancyNumber('')
                  }
                  if (code !== SUNAT_TIPO_OPERACION_TRANSPORTE_CARGA) {
                    setTransporteForm({
                      valor_referencial_pen: '', mtc_registro: '', configuracion_vehicular: '',
                      origen_ubigeo: '', origen_ubigeo_label: '', origen_direccion: '',
                      destino_ubigeo: '', destino_ubigeo_label: '', destino_direccion: '',
                      carga_efectiva_tm: '', carga_util_tm: '', trip_detail: '',
                      valor_ref_carga_efectiva_pen: '', valor_ref_carga_util_pen: '',
                    })
                  }
                  // El anticipo exige venta interna (0101) en el backend; si se elige cualquier
                  // otra operación (detracción o no domiciliados), se desactiva para no fallar
                  // recién al guardar.
                  if (code !== SUNAT_TIPO_OPERACION_VENTA_INTERNA) setEmitPrepayment(false)
                  if (code !== form.operation_type_code) setExportForm(EMPTY_EXPORT_FORM)
                }}
              >
                {operationTypeOptions.map((op) => (
                  <option key={op.code} value={op.code}>
                    {op.label}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {isExportOp && !isNotaVenta && !isQuotation && (
          <ExportServiceFields operationCode={form.operation_type_code} value={exportForm} onChange={setExportForm} contact={selectedContact} />
        )}

        {/* Cliente (solo pantalla grande), moneda y tipo de cambio.
            En cotización esta grilla solo lleva el cliente, así que en móvil no se muestra. */}
        <div
          className="grid grid-cols-2 lg:grid-cols-12 gap-3"
        >
          <div
            className={`hidden lg:block ${
              isQuotation ? 'lg:col-span-5' : isNotaVenta ? 'lg:col-span-5' : 'lg:col-span-7'
            }`}
          >
            {clientField}
          </div>
          {(
            <>
              <div className={isQuotation ? 'lg:col-span-3' : 'lg:col-span-2'}>
                <label className="block text-xs font-medium text-gray-600 mb-1">Moneda</label>
                <select
                  className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm"
                  value={form.currency}
                  disabled={isDetraccion}
                  onChange={(e) => changeCurrency(e.target.value)}
                >
                  <option value="PEN">Soles (PEN)</option>
                  <option value="USD">Dólares (USD)</option>
                </select>
              </div>
              <div className={isQuotation ? 'lg:col-span-4' : isNotaVenta ? 'lg:col-span-2' : 'lg:col-span-3'}>
                <label
                  className="block text-xs font-medium text-gray-600 mb-1"
                  title="TC SUNAT venta del día de emisión (USD/PEN)"
                >
                  Tipo de cambio
                </label>
                <div className="relative">
                  <input
                    type="number"
                    min={0}
                    step={0.001}
                    className={`w-full border border-gray-200 rounded-xl px-3 py-2 text-sm ${
                      form.currency === 'PEN' ? 'bg-gray-50 text-gray-700 cursor-default' : ''
                    }`}
                    value={form.exchange_rate}
                    placeholder={tcLoading ? 'Consultando…' : 'Ej. 3.388'}
                    readOnly={form.currency === 'PEN'}
                    disabled={tcLoading}
                    onChange={(e) => {
                      if (form.currency === 'USD') {
                        setForm((f) => ({ ...f, exchange_rate: e.target.value }))
                      }
                    }}
                  />
                  {tcLoading && (
                    <span className="absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 border-2 border-gray-300 border-t-transparent rounded-full animate-spin" />
                  )}
                </div>
                {form.currency === 'USD' && tcError && (
                  <p className="text-[10px] text-amber-700 mt-0.5">
                    {tcError} Ingréselo manualmente si es necesario.
                  </p>
                )}
                {form.currency === 'PEN' && tcError && !tcLoading && (
                  <p className="text-[10px] text-gray-400 mt-0.5">{tcError}</p>
                )}
                {tcIsFallback && !tcLoading && (
                  <p className="text-[10px] text-amber-800/90 mt-1 leading-snug">
                    {tcMeta?.mensaje ??
                      'Se está utilizando el tipo de cambio de un día anterior porque SUNAT aún no publica el correspondiente al día de hoy. El valor puede modificarse manualmente antes de guardar el documento.'}
                  </p>
                )}
              </div>
            </>
          )}

          {(isQuotation || isNotaVenta) && (
            <div className={isQuotation ? 'sm:col-span-2 lg:col-span-4' : 'sm:col-span-2 lg:col-span-3'}>
              <label className="block text-xs font-medium text-gray-600 mb-1">Notas</label>
              <input
                className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm"
                placeholder="Opcional"
                value={form.notes}
                onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
              />
            </div>
          )}
        </div>

        {isDetraccion && !isNotaVenta && (
          <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-4 space-y-3">
            <p className="text-xs font-semibold text-amber-900 uppercase tracking-wide">
              Detracción SUNAT ({isDetraccionTransporte ? '1004 — Transporte de carga' : '1001'})
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-gray-700 mb-1">Bien / servicio (Cat. 54) *</label>
                <select
                  className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm bg-white"
                  value={detraccionGoodCode}
                  onChange={(e) => setDetraccionGoodCode(e.target.value)}
                >
                  <option value="">Seleccionar...</option>
                  {(isDetraccionTransporte ? detraccionTransportGoods : detraccionGoods).map((g) => (
                    <option key={g.code} value={g.code}>
                      {g.code} — {g.description} ({g.rate_percent}%)
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Porcentaje</label>
                <input
                  readOnly
                  className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm bg-gray-50 tabular-nums"
                  value={selectedGood ? `${selectedGood.rate_percent}%` : '—'}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Cuenta BN (emisor)</label>
                {detractionBnAccount ? (
                  <input
                    readOnly
                    className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm bg-gray-50 font-mono"
                    value={detractionBnAccount}
                    title="Configurada en Empresa → SUNAT / IGV"
                  />
                ) : (
                  <div className="rounded-xl border border-dashed border-amber-300 bg-white px-3 py-2.5 text-sm">
                    <p className="text-amber-900">Sin configurar</p>
                    <Link
                      to="/ajustes"
                      state={{ erpSettingsTab: 'empresa', erpCompanyTab: 'impuestos' }}
                      className="mt-1 inline-block text-xs font-semibold text-primary-600 hover:text-primary-700 hover:underline"
                    >
                      Configurar cuenta de detracción en SUNAT / IGV →
                    </Link>
                  </div>
                )}
              </div>
              {/* N° Constancia de pago: oculto por ahora a pedido del usuario (14-sep-2026), mismo
                  criterio que Registro MTC/Configuración vehicular más abajo — el estado y el
                  payload de guardado (detraccionPayConstancyNumber) quedan intactos por si se
                  reactiva, solo se quitó el input del formulario. */}
            </div>

            {isDetraccionTransporte && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1 border-t border-amber-200/70">
                {/* Registro MTC y configuración vehicular: ocultos por ahora a pedido del usuario
                    (14-sep-2026) — no se envían a SUNAT en la práctica (el sistema anterior nunca
                    los pidió ni los envió, ver validateTransporteFields en el backend) y no aportan
                    valor visible mientras tanto. El backend los sigue aceptando como opcionales si
                    algún día se reactivan: transporteForm.mtc_registro/configuracion_vehicular y su
                    payload de guardado quedan intactos, solo se quitó el input del formulario. */}
                {/* Ubigeo origen/destino van primero y alineados horizontalmente (uno junto al
                    otro en la misma fila) — 2 columnas cada uno de 4, a pedido del usuario
                    (14-sep-2026), para que se comparen de un vistazo como en el sistema anterior. */}
                <div className="sm:col-span-2 space-y-2">
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1">Ubigeo origen *</label>
                    <UbigeoCascadeSelect
                      className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm bg-white text-left flex items-center justify-between gap-2 min-h-[42px]"
                      value={transporteForm.origen_ubigeo}
                      label={transporteForm.origen_ubigeo_label}
                      onChange={(id, lbl) =>
                        setTransporteForm((f) => ({ ...f, origen_ubigeo: id, origen_ubigeo_label: lbl }))
                      }
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1">Dirección de origen *</label>
                    <input
                      className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm bg-white"
                      value={transporteForm.origen_direccion}
                      onChange={(e) => setTransporteForm((f) => ({ ...f, origen_direccion: e.target.value }))}
                      placeholder="Ej. Av. Los Álamos 123"
                    />
                  </div>
                </div>
                <div className="sm:col-span-2 space-y-2">
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1">Ubigeo destino *</label>
                    <UbigeoCascadeSelect
                      className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm bg-white text-left flex items-center justify-between gap-2 min-h-[42px]"
                      value={transporteForm.destino_ubigeo}
                      label={transporteForm.destino_ubigeo_label}
                      onChange={(id, lbl) =>
                        setTransporteForm((f) => ({ ...f, destino_ubigeo: id, destino_ubigeo_label: lbl }))
                      }
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1">Dirección de destino *</label>
                    <input
                      className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm bg-white"
                      value={transporteForm.destino_direccion}
                      onChange={(e) => setTransporteForm((f) => ({ ...f, destino_direccion: e.target.value }))}
                      placeholder="Ej. Jr. Comercio 456"
                    />
                  </div>
                </div>
                {/* Registro MTC y configuración vehicular: ocultos por ahora a pedido del usuario
                    (14-sep-2026) — no se envían a SUNAT en la práctica (el sistema anterior nunca
                    los pidió ni los envió, ver validateTransporteFields en el backend) y no aportan
                    valor visible mientras tanto. El backend los sigue aceptando como opcionales si
                    algún día se reactivan: transporteForm.mtc_registro/configuracion_vehicular y su
                    payload de guardado quedan intactos, solo se quitó el input del formulario. */}
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Carga efectiva (TM) (opcional)</label>
                  <input
                    type="number" min={0} step="0.01"
                    className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm bg-white tabular-nums"
                    value={transporteForm.carga_efectiva_tm}
                    onChange={(e) => setTransporteForm((f) => ({ ...f, carga_efectiva_tm: e.target.value }))}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Carga útil del vehículo (TM) (opcional)</label>
                  <input
                    type="number" min={0} step="0.01"
                    className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm bg-white tabular-nums"
                    value={transporteForm.carga_util_tm}
                    onChange={(e) => setTransporteForm((f) => ({ ...f, carga_util_tm: e.target.value }))}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">
                    Valor referencial del servicio (S/) *
                  </label>
                  <input
                    type="number" min={0} step="0.01"
                    className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm bg-white tabular-nums"
                    value={transporteForm.valor_referencial_pen}
                    onChange={(e) => setTransporteForm((f) => ({ ...f, valor_referencial_pen: e.target.value }))}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">
                    Valor referencial carga efectiva (S/) *
                  </label>
                  <input
                    type="number" min={0} step="0.01"
                    className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm bg-white tabular-nums"
                    value={transporteForm.valor_ref_carga_efectiva_pen}
                    onChange={(e) => setTransporteForm((f) => ({ ...f, valor_ref_carga_efectiva_pen: e.target.value }))}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">
                    Valor referencial carga útil nominal (S/) *
                  </label>
                  <input
                    type="number" min={0} step="0.01"
                    className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm bg-white tabular-nums"
                    value={transporteForm.valor_ref_carga_util_pen}
                    onChange={(e) => setTransporteForm((f) => ({ ...f, valor_ref_carga_util_pen: e.target.value }))}
                  />
                </div>
                <p className="sm:col-span-2 lg:col-span-4 text-[11px] text-gray-500 -mt-1">
                  Los tres valores referenciales los exige SUNAT en el comprobante (tabla D.S.
                  020-2021-MTC). La detracción siempre se calcula sobre el importe de la venta.
                </p>
                <div className="sm:col-span-2 lg:col-span-4">
                  <label className="block text-xs font-medium text-gray-700 mb-1">Detalle del viaje *</label>
                  <textarea
                    rows={2}
                    className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm bg-white resize-y"
                    value={transporteForm.trip_detail}
                    onChange={(e) => setTransporteForm((f) => ({ ...f, trip_detail: e.target.value }))}
                    placeholder="Ej. Transporte de cemento en bolsas, viaje directo sin trasbordo"
                  />
                  <p className="text-[11px] text-gray-500 mt-1">
                    SUNAT lo exige en el comprobante (cac:Despatch/Instructions).
                  </p>
                </div>
              </div>
            )}

            {detractionPreview.reason && !detractionPreview.applicable && (
              <p className="text-xs text-amber-800">{detractionPreview.reason}</p>
            )}
            {detractionPreview.applicable && (
              <div className="flex flex-wrap gap-4 text-sm text-amber-950">
                <span>
                  Detracción: <strong className="tabular-nums">{fmt(detractionPreview.detractionAmount)}</strong>
                </span>
                <span>
                  Neto a cobrar: <strong className="tabular-nums text-emerald-800">{fmt(detractionPreview.netPayable)}</strong>
                </span>
              </div>
            )}
            {detractionPreview.applicable && (
              <label className="flex items-start gap-2 text-sm text-amber-950 cursor-pointer select-none">
                <input
                  type="checkbox"
                  className="mt-0.5 h-4 w-4 rounded border-amber-300"
                  checked={selfDetraction}
                  onChange={(e) => setSelfDetraction(e.target.checked)}
                />
                <span>
                  <strong>Autodetracción</strong>: el cliente me paga el total y yo deposito la detracción en mi cuenta BN.
                  <span className="block text-xs text-amber-800/80">
                    Las cuotas y el cobro suman {fmt(totalGlobal)} (neto + detracción). El comprobante a SUNAT no cambia.
                  </span>
                </span>
              </label>
            )}
          </div>
        )}

        {/* Detalle de ítems */}
        <section className="border-t border-gray-100 pt-5">
          <div className="flex flex-wrap items-center gap-2 mb-3">
            <button
              type="button"
              onClick={openAddForm}
              title="Agregar producto (F2)"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[rgb(var(--p600))] text-white text-sm font-medium hover:opacity-90 shrink-0"
            >
              <Plus size={14} /> Agregar producto
            </button>
            <button
              type="button"
              onClick={() => setShowManualItemModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-amber-300 text-amber-700 text-sm font-medium hover:bg-amber-50 shrink-0"
            >
              <Package size={14} /> Producto manual
            </button>
            <ScannerModeControl
              variant="labeled"
              active={barcodeScan.scannerMode}
              mode={barcodeScan.usingCameraNow ? 'camera' : 'reader'}
              canUseCamera={barcodeScan.useCameraBarcodeScanner}
              onSelect={barcodeScan.selectScannerMode}
              softKeyboard={barcodeScan.softKeyboard}
              onToggleSoftKeyboard={barcodeScan.toggleSoftKeyboard}
            />
            <p className="text-xs text-gray-500 ml-auto">Total de ítems: {items.length}</p>
          </div>

          {barcodeScan.scannerMode && !barcodeScan.usingCameraNow && (
            <div className="mb-3">
              <label className="block text-xs font-medium text-gray-600 mb-1">
                Código de barras
              </label>
              <div className="relative flex items-center">
                <ScanBarcode
                  size={16}
                  className="absolute left-3 text-[rgb(var(--p600))] pointer-events-none"
                  aria-hidden
                />
                <input
                  ref={barcodeScan.searchInputRef}
                  type="text"
                  value={barcodeScan.scanQuery}
                  onChange={e => barcodeScan.setScanQuery(e.target.value)}
                  onKeyDown={barcodeScan.handleSearchKeyDown}
                  inputMode={barcodeScan.captureInputMode}
                  placeholder="Pegue o escanee el código y presione Enter"
                  className="w-full rounded-xl border border-primary-300 bg-[rgb(var(--p50))]/40 py-2 pl-9 pr-3 text-sm text-gray-800 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-[rgb(var(--p500))]/30 focus:border-primary-400 disabled:opacity-60"
                  autoComplete="off"
                  autoFocus
                />
                {barcodeScan.scanProcessing && (
                  <div
                    className="absolute right-3 h-4 w-4 border-2 border-[rgb(var(--p600))] border-t-transparent rounded-full animate-spin"
                    aria-hidden
                  />
                )}
              </div>
              <p className="mt-1 text-xs text-gray-500">
                Escanee con lector USB o pegue el código y presione Enter.
              </p>
            </div>
          )}
          {barcodeScan.scannerMode && barcodeScan.usingCameraNow && (
            <p className="mb-3 text-xs text-primary-700 bg-primary-50 border border-primary-200 rounded-xl px-3 py-2">
              Cámara activa — apunta al código de barras del producto.
            </p>
          )}

          <div className="overflow-x-auto rounded-xl border border-gray-200">
            {/* Anchos en px (no %) para las columnas con inputs: en table-fixed, un % de un
                contenedor de ~850-900px (pantallas medianas, con sidebar) le dejaba a Cant./
                P.unit./Desc. menos ancho real que el propio input+padding necesitaban — se
                veían recortados/en blanco y no se podía escribir (bug reportado). Con ancho
                fijo, esas columnas siempre tienen el espacio que necesitan; Descripción (la
                única sin ancho fijo) absorbe el resto, y si no entra todo, el scroll
                horizontal del contenedor (arriba) hace su trabajo en vez de apretar inputs. */}
            <table className="w-full text-sm min-w-[1200px] table-fixed">
              <thead className="bg-gray-50 border-b border-gray-100">
                <tr>
                  <th className="text-left px-3 py-2.5 text-xs font-semibold text-gray-500 uppercase">Descripción</th>
                  <th className="text-left px-3 py-2.5 text-xs font-semibold text-gray-500 uppercase w-[160px]">Código</th>
                  <th className="text-left px-3 py-2.5 text-xs font-semibold text-gray-500 uppercase w-20">Unid.</th>
                  <th className="text-left px-3 py-2.5 text-xs font-semibold text-gray-500 uppercase w-24">Cant.</th>
                  <th className="text-left px-3 py-2.5 text-xs font-semibold text-gray-500 uppercase w-28">P. unit.</th>
                  <th className="text-left px-3 py-2.5 text-xs font-semibold text-gray-500 uppercase w-[130px]">Afectación</th>
                  <th className="text-left px-3 py-2.5 text-xs font-semibold text-gray-500 uppercase w-16">IGV incl.</th>
                  <th className="text-left px-3 py-2.5 text-xs font-semibold text-gray-500 uppercase w-32">Desc.</th>
                  <th className="text-right px-3 py-2.5 text-xs font-semibold text-gray-500 uppercase w-[110px]">Total</th>
                  <th className="w-20" />
                </tr>
              </thead>
              <tbody>
                {items.map((it, idx) => {
                  const { total } = getItemTotals(it, idx)
                  const modifierLines = it.modifiers_json
                    ? formatModifierLines(parseStoredModifiers(it.modifiers_json), { skipVariantsIn: it.description })
                    : []
                  const missingPrice = !(Number(it.unit_price) > 0)
                  // Solo restringe líneas de catálogo — una línea manual (sin product_id) nunca
                  // tuvo precio de catálogo que proteger, validateAuthorizedPrices no la valida.
                  const priceLocked = it.product_id != null && !canEditPrice
                  const stockNote = itemStockNote(idx)
                  return (
                    <tr
                      key={`${saleItemMergeKey(it)}-${idx}`}
                      className={clsx(
                        'border-b hover:bg-gray-50/50',
                        missingPrice || stockNote ? 'border-red-100 bg-red-50/60' : 'border-gray-50',
                      )}
                    >
                      <td className="px-4 py-2.5">
                        <span
                          className="text-gray-800 inline-block align-middle truncate max-w-[380px]"
                          title={it.description || undefined}
                        >
                          {it.description || '—'}
                        </span>
                        {missingPrice && (
                          <span className="flex items-center gap-1 text-[11px] font-semibold text-red-600 mt-0.5">
                            <AlertTriangle size={11} /> Sin precio de venta
                          </span>
                        )}
                        {stockNote && (
                          <span className="flex items-center gap-1 text-[11px] font-semibold text-red-600 mt-0.5">
                            <AlertTriangle size={11} className="shrink-0" /> {stockNote}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => openItemNoteModal(idx)}
                          className={`ml-1.5 inline-flex h-6 w-6 items-center justify-center rounded-md align-middle border transition-colors ${
                            it.item_note
                              ? 'border-sky-300 bg-sky-500 text-white hover:bg-sky-600'
                              : 'border-sky-200 bg-sky-50 text-sky-600 hover:bg-sky-100'
                          }`}
                          title={it.item_note ? `Nota: ${it.item_note}` : 'Agregar nota a esta línea'}
                          aria-label={it.item_note ? 'Editar nota de la línea' : 'Agregar nota a la línea'}
                        >
                          <StickyNote size={13} />
                        </button>
                        {modifierLines.map((mLine) => (
                          <span key={mLine} className="block text-[11px] text-[rgb(var(--p700))] mt-0.5">
                            {mLine}
                          </span>
                        ))}
                        {it.item_note ? (
                          <span className="block text-[11px] text-gray-500 italic mt-0.5">Nota: {it.item_note}</span>
                        ) : null}
                        {it.serials?.length ? (
                          <span className="block text-[11px] text-gray-500 font-mono mt-0.5">
                            Serie: {it.serials.join(', ')}
                          </span>
                        ) : null}
                      </td>
                      {/* Los códigos internos son cadenas largas sin espacios: en una tabla
                          table-fixed se desbordaban encima de la columna Unid. */}
                      <td className="px-2 py-2.5 overflow-hidden">
                        <span
                          className="font-mono text-gray-600 block truncate"
                          title={it.code || undefined}
                        >
                          {it.code || '—'}
                        </span>
                      </td>
                      <td className="px-2 py-2.5">
                        <span className="text-gray-700 block truncate">{it.unit}</span>
                      </td>
                      <td className="px-2 py-2.5">
                        <UnitQuantityInput
                          value={it.quantity}
                          unit={it.unit}
                          onChange={(v) => updateItem(idx, 'quantity', v)}
                          allowDecimalsOverride={it.sale_unit_id != null ? it.sale_unit_allow_fraction : undefined}
                        />
                      </td>
                      <td className="px-2 py-2.5">
                        <MoneyAmountInput
                          className={clsx(
                            'w-full max-w-[5.5rem] rounded-lg px-2 py-1 text-sm border',
                            priceLocked && 'cursor-default bg-stone-50 opacity-70',
                            missingPrice ? 'border-red-400 bg-red-50 text-red-700' : 'border-gray-200',
                          )}
                          value={it.unit_price}
                          onChange={(v) => updateItem(idx, 'unit_price', Math.max(0, v))}
                          clearOnFocus
                          emptyWhenZero
                          fullPrecision
                          readOnly={priceLocked}
                          title={priceLocked ? 'No tienes permiso para cambiar el precio' : undefined}
                        />
                      </td>
                      <td className="px-4 py-2.5">
                        <span className="text-gray-700">
                          {stripAffectationCodePrefix(
                            IGV_AFFECTATION_OPTIONS.find(o => o.code === it.igv_affectation_type)?.label ?? it.igv_affectation_type,
                          )}
                        </span>
                      </td>
                      <td className="px-4 py-2.5">
                        <span className="text-gray-700">{it.price_includes_igv ? 'Sí' : 'No'}</span>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex overflow-hidden rounded-lg border border-gray-200 bg-white max-w-[6.5rem]">
                          <button
                            type="button"
                            className={`w-7 shrink-0 border-r border-gray-200 text-[10px] font-bold text-white ${
                              (it.line_discount_mode ?? 'amount') === 'percent' ? 'bg-[rgb(var(--p600))]' : 'bg-gray-500'
                            }`}
                            onClick={() =>
                              updateItem(idx, 'line_discount_mode', (it.line_discount_mode ?? 'amount') === 'percent' ? 'amount' : 'percent')
                            }
                          >
                            {(it.line_discount_mode ?? 'amount') === 'percent' ? '%' : moneySym}
                          </button>
                          <input
                            type="number"
                            min={0}
                            max={(it.line_discount_mode ?? 'amount') === 'percent' ? 100 : undefined}
                            step={(it.line_discount_mode ?? 'amount') === 'percent' ? 1 : 0.01}
                            className="min-w-0 flex-1 bg-transparent px-1.5 py-1 text-xs text-gray-800 focus:outline-none w-12"
                            value={it.line_discount_value || ''}
                            onChange={(e) => {
                              const n = Math.max(0, Number(e.target.value) || 0)
                              updateItem(
                                idx,
                                'line_discount_value',
                                (it.line_discount_mode ?? 'amount') === 'percent' ? Math.min(100, n) : n,
                              )
                            }}
                            placeholder="0"
                          />
                        </div>
                      </td>
                      <td className="px-3 py-2.5 font-medium text-gray-700 text-right tabular-nums whitespace-nowrap">
                        {fmt(total)}
                        {lineBaseIsZero(idx) && (
                          <span className="block text-[10px] font-semibold text-red-600" title="SUNAT rechaza una línea sin base. Baje el descuento o regístrelo como bonificación.">
                            0.00 sin IGV
                          </span>
                        )}
                      </td>
                      <td className="px-2 py-2.5">
                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => setEditItemIdx(idx)}
                            title="Editar producto"
                            aria-label="Editar producto"
                            className="p-1.5 text-amber-500 hover:text-amber-600 hover:bg-amber-50 rounded-lg"
                          >
                            <Pencil size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeItem(idx)}
                            title="Quitar del carrito"
                            aria-label="Quitar del carrito"
                            className="p-1.5 text-red-400 hover:text-red-600 hover:bg-red-50 rounded-lg"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            {items.length === 0 && (
              <div className="text-center py-10 text-gray-400 text-sm">
                Sin ítems. Use <strong>Agregar producto</strong> o <strong>Producto manual</strong>.
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-5 gap-4 mt-4">
            {isQuotation && (
              <div className="md:col-span-3 min-w-0 border border-gray-200 rounded-xl p-4 space-y-3 bg-white">
                <div>
                  <p className="text-xs font-semibold text-gray-600 uppercase tracking-wide">
                    Método de pago (referencia)
                  </p>
                  <p className="text-[11px] text-gray-500 mt-0.5">
                    Cómo piensa pagar el cliente. Es solo una referencia: no registra ningún cobro ni afecta la
                    caja ni los saldos.
                  </p>
                </div>
                {refPayments.length === 0 && (
                  <p className="text-xs text-gray-400">Sin método de pago indicado.</p>
                )}
                {refPayments.map((p, idx) => (
                  <div key={idx} className="flex flex-wrap gap-2 items-center" data-testid="ref-payment-row">
                    <PaymentMethodSelect
                      methods={directPaymentMethods}
                      value={p.method}
                      onChange={(code) =>
                        setRefPayments((prev) => prev.map((x, i) => (i === idx ? { ...x, method: code } : x)))
                      }
                      className="relative flex-1 min-w-[8rem]"
                    />
                    <input
                      type="text"
                      placeholder="Detalle (opc.)"
                      title="Ej. cuenta, banco o nota sobre el pago"
                      className="flex-1 min-w-[7rem] border border-gray-200 rounded-xl px-3 py-2 text-sm bg-white"
                      value={p.reference}
                      onChange={(e) =>
                        setRefPayments((prev) => prev.map((x, i) => (i === idx ? { ...x, reference: e.target.value } : x)))
                      }
                    />
                    <input
                      type="number"
                      min={0}
                      step={0.01}
                      placeholder="Monto (opc.)"
                      className="w-28 border border-gray-200 rounded-xl px-3 py-2 text-sm tabular-nums bg-white shrink-0"
                      value={p.amount}
                      onChange={(e) =>
                        setRefPayments((prev) => prev.map((x, i) => (i === idx ? { ...x, amount: e.target.value } : x)))
                      }
                    />
                    <button
                      type="button"
                      onClick={() => setRefPayments((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-red-500 hover:text-red-700 p-1 shrink-0"
                      aria-label="Quitar método de pago"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
                {refPayments.length < 6 && (
                  <button
                    type="button"
                    onClick={() =>
                      setRefPayments((prev) => [
                        ...prev,
                        { method: directPaymentMethods[0]?.code ?? 'cash', amount: '', reference: '' },
                      ])
                    }
                    className="text-xs text-[rgb(var(--p600))] hover:underline"
                  >
                    + Agregar método de pago
                  </button>
                )}
              </div>
            )}
            {!isQuotation && (
              <div className="md:col-span-3 min-w-0 border border-gray-200 rounded-xl p-4 space-y-3 bg-white">
                <p className="text-xs font-semibold text-gray-600 uppercase tracking-wide">
                  {isDetraccion && detractionPreview.applicable
                    ? 'Pagos directos'
                    : paymentConditionCode === 'credit'
                      ? 'Anticipo / pagos parciales'
                      : 'Métodos de pago'}
                </p>
                {payments.map((p, idx) => (
                  <div key={idx} className="flex flex-wrap gap-2 items-center">
                    <PaymentMethodSelect
                      methods={directPaymentMethods}
                      value={p.method}
onChange={(code) =>
                        setPayments((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, method: code, destination_account_id: '' } : x)),
                        )
                      }
                      className="relative flex-1 min-w-[8rem]"
                    />
                    <PaymentDestinationSelect
                      method={findOperationalPaymentMethod(paymentMethods, p.method)}
                      accounts={bankAccounts}
                      value={p.destination_account_id ?? ''}
                      onChange={(v) =>
                        setPayments((prev) => prev.map((x, i) => (i === idx ? { ...x, destination_account_id: v } : x)))
                      }
                    />
                    <input
                      type="text"
                      placeholder="Referencia (opc.)"
                      title="N° transferencia, depósito, voucher…"
                      className="flex-1 min-w-[7rem] border border-gray-200 rounded-xl px-3 py-2 text-sm bg-white"
                      value={p.reference}
                      onChange={(e) =>
                        setPayments((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, reference: e.target.value } : x)),
                        )
                      }
                    />
                    <input
                      type="number"
                      min={0}
                      step={0.01}
                      placeholder="Monto"
                      className="w-24 border border-gray-200 rounded-xl px-3 py-2 text-sm tabular-nums bg-white shrink-0"
                      value={p.amount}
                      onChange={(e) =>
                        setPayments((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, amount: e.target.value } : x)),
                        )
                      }
                    />
                    {payments.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setPayments((prev) => prev.filter((_, i) => i !== idx))}
                        className="text-red-500 hover:text-red-700 p-1 shrink-0"
                        aria-label="Quitar pago"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() =>
                    setPayments((prev) => [
                      ...prev,
                      { method: directPaymentMethods[0]?.code ?? 'cash', amount: '', reference: '' },
                    ])
                  }
                  className="text-xs text-[rgb(var(--p600))] hover:underline"
                >
                  + Agregar pago
                </button>
                <div className="rounded-xl border border-gray-200 bg-gray-50/80 px-3 py-2.5 space-y-1.5">
                  {prepaymentCoversAll && (
                    <p className="text-[11px] text-emerald-800 bg-emerald-50 border border-emerald-100 rounded-lg px-2.5 py-2">
                      Cubierto por anticipos. No requiere pago adicional del cliente.
                    </p>
                  )}
                  <div className="flex justify-between text-xs text-gray-600">
                    <span>Monto a pagar</span>
                    <span className="font-semibold text-gray-800 tabular-nums">{fmt(directPayableTarget)}</span>
                  </div>
                  <div className="flex justify-between text-xs text-gray-600">
                    <span>Suma de pagos</span>
                    <span className="font-semibold text-gray-800 tabular-nums">{fmt(paymentsTotalPaid)}</span>
                  </div>
                  {paymentChange > 0.009 && (
                    <div className="flex justify-between items-center rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2 text-amber-900">
                      <span className="text-xs font-bold uppercase tracking-wide">Vuelto</span>
                      <span className="text-sm font-bold tabular-nums">{fmt(paymentChange)}</span>
                    </div>
                  )}
                  {paymentConditionCode === 'cash' &&
                    paymentsTotalPaid > 0 &&
                    paymentsTotalPaid < directPayableTarget - 0.01 && (
                    <p className="text-[11px] text-red-600">
                      Falta {fmt(Math.max(0, directPayableTarget - paymentsTotalPaid))}
                    </p>
                  )}
                  {blockedOverpay > 0 && (
                    <p className="text-[11px] text-red-600 bg-red-50 border border-red-100 rounded-lg px-2.5 py-2">
                      Los métodos electrónicos no admiten vuelto — reduce el monto en {fmt(blockedOverpay)} o
                      agrega ese excedente como efectivo.
                    </p>
                  )}
                  {paymentConditionCode === 'credit' && creditAmount > 0.009 && (
                    <p className="text-[11px] text-[rgb(var(--p700))]">
                      Anticipo {fmt(paymentsTotalPaid)} · Saldo a crédito {fmt(creditAmount)}
                    </p>
                  )}
                </div>
                {isDetraccion && detractionPreview.applicable && !selfDetraction && (
                  <div className="flex flex-wrap gap-2 items-center rounded-xl bg-amber-50 border border-amber-100 px-3 py-2">
                    <span className="flex-1 min-w-[7rem] text-sm text-amber-900 font-medium">
                      {DETRACCION_PAYMENT_METHOD_NAME}
                    </span>
                    <span className="text-sm tabular-nums text-amber-900 font-semibold">
                      {fmt(detractionPreview.detractionAmount)}
                    </span>
                    <span className="text-[10px] uppercase tracking-wide text-amber-700/80 w-full">
                      Registro automático · sin impacto en caja
                    </span>
                  </div>
                )}
                {isNotaVenta && (
                  <div className="pt-2 border-t border-gray-100">
                    <SaleTermsConditionsControl
                      checked={fiscalForm.show_terms_conditions}
                      onCheckedChange={handleShowTermsPreferenceChange}
                      termsText={companyConfig?.terms_and_conditions ?? ''}
                      onTermsSaved={(terms) =>
                        setCompanyConfig((c) => (c ? { ...c, terms_and_conditions: terms } : c))
                      }
                      disabled={saving}
                    />
                  </div>
                )}
              </div>
            )}

            {isQuotation && (
              <div className="md:col-span-3 min-w-0 border border-gray-200 rounded-xl p-4 bg-white">
                <p className="text-xs font-semibold text-gray-600 uppercase tracking-wide mb-3">
                  Opciones del documento
                </p>
                <SaleTermsConditionsControl
                  checked={fiscalForm.show_terms_conditions}
                  onCheckedChange={handleShowTermsPreferenceChange}
                  termsText={companyConfig?.terms_and_conditions ?? ''}
                  onTermsSaved={(terms) =>
                    setCompanyConfig((c) => (c ? { ...c, terms_and_conditions: terms } : c))
                  }
                  disabled={saving}
                />
              </div>
            )}

            <div
              className={`min-w-0 border border-gray-200 rounded-xl p-4 space-y-4 bg-gray-50/40 ${
                isQuotation ? 'md:col-span-2 md:col-start-4' : 'md:col-span-2'
              }`}
            >
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Descuento</label>
                <div className="flex overflow-hidden rounded-xl border border-gray-200 bg-white">
                  <button
                    type="button"
                    className={`w-9 shrink-0 border-r border-gray-200 text-xs font-bold text-white ${
                      discountMode === 'percent' ? 'bg-[rgb(var(--p600))]' : 'bg-gray-500'
                    }`}
                    onClick={() => setDiscountMode((m) => (m === 'percent' ? 'amount' : 'percent'))}
                  >
                    {discountMode === 'percent' ? '%' : moneySym}
                  </button>
                  <input
                    type="number"
                    min={0}
                    max={discountMode === 'percent' ? 100 : undefined}
                    step={discountMode === 'percent' ? 1 : 0.01}
                    className="min-w-0 flex-1 bg-transparent px-2.5 py-2 text-sm text-gray-800 focus:outline-none"
                    value={discountValue || ''}
                    onChange={(e) => {
                      const n = Math.max(0, Number(e.target.value) || 0)
                      setDiscountValue(discountMode === 'percent' ? Math.min(100, n) : n)
                    }}
                    placeholder={discountMode === 'percent' ? '0' : '0.00'}
                  />
                </div>
              </div>

              <div className="space-y-2 text-sm">
                {(lineDiscountTotal > 0 || checkoutDiscountAmount > 0) ? (
                  <>
                    <div className="flex justify-between text-gray-600 uppercase text-xs tracking-wide">
                      <span>Subtotal</span>
                      <span className="tabular-nums">{fmt(subtotalGlobal)}</span>
                    </div>
                    {lineDiscountTotal > 0 && (
                      <div className="flex justify-between text-amber-800 text-xs">
                        <span>Desc. por línea</span>
                        <span className="tabular-nums">− {fmt(lineDiscountShown)}</span>
                      </div>
                    )}
                    {checkoutDiscountAmount > 0 && (
                      <div className="flex justify-between text-amber-800 text-xs">
                        <span>Desc. global</span>
                        <span className="tabular-nums">− {fmt(checkoutDiscountShown)}</span>
                      </div>
                    )}
                    {totalsByAfectacion.exonerado.total > 0 && (
                      <div className="flex justify-between text-gray-600 text-xs">
                        <span>Op. exonerada</span>
                        <span>{fmt(totalsByAfectacion.exonerado.subtotal)}</span>
                      </div>
                    )}
                    {totalsByAfectacion.inafecto.total > 0 && (
                      <div className="flex justify-between text-gray-600 text-xs">
                        <span>Op. inafecta</span>
                        <span>{fmt(totalsByAfectacion.inafecto.subtotal)}</span>
                      </div>
                    )}
                    {totalsByAfectacion.exportacion.total > 0 && (
                      <div className="flex justify-between text-gray-600 text-xs">
                        <span>Op. exportación</span>
                        <span className="tabular-nums">{fmt(totalsByAfectacion.exportacion.subtotal)}</span>
                      </div>
                    )}
                    {taxGlobal > 0.000001 && (
                      <div className="flex justify-between text-gray-600 uppercase text-xs tracking-wide">
                        <span>IGV</span>
                        <span className="tabular-nums">{fmt(taxGlobal)}</span>
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    {totalsByAfectacion.gravado.total > 0 && (
                      <>
                        <div className="flex justify-between text-gray-600 uppercase text-xs tracking-wide">
                          <span>Op. gravada</span>
                          <span className="tabular-nums">{fmt(totalsByAfectacion.gravado.subtotal)}</span>
                        </div>
                        <div className="flex justify-between text-gray-600 uppercase text-xs tracking-wide">
                          <span>IGV</span>
                          <span className="tabular-nums">{fmt(totalsByAfectacion.gravado.taxAmount)}</span>
                        </div>
                      </>
                    )}
                    {totalsByAfectacion.exonerado.total > 0 && (
                      <div className="flex justify-between text-gray-600 text-xs">
                        <span>Op. exonerada</span>
                        <span>{fmt(totalsByAfectacion.exonerado.total)}</span>
                      </div>
                    )}
                    {totalsByAfectacion.inafecto.total > 0 && (
                      <div className="flex justify-between text-gray-600 text-xs">
                        <span>Op. inafecta</span>
                        <span>{fmt(totalsByAfectacion.inafecto.total)}</span>
                      </div>
                    )}
                    {totalsByAfectacion.exportacion.total > 0 && (
                      <div className="flex justify-between text-gray-600 text-xs">
                        <span>Op. exportación</span>
                        <span className="tabular-nums">{fmt(totalsByAfectacion.exportacion.total)}</span>
                      </div>
                    )}
                    {totalsByAfectacion.gravado.total === 0 &&
                      totalsByAfectacion.exonerado.total === 0 &&
                      totalsByAfectacion.inafecto.total === 0 &&
                      totalsByAfectacion.exportacion.total === 0 &&
                      items.length > 0 && (
                      <>
                        <div className="flex justify-between text-gray-600 uppercase text-xs tracking-wide">
                          <span>Subtotal</span>
                          <span className="tabular-nums">{fmt(subtotalGlobal)}</span>
                        </div>
                        {taxGlobal > 0 && (
                          <div className="flex justify-between text-gray-600 uppercase text-xs tracking-wide">
                            <span>IGV</span>
                            <span className="tabular-nums">{fmt(taxGlobal)}</span>
                          </div>
                        )}
                      </>
                    )}
                  </>
                )}
                {serviceChargeAvailable && (
                  <label className="flex items-start gap-2 text-xs text-gray-700 pt-1 cursor-pointer">
                    <input
                      type="checkbox"
                      className="mt-0.5 rounded"
                      checked={applyServiceCharge}
                      disabled={saving}
                      onChange={(e) => setApplyServiceCharge(e.target.checked)}
                    />
                    <span>
                      {serviceChargeLabel(serviceChargeRate)}
                      <span className="block text-[11px] text-gray-400">Sin IGV; corresponde a los trabajadores.</span>
                    </span>
                  </label>
                )}
                {serviceChargeValue > 0 && (
                  <div className="flex justify-between text-gray-600 text-xs">
                    <span>{serviceChargeLabel(serviceChargeRate)}</span>
                    <span className="tabular-nums">{fmt(serviceChargeValue)}</span>
                  </div>
                )}
                <div className="flex justify-between items-baseline font-bold text-gray-900 text-sm pt-2 mt-1 border-t border-gray-200">
                  <span className="uppercase text-xs tracking-wide">
                    {isPrepaymentDeduct && prepaymentDeductionTotal > 0
                      ? 'Total venta'
                      : serviceChargeValue > 0
                        ? 'Total a pagar'
                        : 'Total comprobante'}
                  </span>
                  <span className="tabular-nums text-base">
                    {fmt(isPrepaymentDeduct && prepaymentDeductionTotal > 0 ? totalGlobal : payableWithCharge)}
                  </span>
                </div>
                {!isNotaVenta && isPrepaymentDeduct && prepaymentDeductionTotal > 0 && (
                  <>
                    <div className="flex justify-between text-sky-800 text-xs">
                      <span>Anticipos deducidos</span>
                      <span className="tabular-nums">− {fmt(prepaymentDeductionTotal)}</span>
                    </div>
                    <div className="flex justify-between font-semibold text-emerald-800 text-sm">
                      <span>Total a pagar</span>
                      <span className="tabular-nums">{fmt(prepaymentPayableTotal)}</span>
                    </div>
                  </>
                )}
                {!isNotaVenta && fiscalForm.has_igv_retention && !isDetraccion && retentionPreview.applicable && (
                  <>
                    <div className="flex justify-between text-amber-800 text-xs">
                      <span>Retención IGV (3%)</span>
                      <span className="tabular-nums">{fmt(retentionPreview.retentionAmount)}</span>
                    </div>
                    <div className="flex justify-between font-semibold text-emerald-800 text-sm">
                      <span>Neto a cobrar</span>
                      <span className="tabular-nums">{fmt(retentionPreview.netCollectible)}</span>
                    </div>
                  </>
                )}
                {!isNotaVenta && isPrepaymentEmit && (
                  <PrepaymentEmitSummary
                    emit={isPrepaymentEmit}
                    config={prepaymentConfig}
                    affectationGroup={prepaymentAffectationGroup}
                    total={checkoutTotal}
                    formatMoney={fmt}
                  />
                )}
                {!isNotaVenta && isDetraccion && detractionPreview.applicable && (
                  <>
                    <div className="flex justify-between text-gray-700 text-xs pt-1">
                      <span>Total factura</span>
                      <span className="tabular-nums">{fmt(totalGlobal)}</span>
                    </div>
                    <div className="flex justify-between text-amber-800 text-xs">
                      <span>Detracción BN ({detractionPreview.ratePercent}%)</span>
                      <span className="tabular-nums">{fmt(detractionPreview.detractionAmount)}</span>
                    </div>
                    <div className="flex justify-between font-semibold text-emerald-800 text-sm border-b border-emerald-100 pb-2 mb-1">
                      <span>{selfDetraction ? 'Total a cobrar al cliente (autodetracción)' : 'Neto cobrable (pagos directos)'}</span>
                      <span className="tabular-nums">{fmt(detractionCollectible)}</span>
                    </div>
                  </>
                )}
              </div>
            </div>

            {!isQuotation && (
              <div className="md:col-span-5">
                <SalePaymentConditionSection
                  conditionCode={paymentConditionCode}
                  onConditionChange={handlePaymentConditionChange}
                  creditMode={creditMode}
                  onCreditModeChange={setCreditMode}
                  installmentCount={installmentCount}
                  onInstallmentCountChange={setInstallmentCount}
                  installments={creditInstallments}
                  onInstallmentsChange={rows => {
                    setCreditInstallments(rows)
                    if (creditMode === 'single' && rows[0]?.due_date) {
                      setCreditFirstDueDate(rows[0].due_date)
                    }
                  }}
                  creditAmount={creditAmount}
                  firstDueDate={creditFirstDueDate}
                  onFirstDueDateChange={setCreditFirstDueDate}
                  moneySym={moneySym}
                  fmt={fmt}
                  payableAmount={directPayableTarget}
                  disableCredit={prepaymentCoversAll}
                  issueDate={form.issue_date}
                />
              </div>
            )}
          </div>
        </section>

        <div className="grid grid-cols-1 gap-2 pt-4 border-t border-gray-100 sm:grid-cols-3 md:flex md:flex-row md:justify-end">
          <button
            type="button"
            onClick={() => navigate(isQuotation ? '/quotations' : '/sales')}
            className="order-3 sm:order-1 md:order-none w-full md:w-auto inline-flex items-center justify-center px-3 md:px-5 py-2.5 border border-gray-200 rounded-xl text-sm text-gray-600 hover:bg-gray-50 md:min-w-[7.5rem]"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => void handleSalePreview()}
            disabled={previewLoading || saving || items.length === 0}
            className="order-2 w-full md:w-auto inline-flex items-center justify-center gap-2 px-3 md:px-5 py-2.5 rounded-xl border border-amber-300 bg-amber-50 text-sm font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50 md:min-w-[9rem]"
          >
            {previewLoading ? <Loader2 size={16} className="animate-spin" /> : null}
            Previsualizar
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={
              saving || items.length === 0 || (!isQuotation && !cashSession) || creditInvalid || blockedOverpay > 0
            }
            className="order-1 sm:order-3 md:order-none w-full md:w-auto inline-flex items-center justify-center px-3 md:px-6 py-2.5 bg-[rgb(var(--p600))] text-white rounded-xl text-sm font-medium disabled:opacity-50 md:min-w-[9rem]"
          >
            {saving
              ? 'Guardando...'
              : isQuotation
                ? editingQuotationId
                  ? 'Actualizar cotización'
                  : 'Guardar cotización'
                : isNotaVenta
                  ? 'Registrar nota de venta'
                  : 'Generar'}
          </button>
        </div>
      </div>

      <AddProductForm
        open={showAddForm}
        hidden={showProductPicker || showQuickProduct || productToConfigure != null || comboToConfigure != null}
        selection={
          formPick
            ? {
                key: formPick.key,
                name: formPick.item.description,
                detail: [
                  ...(formPick.item.modifiers_json
                    ? formatModifierLines(parseStoredModifiers(formPick.item.modifiers_json), { skipVariantsIn: formPick.item.description })
                    : []),
                  formPick.item.pack_label,
                  formPick.item.serials?.length ? `Serie: ${formPick.item.serials.join(', ')}` : '',
                ].filter(Boolean).join(' · '),
                unit: formPick.item.unit,
                allowDecimals: saleItemAllowsDecimals(formPick.item),
                fixedQuantity: Boolean(formPick.item.serials?.length),
                unit_price: toDocPrice(formPick.item.unit_price),
                igv_affectation_type: formPick.item.igv_affectation_type,
                price_includes_igv: formPick.item.price_includes_igv,
                item_note: formPick.item.item_note,
                configurable: Boolean(
                  formPick.item.modifiers_json || formPick.item.combo_json || formPick.item.sale_unit_id != null ||
                  formPick.item.serials?.length || saleUnitsCacheRef.current.get(formPick.product.id),
                ),
              }
            : null
        }
        branchId={activeBranchId}
        currency={form.currency}
        taxRate={taxRate}
        taxConfig={taxConfig}
        canEditPrice={canEditPrice}
        formatCatalogPrice={(pen) => fmt(toDocPrice(pen))}
        isExport={isExportOp}
        affectationOptions={IGV_AFFECTATION_OPTIONS}
        isGravado={isGravadoAfectacion}
        noteMaxLength={ITEM_NOTE_MAX_LENGTH}
        onPickProduct={(p) => void addProductToItems(p, 'form')}
        onReconfigure={() => formPick && void addProductToItems(formPick.product, 'form')}
        onClearSelection={() => setFormPick(null)}
        onShowList={() => setShowProductPicker(true)}
        onNewProduct={() => setShowQuickProduct(true)}
        onAdd={addFromForm}
        onClose={() => setShowAddForm(false)}
      />

      <QuickProductCreateModal
        open={showQuickProduct}
        onClose={() => setShowQuickProduct(false)}
        onCreated={(p) => {
          setShowQuickProduct(false)
          void addProductToItems(p, 'form')
        }}
      />

      <Modal
        open={showProductPicker}
        onClose={() => setShowProductPicker(false)}
        contentClassName="max-w-4xl"
        closeOnBackdropClick={false}
      >
        <ProductPickerModal
          variant="sale"
          currency={form.currency}
          exchangeRate={parsedExchangeRate}
          // «Ver lista» es el camino rápido: «Agregar» entra directo al detalle con su precio y cantidad 1
          // (se pueden agregar varios seguidos). El formulario es para quien quiere fijar cantidad/precio.
          onAdd={(p) => void addProductToItems(p, 'detail')}
          enforceStock={blockStock}
          visible={showProductPicker}
          onClose={() => setShowProductPicker(false)}
          addedProductIds={cartProductIds}
          lastAddedProductId={pickerLastAddedProductId}
        />
      </Modal>

      <ProductConfigureModal
        product={productToConfigure}
        branchId={activeBranchId}
        stock={{
          availability: stock.map,
          lines: items.map(formStockLine),
          usedSerials: items.flatMap((it) => it.serials ?? []),
          block: blockStock,
          canViewStock,
        }}
        stacked
        enableSaleUnits
        onClose={() => setProductToConfigure(null)}
        onConfirm={handleSaleConfigureConfirm}
      />

      <ComboConfigureModal
        product={comboToConfigure}
        stock={{ branchId: activeBranchId, lines: items.map(formStockLine), block: blockStock, canViewStock }}
        onClose={() => setComboToConfigure(null)}
        onConfirm={(line) => {
          deliverSaleItem(line.product, catalogLineToSaleItem(line))
          setComboToConfigure(null)
        }}
      />

      <Modal open={itemNoteIdx != null} onClose={closeItemNoteModal} contentClassName="max-w-md">
        <div className="space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="font-bold text-gray-800 text-lg">Nota del producto</h3>
              <p className="text-xs text-gray-500 mt-0.5 truncate">
                {itemNoteIdx != null ? items[itemNoteIdx]?.description : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={closeItemNoteModal}
              className="p-1.5 hover:bg-gray-100 rounded-lg shrink-0"
              aria-label="Cerrar"
            >
              <X size={18} />
            </button>
          </div>

          <div>
            <textarea
              className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm resize-none"
              rows={3}
              maxLength={ITEM_NOTE_MAX_LENGTH}
              placeholder='Ej. "segundo uso", "sin caja", "color negro"'
              value={itemNoteDraft}
              onChange={(e) => setItemNoteDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  saveItemNote()
                }
              }}
              autoFocus
            />
            <div className="flex items-center justify-between gap-2 mt-1">
              <p className="text-[11px] text-gray-500">
                Se guarda solo en este documento. No modifica el producto del catálogo.
              </p>
              <span className="text-[11px] text-gray-400 shrink-0 tabular-nums">
                {itemNoteDraft.length}/{ITEM_NOTE_MAX_LENGTH}
              </span>
            </div>
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={closeItemNoteModal}
              className="flex-1 py-2.5 border border-gray-200 rounded-xl text-sm text-gray-600 hover:bg-gray-50"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={saveItemNote}
              className="flex-1 py-2.5 rounded-xl bg-[rgb(var(--p600))] text-white text-sm font-medium hover:opacity-90"
            >
              Guardar nota
            </button>
          </div>
        </div>
      </Modal>

      <Modal
        open={showManualItemModal}
        onClose={() => setShowManualItemModal(false)}
        contentClassName="max-w-lg"
        closeOnBackdropClick={false}
      >
        <ManualItemModal
          open={showManualItemModal}
          currency={form.currency}
          taxRate={taxRate}
          taxConfig={taxConfig}
          onAdd={addManualItem}
          onClose={() => setShowManualItemModal(false)}
        />
      </Modal>

      <Modal
        open={editItemIdx != null}
        onClose={() => setEditItemIdx(null)}
        contentClassName="max-w-lg"
        closeOnBackdropClick={false}
      >
        <EditItemModal
          item={editItemIdx != null ? items[editItemIdx] ?? null : null}
          currency={form.currency}
          taxRate={taxRate}
          taxConfig={taxConfig}
          canEditPrice={canEditPrice}
          maxQuantity={editItemIdx != null ? maxItemQuantity(editItemIdx) : null}
          canViewStock={canViewStock}
          onSave={applyItemEdit}
          onClose={() => setEditItemIdx(null)}
        />
      </Modal>

      <QuickContactCreateModal
        open={addClientOpen}
        onClose={() => {
          setAddClientOpen(false)
          setNewClientQuery('')
        }}
        defaultDocType={
          /^\d{11}$/.test(newClientQuery.trim())
            ? '6'
            : /^\d{8}$/.test(newClientQuery.trim())
              ? '1'
              : '6'
        }
        defaultDocNumber={/^\d{8}$|^\d{11}$/.test(newClientQuery.trim()) ? newClientQuery.trim() : undefined}
        defaultBusinessName={
          newClientQuery.trim() && !/^\d{8}$|^\d{11}$/.test(newClientQuery.trim())
            ? newClientQuery.trim()
            : undefined
        }
        onCreated={(contact) => {
          setCustomers((prev) => [...prev, contact])
          setForm((f) => ({ ...f, contact_id: contact.id }))
          setNewClientQuery('')
        }}
      />

      <TenantCompanyEditModal
        open={companyEditOpen}
        onClose={() => setCompanyEditOpen(false)}
        company={companyConfig}
        branch={branchIdentity}
        onSaved={(patch) =>
          setCompanyConfig((prev) => (prev ? { ...prev, ...patch } : ({ ...patch } as CompanyConfig)))
        }
      />

      <SaleReceiptPreviewModal
        open={previewModalOpen}
        onClose={() => {
          setPreviewModalOpen(false)
          setPreviewPrintData(null)
        }}
        printData={previewPrintData}
        mode={mode}
      />

      <ReceiptPrintModal
        open={receiptModalOpen}
        onClose={goToNewDocument}
        onNewDocument={goToNewDocument}
        onGoToList={goToDocumentList}
        newDocumentLabel={
          isQuotation ? 'Nueva cotización' : isNotaVenta ? 'Nueva nota de venta' : 'Nuevo comprobante'
        }
        goToListLabel="Ir a la lista"
        printData={printData}
        saleId={!isQuotation ? lastSale?.id : undefined}
        quotationId={isQuotation ? lastSale?.id : undefined}
        defaultEmail={selectedContact?.email ?? printData?.client?.email ?? ''}
        saleNumber={lastSale?.number}
        total={lastSale?.total}
        documentKind={isQuotation ? 'quotation' : 'sale'}
      />

      <BarcodeScannerModal
        open={barcodeScan.cameraScannerOpen}
        onClose={barcodeScan.closeScanner}
        onScan={barcodeScan.handleBarcodeScan}
        busy={barcodeScan.scanProcessing}
        title="Escanear producto"
        subtitle="Apunta al código de barras"
        footerHint="El producto se agregará al comprobante al detectar el código"
      />
    </div>
  )
}

function isGravadoAfectacion(code: string): boolean {
  return getAfectacionGroup(code) === 'gravado'
}

function ManualItemModal({
  open,
  currency,
  taxRate,
  taxConfig,
  onAdd,
  onClose,
}: {
  open: boolean
  currency: string
  taxRate: number
  taxConfig: { taxRate: number; igvRegime?: string; taxBenefitZone?: boolean }
  onAdd: (draft: ManualItemDraft) => void
  onClose: () => void
}) {
  const [draft, setDraft] = useState<ManualItemDraft>({ ...INITIAL_MANUAL_ITEM_DRAFT })

  useEffect(() => {
    if (open) setDraft({ ...INITIAL_MANUAL_ITEM_DRAFT })
  }, [open])

  const setField = <K extends keyof ManualItemDraft>(key: K, value: ManualItemDraft[K]) => {
    setDraft(prev => ({ ...prev, [key]: value }))
  }

  const preview = calcItemWithSubtotalDiscount(
    draft.unit_price,
    draft.quantity,
    0,
    draft.igv_affectation_type,
    draft.price_includes_igv,
    taxRate,
    taxConfig,
  )

  const handleSubmit = () => onAdd(draft)

  return (
    <>
      <div className="flex items-center justify-between">
        <h3 className="font-bold text-gray-800 text-lg">Producto manual</h3>
        <button type="button" onClick={onClose} className="p-1.5 hover:bg-gray-100 rounded-lg">
          <X size={18} />
        </button>
      </div>

      <div className="space-y-3">
        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1">Descripción *</label>
          <input
            className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm"
            value={draft.description}
            onChange={e => setField('description', e.target.value)}
            placeholder="Nombre o detalle del ítem"
            maxLength={ITEM_DESCRIPTION_MAX_LENGTH}
            autoFocus
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Código</label>
            <input
              className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm font-mono"
              value={draft.code}
              onChange={e => setField('code', e.target.value)}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Unidad</label>
            <SearchableSelect
              value={draft.unit}
              onChange={(v) => setField('unit', String(v ?? 'NIU'))}
              options={sunatUnitSelectOptions()}
              searchable
            />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Cantidad</label>
            {/* La divisibilidad sigue a la unidad elegida arriba: Kilos admite 0.5; Unidades no. */}
            <UnitQuantityInput
              value={draft.quantity}
              unit={draft.unit}
              onChange={(v) => setField('quantity', v)}
              className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Precio unitario</label>
            <MoneyAmountInput
              className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm"
              value={draft.unit_price}
              onChange={(v) => setField('unit_price', Math.max(0, v))}
              clearOnFocus
              emptyWhenZero
            />
          </div>
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1">Afectación IGV</label>
          <select
            className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm"
            value={draft.igv_affectation_type}
            onChange={e => {
              const code = e.target.value
              setDraft(prev => ({
                ...prev,
                igv_affectation_type: code,
                price_includes_igv: isGravadoAfectacion(code) ? prev.price_includes_igv : false,
              }))
            }}
          >
            {IGV_AFFECTATION_OPTIONS.map(o => (
              <option key={o.code} value={o.code}>{o.label}</option>
            ))}
          </select>
        </div>
        {isGravadoAfectacion(draft.igv_affectation_type) ? (
          <label className="inline-flex items-center gap-2 text-sm text-gray-700">
            <input
              type="checkbox"
              checked={draft.price_includes_igv}
              onChange={e => setField('price_includes_igv', e.target.checked)}
              className="h-4 w-4 accent-[rgb(var(--p600))]"
            />
            Precio incluye IGV
          </label>
        ) : (
          <p className="text-xs text-gray-500">Esta afectación no aplica IGV al total.</p>
        )}
        <div className="flex justify-between text-sm text-gray-600 pt-1 border-t border-gray-100">
          <span>Total estimado</span>
          <span className="font-semibold text-gray-900 tabular-nums">{formatSaleMoney(preview.total, currency)}</span>
        </div>
      </div>

      <div className="flex gap-2 pt-2">
        <button
          type="button"
          onClick={onClose}
          className="flex-1 py-2.5 border border-gray-200 rounded-xl text-sm text-gray-600 hover:bg-gray-50"
        >
          Cancelar
        </button>
        <button
          type="button"
          onClick={handleSubmit}
          className="flex-1 py-2.5 bg-[rgb(var(--p600))] text-white rounded-xl text-sm font-medium hover:opacity-90"
        >
          Agregar
        </button>
      </div>
    </>
  )
}

type EditItemDraft = {
  description: string
  code: string
  unit: string
  quantity: number
  unit_price: number
  igv_affectation_type: string
  price_includes_igv: boolean
}

/**
 * Edición de una línea ya agregada al carrito (icono de lápiz). Permite corregir datos que no
 * se pueden cambiar en la fila (descripción, unidad, afectación, IGV incluido) además de
 * cantidad y precio. No toca modificadores, combo, descuento de línea ni nota.
 */
function EditItemModal({
  item,
  currency,
  taxRate,
  taxConfig,
  canEditPrice,
  maxQuantity: maxStockQuantity,
  canViewStock,
  onSave,
  onClose,
}: {
  /** Tope de stock de esta línea; null = sin tope. */
  maxQuantity: number | null
  canViewStock: boolean
  item: SaleFormItem | null
  currency: string
  taxRate: number
  taxConfig: { taxRate: number; igvRegime?: string; taxBenefitZone?: boolean }
  /** sales.override_price del usuario. Solo restringe líneas de catálogo (item.product_id != null)
   * — una línea manual nunca tuvo precio de catálogo que proteger, ver validateAuthorizedPrices. */
  canEditPrice: boolean
  onSave: (patch: Partial<SaleFormItem>) => void
  onClose: () => void
}) {
  const priceLocked = item?.product_id != null && !canEditPrice
  const [draft, setDraft] = useState<EditItemDraft | null>(null)

  // Al cerrar (item=null) se limpia el borrador; así reabrir la MISMA línea vuelve a leer sus
  // valores actuales (null→item es un cambio de referencia y el efecto se re-dispara) y no
  // arrastra ediciones que se cancelaron.
  useEffect(() => {
    if (!item) {
      setDraft(null)
      return
    }
    setDraft({
      description: item.description,
      code: item.code,
      unit: item.unit,
      quantity: item.quantity,
      unit_price: item.unit_price,
      igv_affectation_type: item.igv_affectation_type,
      price_includes_igv: item.price_includes_igv,
    })
  }, [item])

  if (!draft) return null

  const setField = <K extends keyof EditItemDraft>(key: K, value: EditItemDraft[K]) => {
    setDraft(prev => (prev ? { ...prev, [key]: value } : prev))
  }

  const preview = calcItemWithSubtotalDiscount(
    draft.unit_price,
    draft.quantity,
    0,
    draft.igv_affectation_type,
    draft.price_includes_igv,
    taxRate,
    taxConfig,
  )

  const handleSubmit = () => {
    if (draft.description.trim() === '') {
      toast.error('La descripción no puede quedar vacía')
      return
    }
    if (draft.quantity <= 0) {
      toast.error('La cantidad debe ser mayor a 0')
      return
    }
    // Subir la cantidad por encima del stock no se guarda; bajarla siempre se puede.
    const quantity = normalizeQuantityForUnit(draft.quantity, draft.unit)
    if (item && maxStockQuantity != null && quantity > item.quantity && quantity > maxStockQuantity + 0.0005) {
      toast.error(stockLimitMessage(item.description, maxStockQuantity, canViewStock))
      return
    }
    onSave({
      description: draft.description.trim(),
      code: draft.code.trim(),
      unit: draft.unit,
      // Si cambió la unidad después de la cantidad, se re-ajusta a su divisibilidad.
      quantity,
      unit_price: Math.max(0, draft.unit_price),
      igv_affectation_type: draft.igv_affectation_type,
      price_includes_igv: draft.price_includes_igv,
    })
  }

  return (
    <>
      <div className="flex items-center justify-between">
        <h3 className="font-bold text-gray-800 text-lg">Editar producto</h3>
        <button type="button" onClick={onClose} className="p-1.5 hover:bg-gray-100 rounded-lg">
          <X size={18} />
        </button>
      </div>

      <div className="space-y-3">
        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1">Descripción *</label>
          <input
            className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm"
            value={draft.description}
            onChange={e => setField('description', e.target.value)}
            placeholder="Nombre o detalle del ítem"
            maxLength={ITEM_DESCRIPTION_MAX_LENGTH}
            autoFocus
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Código</label>
            <input
              className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm font-mono"
              value={draft.code}
              onChange={e => setField('code', e.target.value)}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Unidad</label>
            <SearchableSelect
              value={draft.unit}
              onChange={(v) => setField('unit', String(v ?? 'NIU'))}
              options={sunatUnitSelectOptions()}
              searchable
            />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Cantidad</label>
            <UnitQuantityInput
              value={draft.quantity}
              unit={draft.unit}
              onChange={(v) => setField('quantity', v)}
              className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Precio unitario</label>
            <MoneyAmountInput
              className={clsx(
                'w-full border border-gray-200 rounded-xl px-3 py-2 text-sm',
                priceLocked && 'cursor-default bg-stone-50 opacity-70',
              )}
              value={draft.unit_price}
              onChange={(v) => setField('unit_price', Math.max(0, v))}
              clearOnFocus
              emptyWhenZero
              readOnly={priceLocked}
              title={priceLocked ? 'No tienes permiso para cambiar el precio' : undefined}
            />
          </div>
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1">Afectación IGV</label>
          <select
            className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm"
            value={draft.igv_affectation_type}
            onChange={e => {
              const code = e.target.value
              setDraft(prev => (prev ? {
                ...prev,
                igv_affectation_type: code,
                price_includes_igv: isGravadoAfectacion(code) ? prev.price_includes_igv : false,
              } : prev))
            }}
          >
            {IGV_AFFECTATION_OPTIONS.map(o => (
              <option key={o.code} value={o.code}>{o.label}</option>
            ))}
          </select>
        </div>
        {isGravadoAfectacion(draft.igv_affectation_type) ? (
          <label className="inline-flex items-center gap-2 text-sm text-gray-700">
            <input
              type="checkbox"
              checked={draft.price_includes_igv}
              onChange={e => setField('price_includes_igv', e.target.checked)}
              className="h-4 w-4 accent-[rgb(var(--p600))]"
            />
            Precio incluye IGV
          </label>
        ) : (
          <p className="text-xs text-gray-500">Esta afectación no aplica IGV al total.</p>
        )}
        <div className="flex justify-between text-sm text-gray-600 pt-1 border-t border-gray-100">
          <span>Total estimado</span>
          <span className="font-semibold text-gray-900 tabular-nums">{formatSaleMoney(preview.total, currency)}</span>
        </div>
      </div>

      <div className="flex gap-2 pt-2">
        <button
          type="button"
          onClick={onClose}
          className="flex-1 py-2.5 border border-gray-200 rounded-xl text-sm text-gray-600 hover:bg-gray-50"
        >
          Cancelar
        </button>
        <button
          type="button"
          onClick={handleSubmit}
          className="flex-1 py-2.5 bg-[rgb(var(--p600))] text-white rounded-xl text-sm font-medium hover:opacity-90"
        >
          Guardar
        </button>
      </div>
    </>
  )
}
