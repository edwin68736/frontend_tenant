import { useEffect, useMemo, useRef, useState } from 'react'
import { useExchangeRate } from '@/hooks/useExchangeRate'
import { saleCurrencySymbol } from '@/utils/formatMoney'
import { useCatalogAccess } from '@/hooks/useCatalogAccess'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { purchaseOrdersService } from '@/services/purchaseOrders.service'
import { toast } from 'sonner'
import { cashbankService, type PaymentMethodRecord } from '@/services/cashbank.service'
import { filterOperationalPaymentMethods } from '@/utils/operationalPaymentMethods'
import { Plus, Trash2, ArrowLeft, X, UserPlus, PackagePlus, Loader2 } from 'lucide-react'
import {
  purchasesService,
  type PurchaseItem,
  type CreatePurchaseInput,
} from '@/services/purchases.service'
import { contactsService, type Contact } from '@/services/contacts.service'
import { productsService, type Product, type ProductSaleUnit } from '@/services/products.service'
import RequireModule from '@/components/ui/RequireModule'
import { Modal } from '@/components/ui/Modal'
import { UnitQuantityInput } from '@/components/ui/UnitQuantityInput'
import { PurchaseSaleUnitSelector } from '@/components/purchases/PurchaseSaleUnitSelector'
import { SupplyBadge } from '@/components/products/SupplyBadge'
import { ProductPickerModal } from '@/components/sales/ProductPickerModal'
import { formatTipoDocIdentidadDisplay } from '@/constants/sunat'
import { useBranch } from '@/contexts/BranchContext'
import { resolveSaleUnitNames, saleLineUnitLabel } from '@/utils/saleUnitNames'
import { buildPurchasePdfInput, purchasePaymentLabel, type PurchasePdfInput } from '@/utils/purchasePdf'
import { PurchasePreviewModal } from '@/components/purchases/PurchasePreviewModal'
import { ContactAddressPicker } from '@/components/contacts/ContactAddressPicker'
import { SearchableSelect } from '@/components/SearchableSelect'
import { QuickContactCreateModal } from '@/components/contacts/QuickContactCreateModal'
import { QuickProductCreateModal } from '@/components/products/QuickProductCreateModal'
import { getTodayPeru } from '@/utils/datesPeru'
import { companyService, type SunatConfig } from '@/services/company.service'
import { useBranchCheckoutSeries } from '@/contexts/BranchCheckoutSeriesContext'
import { buildTaxConfigFromSunat } from '@/constants/tax'
import { calcItem } from '@/utils/taxCalc'
import { usePendingWork } from '@/lib/branchScope/pendingWork'
import { formatNumber } from '@/utils/formatNumber'

const DOC_TYPES = ['FACTURA', 'BOLETA', 'NOTA DE CRÉDITO', 'TICKET']

const PRESENTATIONS_PRICE_NOTE = 'Se actualizará el precio de venta de la presentación elegida.'

/**
 * Extiende PurchaseItem con un campo SOLO DE UI (Fase 7H) — no forma parte del contrato con el
 * backend, se descarta al construir el payload de POST /purchases (ver handleSave). Vive acá y no
 * en purchases.service.ts porque ese archivo es alcance de la Fase 7H.6, todavía no autorizada.
 */
type PurchaseLineItem = PurchaseItem & {
  /** allow_fraction de la SaleUnit elegida en esta línea (PurchaseSaleUnitSelector). Permite que
   *  UnitQuantityInput sepa si admite decimales sin volver a pedir la lista de SaleUnits al
   *  backend. undefined = sin SaleUnit elegida (comportamiento legacy intacto). */
  sale_unit_allow_fraction?: boolean
  /** Solo UI: la línea es un insumo (no tiene precio de venta que actualizar). Se descarta al guardar. */
  is_supply?: boolean
}

function buildPurchaseLine(
  p: Product,
  opts?: {
    isNewlyCreated?: boolean
    hasPresentations?: boolean
    priceIncludesIgv?: boolean
    presentations?: { id: number; name: string; sale_price: number }[]
  },
): PurchaseLineItem {
  const options = opts?.presentations ?? []
  // Con una sola presentación se elige sola; con varias el usuario debe escoger.
  const only = options.length === 1 ? options[0] : undefined
  return {
    product_id: p.id,
    code: p.code ?? '',
    description: only ? `${p.name} - ${only.name}` : p.name,
    base_name: p.name,
    presentation_options: options.length > 0 ? options : undefined,
    presentation_id: only?.id,
    unit: p.unit ?? 'NIU',
    quantity: p.manage_series ? 0 : 1,
    unit_cost: p.purchase_price ?? 0,
    igv_affectation_type: p.igv_affectation_type ?? '10',
    // El criterio es de la compra completa, no del catálogo: manda el check del formulario.
    price_includes_igv: opts?.priceIncludesIgv ?? false,
    manage_series: p.manage_series ?? false,
    serials: [],
    current_sale_price: only ? only.sale_price : (p.sale_price ?? 0),
    has_presentations: opts?.hasPresentations ?? false,
    is_newly_created: opts?.isNewlyCreated ?? false,
    is_supply: p.is_supply === true,
    update_sale_price: false,
    new_sale_price: only ? only.sale_price : (p.sale_price ?? 0),
  }
}

export default function PurchaseRegisterPage() {
  return (
    <RequireModule moduleKey="purchases">
      <PurchaseRegisterContent />
    </RequireModule>
  )
}

function PurchaseRegisterContent() {
  const navigate = useNavigate()
  // Orden de compra de origen (?order=ID): precarga proveedor, criterio de IGV y detalle; 1 orden → 1 compra.
  const [searchParams] = useSearchParams()
  const orderParam = Number(searchParams.get('order')) || null
  const [orderNumber, setOrderNumber] = useState<string | null>(null)
  const [suppliers, setSuppliers] = useState<Contact[]>([])
  const [loadingSuppliers, setLoadingSuppliers] = useState(true)
  const [showProductPicker, setShowProductPicker] = useState(false)
  const [addQuickProductOpen, setAddQuickProductOpen] = useState(false)
  // Crear un producto es catálogo global (products.manage_global): sin él no se ofrece el alta rápida.
  const { canCreateGlobal: canCreateProduct } = useCatalogAccess()
  const [form, setForm] = useState<Partial<CreatePurchaseInput>>({
    doc_type: 'FACTURA',
    currency: 'PEN',
    issue_date: getTodayPeru(),
  })
  const [items, setItems] = useState<PurchaseLineItem[]>([])
  usePendingWork('compra en edición', items.length > 0)
  const [saving, setSaving] = useState(false)
  /**
   * El documento va dentro del label a propósito: SearchableSelect filtra por label, así que permite buscar al
   * proveedor tecleando su RUC/DNI (igual que el selector de clientes en ventas).
   */
  const supplierOptions = useMemo(
    () =>
      suppliers.map(s => {
        const doc = formatTipoDocIdentidadDisplay(s.doc_type, s.doc_number)
        return { value: s.id, label: `${s.business_name}${doc ? ` — ${doc}` : ''}` }
      }),
    [suppliers],
  )
  const [addSupplierOpen, setAddSupplierOpen] = useState(false)
  /** Texto tecleado en el buscador de proveedor cuando se pulsa «Agregar»: precarga el RUC/DNI o el nombre en el alta rápida. */
  const [newSupplierQuery, setNewSupplierQuery] = useState('')
  const [seriesModalItemIdx, setSeriesModalItemIdx] = useState<number | null>(null)
  const [seriesModalText, setSeriesModalText] = useState('')
  /**
   * Criterio global: el costo unitario tecleado ya incluye IGV. Arranca en false, que es
   * el comportamiento histórico (el IGV se suma encima del costo).
   */
  const [priceIncludesIgv, setPriceIncludesIgv] = useState(false)

  // Moneda del documento (PEN/USD) y TC venta (criterio del sistema anterior), por fecha de emisión y editable.
  // El documento, su pago y la cuenta por pagar quedan en la moneda elegida; inventario y costos se llevan en soles
  // (costo × TC) en el backend.
  const currency: 'PEN' | 'USD' = form.currency === 'USD' ? 'USD' : 'PEN'
  const sym = saleCurrencySymbol(currency)
  // Métodos de pago del catálogo que sirven para PAGOS (los de solo cobros no se ofrecen en una compra).
  const [purchaseMethods, setPurchaseMethods] = useState<PaymentMethodRecord[]>([])
  useEffect(() => {
    cashbankService.listPaymentMethods().then(m => setPurchaseMethods(filterOperationalPaymentMethods(Array.isArray(m) ? m : [], 'expense'))).catch(() => setPurchaseMethods([]))
  }, [])
  // Pago mixto: líneas método + monto (+ referencia). Se activa con la opción «Pago mixto» del método de pago.
  const [mixedPayments, setMixedPayments] = useState<{ method: string; amount: string; reference: string }[]>([])
  const isMixed = mixedPayments.length > 0
  const [rate, setRate] = useState('')
  const [rateTouched, setRateTouched] = useState(false)
  const rateNum = parseFloat(rate.replace(',', '.'))
  const { exchangeRate: autoRate, loading: rateLoading, error: rateError } = useExchangeRate(form.issue_date ?? '', {
    enabled: currency === 'USD',
  })
  useEffect(() => {
    if (currency === 'USD' && autoRate && !rateTouched) setRate(autoRate)
  }, [autoRate, currency, rateTouched])
  // Al cambiar de moneda se reconvierten los costos ya tecleados (PEN→USD divide, USD→PEN multiplica), como el
  // sistema anterior; si el TC aún no llega, la conversión queda pendiente hasta que llegue.
  const [pendingFrom, setPendingFrom] = useState<'PEN' | 'USD' | null>(null)
  const changeCurrency = (c: 'PEN' | 'USD') => {
    if (c === currency) return
    setForm(f => ({ ...f, currency: c }))
    setRateTouched(false)
    setPendingFrom(currency)
  }
  const itemsRef = useRef(items)
  itemsRef.current = items
  useEffect(() => {
    if (!pendingFrom) return
    if (itemsRef.current.length === 0) return setPendingFrom(null)
    if (!(rateNum > 0)) return
    const factor = pendingFrom === 'PEN' ? 1 / rateNum : rateNum
    // A soles se redondea a centavos; a dólares se conservan 4 decimales (el costo de catálogo en soles no cae en centavos exactos).
    const scale = pendingFrom === 'USD' ? 100 : 10000
    setItems(prev => prev.map(it => ({ ...it, unit_cost: Math.round(it.unit_cost * factor * scale) / scale })))
    setPendingFrom(null)
  }, [pendingFrom, rateNum])
  /** Costo de catálogo (en soles) llevado a la moneda del documento. */
  const toDocCost = (penCost: number) => (currency === 'USD' && rateNum > 0 ? Math.round((penCost / rateNum) * 10000) / 10000 : penCost)

  // Tasa real del tenant (18% o 10.5% Ley 31659) para que el total en pantalla
  // coincida con el que calcula el backend.
  const { sunat: cachedSunat } = useBranchCheckoutSeries()
  const [sunat, setSunat] = useState<SunatConfig | null>(null)
  useEffect(() => {
    if (cachedSunat) {
      setSunat(cachedSunat)
      return
    }
    companyService.getSunat().then(setSunat).catch(() => {
      // sin config SUNAT se usa el fallback de buildTaxConfigFromSunat (18%)
    })
  }, [cachedSunat])
  const taxConfig = buildTaxConfigFromSunat(cachedSunat ?? sunat ?? undefined)

  useEffect(() => {
    setLoadingSuppliers(true)
    contactsService
      .list('', 'supplier')
      .then(s => setSuppliers(Array.isArray(s) ? s : []))
      .catch(() => toast.error('Error al cargar proveedores'))
      .finally(() => setLoadingSuppliers(false))
  }, [])

  useEffect(() => {
    if (!orderParam) return
    let cancelled = false
    purchaseOrdersService
      .get(orderParam)
      .then(async ({ order, items: orderItems, supplierAddress }) => {
        if (cancelled) return
        if (order.status === 'received' || order.status === 'cancelled') {
          toast.error('La orden ya fue recibida o está anulada')
          return
        }
        // La compra hereda la moneda de la orden (debe coincidir); el TC arranca con el de la orden y se actualiza al de
        // la fecha del comprobante si hay uno disponible.
        if (order.currency === 'USD') {
          setForm(f => ({ ...f, currency: 'USD' }))
          if (order.exchange_rate) setRate(String(order.exchange_rate))
        }
        // manage_series/presentaciones no viajan en la orden: se consultan por producto.
        const lines: PurchaseLineItem[] = await Promise.all(
          orderItems.map(async oi => {
            let manageSeries = false
            let isSupply = false
            let presentations: { id: number; name: string; sale_price: number }[] = []
            if (oi.product_id) {
              try {
                const detail = await productsService.get(oi.product_id)
                manageSeries = detail.data.manage_series === true
                isSupply = detail.data.is_supply === true
                presentations = (detail.presentations ?? [])
                  .filter(pr => pr.id && pr.name.trim() && (pr as { active?: boolean }).active !== false)
                  .map(pr => ({ id: pr.id as number, name: pr.name.trim(), sale_price: Number(pr.sale_price) || 0 }))
              } catch {
                // si falla, la línea queda sin series/presentación y el usuario las completa
              }
            }
            return {
              product_id: oi.product_id as number,
              code: oi.code,
              description: oi.description,
              unit: oi.unit,
              quantity: manageSeries ? 0 : oi.quantity,
              unit_cost: oi.unit_cost,
              igv_affectation_type: oi.igv_affectation_type,
              price_includes_igv: oi.price_includes_igv,
              sale_unit_id: oi.sale_unit_id ?? undefined,
              presentation_id: oi.presentation_id ?? undefined,
              presentation_options: presentations.length > 0 && !oi.presentation_id ? presentations : undefined,
              manage_series: manageSeries,
              serials: [],
              is_supply: isSupply,
              update_sale_price: false,
            }
          }),
        )
        if (cancelled) return
        setForm(f => ({ ...f, contact_id: order.contact_id ?? undefined, contact_address_id: supplierAddress?.contact_address_id ?? undefined, notes: order.notes || f.notes }))
        setPriceIncludesIgv(order.price_includes_igv)
        setItems(lines)
        setOrderNumber(order.number)
      })
      .catch(() => toast.error('No se pudo cargar la orden de compra'))
    return () => {
      cancelled = true
    }
  }, [orderParam, navigate])

  const addProductToItems = async (p: Product, opts?: { isNewlyCreated?: boolean }) => {
    let hasPresentations = false
    let presentations: { id: number; name: string; sale_price: number }[] = []
    if (!opts?.isNewlyCreated) {
      // ProductPicker usa GET /api/products (ProductListItem), que no incluye presentaciones.
      try {
        const detail = await productsService.get(p.id)
        presentations = (detail.presentations ?? [])
          .filter(pr => pr.id && pr.name.trim() && (pr as { active?: boolean }).active !== false)
          .map(pr => ({ id: pr.id as number, name: pr.name.trim(), sale_price: Number(pr.sale_price) || 0 }))
        hasPresentations = p.has_variants === true || presentations.length > 0
      } catch {
        // continuar sin advertencia de presentaciones
      }
    }
    const line = buildPurchaseLine(p, {
      isNewlyCreated: opts?.isNewlyCreated,
      hasPresentations,
      presentations,
      priceIncludesIgv,
    })
    line.unit_cost = toDocCost(line.unit_cost)
    setItems(i => {
      // Un producto con presentaciones permite varias líneas (una por presentación): no se fusionan.
      const existing = presentations.length > 0 ? undefined : i.find(it => it.product_id === p.id)
      if (existing) {
        if (p.manage_series) return i
        return i.map(it => (it.product_id === p.id ? { ...it, quantity: it.quantity + 1 } : it))
      }
      return [...i, line]
    })
    toast.success(`"${p.name}" agregado al detalle`)
  }

  const openQuickProduct = () => {
    setShowProductPicker(false)
    setAddQuickProductOpen(true)
  }

  const toggleUpdateSalePrice = (idx: number, checked: boolean) => {
    setItems(prev =>
      prev.map((it, i) => {
        if (i !== idx) return it
        return {
          ...it,
          update_sale_price: checked,
          new_sale_price: checked ? (it.new_sale_price ?? it.current_sale_price ?? 0) : it.new_sale_price,
        }
      }),
    )
  }

  const updateItem = (idx: number, field: keyof PurchaseLineItem, val: unknown) =>
    setItems(prev => prev.map((it, i) => (i !== idx ? it : { ...it, [field]: val })))

  /** Presentación elegida en una línea: ajusta descripción y precio de venta de referencia. */
  const handlePresentationChange = (idx: number, presentationId: number | null) => {
    setItems(prev =>
      prev.map((it, i) => {
        if (i !== idx) return it
        const pres = it.presentation_options?.find(o => o.id === presentationId)
        const base = it.base_name ?? it.description
        return {
          ...it,
          presentation_id: pres?.id,
          description: pres ? `${base} - ${pres.name}` : base,
          current_sale_price: pres ? pres.sale_price : it.current_sale_price,
          new_sale_price: pres ? pres.sale_price : it.new_sale_price,
        }
      }),
    )
  }

  /**
   * SaleUnit elegida/quitada para una línea (Fase 7H) — cambia sale_unit_id (contrato real) y
   * sale_unit_allow_fraction (solo UI, para UnitQuantityInput) juntos, en un solo commit de
   * estado. NO convierte cantidad ni costo: la línea sigue guardando quantity/unit_cost
   * COMERCIALES tal cual los tecleó el usuario — la conversión a base es exclusiva del backend.
   */
  const handleSaleUnitChange = (idx: number, saleUnitId: number | null, saleUnit: ProductSaleUnit | null) => {
    setItems(prev =>
      prev.map((it, i) =>
        i !== idx
          ? it
          : { ...it, sale_unit_id: saleUnitId ?? undefined, sale_unit_allow_fraction: saleUnit?.allow_fraction },
      ),
    )
  }

  const openSeriesModal = (idx: number) => {
    const it = items[idx]
    setSeriesModalText((it.serials ?? []).join('\n'))
    setSeriesModalItemIdx(idx)
  }

  const saveSeriesModal = () => {
    if (seriesModalItemIdx == null) return
    const lines = seriesModalText.split(/\r?\n/).map(s => s.trim()).filter(Boolean)
    setItems(prev =>
      prev.map((it, i) => {
        if (i !== seriesModalItemIdx) return it
        return { ...it, serials: lines, quantity: lines.length }
      }),
    )
    setSeriesModalItemIdx(null)
    setSeriesModalText('')
  }

  const closeSeriesModal = () => {
    setSeriesModalItemIdx(null)
    setSeriesModalText('')
  }

  const removeItem = (idx: number) => setItems(i => i.filter((_, k) => k !== idx))

  // Mismo motor que el backend (pkg/tax.CalcItem): respeta la afectación SUNAT, la tasa
  // del tenant y si el costo ya trae IGV. Antes usaba 0.18 fijo e ignoraba ambas cosas,
  // por lo que el total mostrado no coincidía con el que se guardaba.
  const totals = items.reduce(
    (acc, it) => {
      const r = calcItem(
        it.unit_cost,
        it.quantity,
        0,
        it.igv_affectation_type ?? '10',
        it.price_includes_igv ?? false,
        taxConfig.taxRate,
        taxConfig,
      )
      return {
        subtotal: acc.subtotal + r.subtotal,
        igv: acc.igv + r.taxAmount,
        total: acc.total + r.total,
      }
    },
    { subtotal: 0, igv: 0, total: 0 },
  )
  const { subtotal, igv, total } = totals

  /** Importe de la línea tal como se cobra (el que ve el usuario en la fila). */
  const lineTotal = (it: PurchaseItem) =>
    calcItem(
      it.unit_cost,
      it.quantity,
      0,
      it.igv_affectation_type ?? '10',
      it.price_includes_igv ?? false,
      taxConfig.taxRate,
      taxConfig,
    ).total

  const { activeBranchId } = useBranch()
  const [previewBusy, setPreviewBusy] = useState(false)
  const [previewInput, setPreviewInput] = useState<PurchasePdfInput | null>(null)

  /**
   * Vista previa del PDF con lo digitado en el formulario (modal con Ticket / A4, como en ventas), sin registrar nada.
   * Acepta datos incompletos (serie, número o proveedor aún vacíos) y marca el documento como «VISTA PREVIA».
   */
  const previewPurchase = async () => {
    if (items.length === 0) {
      toast.error('Agregue al menos un producto para previsualizar')
      return
    }
    setPreviewBusy(true)
    try {
      const supplier = suppliers.find(s => s.id === form.contact_id)
      const upfront = isMixed
        ? mixedPayments.filter(l => l.method && Number(l.amount) > 0).map(l => ({ method: l.method, amount: Number(l.amount) }))
        : undefined
      const detail = {
        purchase: {
          id: 0,
          doc_type: form.doc_type ?? '',
          series: (form.series ?? '').trim(),
          number: (form.number ?? '').trim(),
          issue_date: form.issue_date ?? '',
          contact_id: form.contact_id || undefined,
          supplier_name: supplier?.business_name,
          subtotal,
          tax_amount: igv,
          total,
          currency,
          exchange_rate: currency === 'USD' && rateNum > 0 ? rateNum : null,
          status: 'received',
          payment_method: isMixed ? undefined : form.payment_method,
          payments_upfront: upfront,
          branch_id: activeBranchId ?? undefined,
          notes: form.notes,
        },
        items,
      }
      const names = await resolveSaleUnitNames(items).catch(() => new Map())
      const input = await buildPurchasePdfInput(
        detail,
        purchasePaymentLabel(detail.purchase.payment_method, upfront),
        item => (item.sale_unit_id ? saleLineUnitLabel(item, names) : null),
        { preview: true },
      )
      setPreviewInput(input)
    } catch {
      toast.error('No se pudo generar la vista previa')
    } finally {
      setPreviewBusy(false)
    }
  }

  const handleSave = async () => {
    if (!form.contact_id || items.length === 0) {
      toast.error('Proveedor e ítems son requeridos')
      return
    }
    const series = (form.series ?? '').trim()
    const number = (form.number ?? '').trim()
    if (!series || !number) {
      toast.error('Serie y número del documento son requeridos')
      return
    }
    for (const it of items.filter(i => i.manage_series)) {
      const serials = (it.serials ?? []).filter(Boolean)
      if (serials.length === 0) {
        toast.error(`Producto "${it.description}": agregue al menos un número de serie`)
        return
      }
    }
    for (const it of items) {
      if (it.presentation_options?.length && !it.presentation_id) {
        toast.error(`"${it.base_name ?? it.description}": seleccione una presentación`)
        return
      }
    }
    for (const it of items) {
      if (it.update_sale_price && (it.new_sale_price == null || it.new_sale_price < 0)) {
        toast.error(`"${it.description}": ingrese un precio de venta válido`)
        return
      }
    }
    if (currency === 'USD' && !(rateNum > 0)) {
      toast.error('Ingrese el tipo de cambio para compras en dólares')
      return
    }
    if (isMixed) {
      const lines = mixedPayments.filter(l => l.method && Number(l.amount) > 0)
      if (lines.length < 2) {
        toast.error('El pago mixto necesita al menos dos métodos con monto')
        return
      }
      const paid = lines.reduce((s, l) => s + Number(l.amount), 0)
      if (Math.abs(paid - total) > 0.01) {
        toast.error(`Los pagos suman ${formatNumber(paid)} y el total de la compra es ${formatNumber(total)}: deben coincidir`)
        return
      }
      const noRef = lines.find(l => purchaseMethods.find(pm => pm.code === l.method)?.requires_reference && !l.reference.trim())
      if (noRef) {
        toast.error(`El método «${purchaseMethods.find(pm => pm.code === noRef.method)?.name}» exige el N° de operación o referencia`)
        return
      }
    }
    setSaving(true)
    try {
      const payloadItems = items.map(
        ({
          manage_series: _ms,
          current_sale_price: _cs,
          has_presentations: _hp,
          is_newly_created: _nc,
          sale_unit_allow_fraction: _suaf,
          is_supply: _is,
          presentation_options: _po,
          base_name: _bn,
          update_sale_price,
          new_sale_price,
          ...rest
        }) => ({
          ...rest,
          serials: rest.serials ?? [],
          update_sale_price: update_sale_price === true,
          new_sale_price: update_sale_price ? (new_sale_price ?? 0) : 0,
        }),
      )
      await purchasesService.create({
        ...form,
        payment_method: isMixed ? undefined : form.payment_method,
        payments: isMixed
          ? mixedPayments
              .filter(l => l.method && Number(l.amount) > 0)
              .map(l => ({ method: l.method, amount: Number(l.amount), reference: l.reference.trim() || undefined }))
          : undefined,
        series,
        number,
        price_includes_igv: priceIncludesIgv,
        currency,
        exchange_rate: currency === 'USD' ? rateNum : undefined,
        purchase_order_id: orderNumber ? (orderParam ?? undefined) : undefined,
        items: payloadItems,
      } as CreatePurchaseInput)
      toast.success('Compra registrada')
      navigate('/purchases', { state: { created: true } })
    } catch (e: unknown) {
      const err = e as { response?: { data?: { error?: string } } }
      toast.error(err.response?.data?.error ?? 'Error al registrar compra')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="cascade-cards space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/purchases"
          className="inline-flex items-center gap-1.5 text-sm text-gray-600 hover:text-[rgb(var(--p600))]"
        >
          <ArrowLeft size={16} /> Volver al listado
        </Link>
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-4 md:p-6 space-y-5">
        <header className="pb-4 border-b border-gray-100">
          <h2 className="text-lg font-bold text-gray-800">Nueva compra</h2>
          <p className="text-sm text-gray-500 mt-0.5">
            Registre el comprobante del proveedor y el detalle de productos recibidos
          </p>
          {orderNumber && (
            <p className="text-sm text-blue-700 mt-1">
              Generada desde la orden de compra <strong className="font-mono">{orderNumber}</strong>. Ingrese serie y número del comprobante del proveedor.
            </p>
          )}
        </header>

        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div className="sm:col-span-2 lg:col-span-1">
            <label className="block text-xs font-medium text-gray-600 mb-1">Proveedor *</label>
            <div className="flex gap-2 items-stretch">
              <div className="flex-1 min-w-0">
                <SearchableSelect
                  className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm bg-white text-left flex items-center justify-between gap-2 min-h-[42px]"
                  value={form.contact_id ?? ''}
                  disabled={loadingSuppliers}
                  onChange={v => setForm(f => ({ ...f, contact_id: v == null || String(v) === '' ? undefined : Number(v) }))}
                  options={supplierOptions}
                  placeholder="Seleccionar proveedor..."
                  searchable
                  searchPlaceholder="Buscar por nombre o RUC/DNI..."
                  allowClear
                  onCreateNew={q => {
                    setNewSupplierQuery(q)
                    setAddSupplierOpen(true)
                  }}
                  createNewLabel={q => `Agregar proveedor "${q}"`}
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  setNewSupplierQuery('')
                  setAddSupplierOpen(true)
                }}
                className="shrink-0 inline-flex items-center justify-center rounded-xl border border-gray-200 px-3 py-2 text-[rgb(var(--p600))] hover:bg-[rgb(var(--p50))] min-h-[42px]"
                title="Nuevo proveedor"
                aria-label="Nuevo proveedor"
              >
                <UserPlus size={18} />
              </button>
            </div>
            {suppliers.length === 0 && !loadingSuppliers && (
              <p className="text-xs text-amber-700 mt-1">
                No hay proveedores registrados. Use el botón + para crear uno aquí.
              </p>
            )}
            <ContactAddressPicker
              contactId={form.contact_id}
              value={form.contact_address_id ?? null}
              onChange={id => setForm(f => ({ ...f, contact_address_id: id ?? undefined }))}
              label="Dirección del proveedor"
              className="mt-2"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Tipo documento</label>
            <select
              className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm"
              value={form.doc_type ?? ''}
              onChange={e => setForm(f => ({ ...f, doc_type: e.target.value }))}
            >
              {DOC_TYPES.map(d => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Serie *</label>
            <input
              className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm font-mono"
              placeholder="Ej. F001"
              value={form.series ?? ''}
              onChange={e => setForm(f => ({ ...f, series: e.target.value.trim() }))}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">N° comprobante *</label>
            <input
              className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm font-mono"
              value={form.number ?? ''}
              onChange={e => setForm(f => ({ ...f, number: e.target.value }))}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Fecha emisión</label>
            <input
              type="date"
              max={getTodayPeru()}
              className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm"
              value={form.issue_date ?? ''}
              onChange={e => setForm(f => ({ ...f, issue_date: e.target.value }))}
            />
          </div>
          <div className={isMixed ? 'sm:col-span-2' : ''}>
            <label className="block text-xs font-medium text-gray-600 mb-1">Método de pago</label>
            <select
              className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm"
              value={isMixed ? '__mixed' : (form.payment_method ?? '')}
              onChange={e => {
                if (e.target.value === '__mixed') {
                  const first = purchaseMethods.filter(pm => pm.active)[0]?.code ?? 'cash'
                  setMixedPayments([{ method: first, amount: '', reference: '' }, { method: first, amount: '', reference: '' }])
                  setForm(f => ({ ...f, payment_method: undefined }))
                } else {
                  setMixedPayments([])
                  setForm(f => ({ ...f, payment_method: e.target.value || undefined }))
                }
              }}
            >
              <option value="">Crédito (sin pago inmediato)</option>
              {purchaseMethods.length > 0 && <option value="__mixed">Pago mixto (varios métodos)</option>}
              {purchaseMethods.length > 0 ? (
                purchaseMethods.filter(pm => pm.active).map(pm => <option key={pm.id} value={pm.code}>{pm.name}</option>)
              ) : (
                <>
                  <option value="efectivo">Efectivo</option>
                  <option value="yape">Yape</option>
                  <option value="plin">Plin</option>
                  <option value="transferencia">Transferencia</option>
                  <option value="tarjeta">Tarjeta</option>
                </>
              )}
            </select>
            {isMixed && (
              <div className="mt-2 space-y-2 rounded-xl border border-gray-200 p-2">
                {mixedPayments.map((l, idx) => (
                  <div key={idx} className="flex flex-wrap gap-2 items-center">
                    <select
                      className="flex-1 min-w-[7rem] border border-gray-200 rounded-lg px-2 py-1.5 text-sm bg-white"
                      value={l.method}
                      onChange={e => setMixedPayments(prev => prev.map((x, i) => (i === idx ? { ...x, method: e.target.value } : x)))}
                    >
                      {purchaseMethods.filter(pm => pm.active).map(pm => <option key={pm.id} value={pm.code}>{pm.name}</option>)}
                    </select>
                    <input
                      type="number" min={0} step={0.01} placeholder="Monto"
                      className="w-24 border border-gray-200 rounded-lg px-2 py-1.5 text-sm tabular-nums"
                      value={l.amount}
                      onChange={e => setMixedPayments(prev => prev.map((x, i) => (i === idx ? { ...x, amount: e.target.value } : x)))}
                    />
                    <input
                      placeholder="N° operación"
                      className="flex-1 min-w-[6rem] border border-gray-200 rounded-lg px-2 py-1.5 text-sm"
                      value={l.reference}
                      onChange={e => setMixedPayments(prev => prev.map((x, i) => (i === idx ? { ...x, reference: e.target.value } : x)))}
                    />
                    {mixedPayments.length > 2 && (
                      <button type="button" onClick={() => setMixedPayments(prev => prev.filter((_, i) => i !== idx))} className="text-red-500 p-1" aria-label="Quitar pago">
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                ))}
                <div className="flex items-center justify-between text-xs">
                  <button
                    type="button"
                    onClick={() => setMixedPayments(prev => [...prev, { method: prev[0]?.method ?? 'cash', amount: '', reference: '' }])}
                    className="text-[rgb(var(--p600))] hover:underline"
                  >
                    + Agregar método
                  </button>
                  {(() => {
                    const paid = mixedPayments.reduce((s, l) => s + (Number(l.amount) || 0), 0)
                    const diff = Math.round((total - paid) * 100) / 100
                    if (total <= 0) return <span className="text-gray-400">Agregue productos para calcular el total</span>
                    return (
                      <span className={Math.abs(diff) < 0.01 ? 'text-green-700' : 'text-amber-700'}>
                        {Math.abs(diff) < 0.01 ? 'Pagos completos' : diff > 0 ? `Faltan ${sym} ${formatNumber(diff)}` : `Sobran ${sym} ${formatNumber(-diff)}`}
                      </span>
                    )
                  })()}
                </div>
              </div>
            )}
            <p className="text-xs text-gray-400 mt-0.5">
              {isMixed
                ? 'Cada método descuenta de su cuenta asociada; la suma debe ser igual al total de la compra.'
                : form.payment_method
                ? 'El monto se descontará de la cuenta asociada.'
                : 'Se registrará como cuenta por pagar al proveedor (CxP): no se descuenta nada ahora, se paga después desde Cuentas por pagar.'}
            </p>
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Moneda</label>
            <select
              className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm bg-white"
              value={currency}
              disabled={orderNumber != null}
              onChange={e => changeCurrency(e.target.value as 'PEN' | 'USD')}
            >
              <option value="PEN">Soles (PEN)</option>
              <option value="USD">Dólares (USD)</option>
            </select>
            {orderNumber != null && <p className="text-xs text-gray-400 mt-0.5">La moneda la define la orden de compra.</p>}
          </div>
          {currency === 'USD' && (
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Tipo de cambio (venta) *</label>
              <input
                className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm tabular-nums"
                inputMode="decimal"
                value={rate}
                placeholder={rateLoading ? 'Consultando…' : '3.750'}
                onChange={e => {
                  setRate(e.target.value)
                  setRateTouched(true)
                }}
              />
              {rateError && !rate && <p className="text-xs text-amber-700 mt-0.5">{rateError} Ingréselo manualmente.</p>}
              <p className="text-xs text-gray-400 mt-0.5">
                El documento, el pago y la cuenta por pagar quedan en dólares. El costo del inventario se registra en soles al TC.
                {form.payment_method ? ' Elija una cuenta en dólares al pagar.' : ''}
              </p>
            </div>
          )}

          <div className="sm:col-span-2 lg:col-span-3">
            <label
              className={`flex items-start gap-2.5 rounded-xl border p-3 ${
                items.length > 0
                  ? 'border-gray-100 bg-gray-50 cursor-not-allowed'
                  : 'border-gray-200 bg-white cursor-pointer hover:border-[rgb(var(--p300))]'
              }`}
            >
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4 shrink-0 accent-[rgb(var(--p600))]"
                checked={priceIncludesIgv}
                disabled={items.length > 0}
                onChange={e => setPriceIncludesIgv(e.target.checked)}
              />
              <span className="min-w-0">
                <span className="block text-sm font-medium text-gray-800">
                  El costo unitario ya incluye IGV
                </span>
                <span className="block text-xs text-gray-500 mt-0.5">
                  {priceIncludesIgv
                    ? `Se desagregará el IGV del costo que ingrese (ej. ${formatNumber(118)} → valor ${formatNumber(100)} + IGV ${formatNumber(18)}).`
                    : `Se agregará el IGV sobre el costo que ingrese (ej. ${formatNumber(100)} → valor ${formatNumber(100)} + IGV ${formatNumber(18)}).`}
                  {' '}No aplica a ítems exonerados o inafectos.
                </span>
                {items.length > 0 && (
                  <span className="block text-xs text-amber-700 mt-1">
                    No se puede cambiar con productos ya agregados. Vacíe el detalle para modificarlo.
                  </span>
                )}
              </span>
            </label>
          </div>
        </section>

        <section className="border-t border-gray-100 pt-5">
          <div className="flex flex-wrap items-center gap-2 mb-3">
            <button
              type="button"
              onClick={() => setShowProductPicker(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[rgb(var(--p600))] text-white text-sm font-medium hover:opacity-90 shrink-0"
            >
              <Plus size={14} /> Agregar producto
            </button>
            {canCreateProduct && (
              <button
                type="button"
                onClick={openQuickProduct}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-gray-200 text-[rgb(var(--p600))] text-sm font-medium hover:bg-[rgb(var(--p50))] shrink-0"
              >
                <PackagePlus size={14} /> Nuevo producto
              </button>
            )}
            <p className="text-xs text-gray-500 ml-auto">Total de ítems: {items.length}</p>
          </div>

          <div className="overflow-x-auto rounded-xl border border-gray-200">
            <table className="w-full text-sm min-w-[720px] table-fixed">
              <thead className="bg-gray-50 border-b border-gray-100">
                <tr>
                  <th className="text-left px-3 py-2.5 text-xs font-semibold text-gray-500 uppercase w-[34%]">
                    Producto
                  </th>
                  <th className="text-left px-3 py-2.5 text-xs font-semibold text-gray-500 uppercase w-[8%]">
                    Unid.
                  </th>
                  <th className="text-left px-3 py-2.5 text-xs font-semibold text-gray-500 uppercase w-[10%]">
                    Cant.
                  </th>
                  <th className="text-left px-3 py-2.5 text-xs font-semibold text-gray-500 uppercase w-[12%]">
                    Costo unit.
                  </th>
                  {items.some(it => it.manage_series) && (
                    <th className="text-left px-3 py-2.5 text-xs font-semibold text-gray-500 uppercase w-[14%]">
                      Series
                    </th>
                  )}
                  <th className="text-right px-3 py-2.5 text-xs font-semibold text-gray-500 uppercase w-[12%]">
                    Subtotal
                  </th>
                  <th className="w-10" />
                </tr>
              </thead>
              <tbody>
                {items.map((it, idx) => (
                  <tr key={idx} className="border-b border-gray-50 hover:bg-gray-50/50">
                    <td className="px-3 py-2.5">
                      <span className="font-medium text-gray-800">{it.description || '—'}</span>
                      {it.code && (
                        <span className="block text-xs text-gray-400 font-mono">{it.code}</span>
                      )}
                      {it.presentation_options?.length ? (
                        <div className="mt-1.5">
                          <label className="block text-xs text-gray-500 mb-0.5">Presentación *</label>
                          <select
                            className="w-full max-w-[220px] border border-gray-200 rounded-lg px-2 py-1 text-sm"
                            value={it.presentation_id ?? ''}
                            onChange={e => handlePresentationChange(idx, e.target.value ? Number(e.target.value) : null)}
                          >
                            <option value="">Seleccione…</option>
                            {it.presentation_options.map(o => (
                              <option key={o.id} value={o.id}>
                                {o.name} (S/ {formatNumber(o.sale_price)})
                              </option>
                            ))}
                          </select>
                        </div>
                      ) : (
                        <div className="mt-1.5">
                          <PurchaseSaleUnitSelector
                            productId={it.product_id}
                            manageSeries={it.manage_series}
                            value={it.sale_unit_id ?? null}
                            onChange={(saleUnitId, saleUnit) => handleSaleUnitChange(idx, saleUnitId, saleUnit)}
                          />
                        </div>
                      )}
                      {it.is_supply && <div className="mt-1"><SupplyBadge /></div>}
                      {!it.is_newly_created && !it.is_supply && (
                        <div className="mt-2 space-y-1.5">
                          <label className="flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={it.update_sale_price === true}
                              onChange={e => toggleUpdateSalePrice(idx, e.target.checked)}
                              className="rounded border-gray-300 shrink-0"
                            />
                            <span className="text-xs text-gray-600">Actualizar precio de venta</span>
                          </label>
                          {it.update_sale_price && (
                            <div className="pl-0.5 space-y-1">
                              <p className="text-xs text-gray-500">
                                Precio venta actual:{' '}
                                <span className="tabular-nums font-medium text-gray-700">
                                  S/ {formatNumber(it.current_sale_price ?? 0)}
                                </span>
                              </p>
                              <div>
                                <label className="block text-xs text-gray-500 mb-0.5">Nuevo precio venta</label>
                                <input
                                  type="number"
                                  min={0}
                                  step={0.01}
                                  className="w-full max-w-[140px] border border-gray-200 rounded-lg px-2 py-1 text-sm"
                                  value={it.new_sale_price ?? 0}
                                  onChange={e =>
                                    updateItem(
                                      idx,
                                      'new_sale_price',
                                      Math.max(0, Number(e.target.value) || 0),
                                    )
                                  }
                                />
                              </div>
                              {it.presentation_options?.length ? (
                                <p className="text-xs text-gray-500 leading-snug">{PRESENTATIONS_PRICE_NOTE}</p>
                              ) : null}
                            </div>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      <input
                        className="w-full border border-gray-200 rounded-lg px-2 py-1 text-sm"
                        value={it.unit}
                        onChange={e => updateItem(idx, 'unit', e.target.value)}
                      />
                    </td>
                    <td className="px-3 py-2.5">
                      {it.manage_series ? (
                        <span className="inline-block w-full py-1 text-sm text-center bg-gray-100 rounded-lg text-gray-700">
                          {(it.serials ?? []).length}
                        </span>
                      ) : (
                        <UnitQuantityInput
                          value={it.quantity}
                          unit={it.unit}
                          onChange={(v) => updateItem(idx, 'quantity', v)}
                          className="w-full border border-gray-200 rounded-lg px-2 py-1 text-sm"
                          allowDecimalsOverride={it.sale_unit_id != null ? it.sale_unit_allow_fraction : undefined}
                        />
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      <input
                        type="number"
                        min={0}
                        step={0.01}
                        className="w-full border border-gray-200 rounded-lg px-2 py-1 text-sm"
                        value={it.unit_cost}
                        onChange={e =>
                          updateItem(idx, 'unit_cost', Math.max(0, Number(e.target.value) || 0))
                        }
                      />
                    </td>
                    {items.some(i => i.manage_series) && (
                      <td className="px-3 py-2.5">
                        {it.manage_series ? (
                          <button
                            type="button"
                            onClick={() => openSeriesModal(idx)}
                            className="px-2.5 py-1.5 rounded-lg border border-[rgb(var(--p300))] text-[rgb(var(--p600))] text-xs font-medium hover:bg-[rgb(var(--p50))]"
                          >
                            {(it.serials ?? []).length > 0
                              ? `Series (${(it.serials ?? []).length})`
                              : 'Agregar series'}
                          </button>
                        ) : (
                          <span className="text-gray-300">—</span>
                        )}
                      </td>
                    )}
                    <td className="px-3 py-2.5 text-right font-medium text-gray-700 tabular-nums">
                      {sym} {formatNumber(lineTotal(it))}
                    </td>
                    <td className="px-2 py-2.5">
                      <button
                        type="button"
                        onClick={() => removeItem(idx)}
                        className="p-1.5 text-red-400 hover:text-red-600 hover:bg-red-50 rounded-lg"
                      >
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {items.length === 0 && (
              <div className="text-center py-10 text-gray-400 text-sm">
                Sin ítems. Use <strong>Agregar producto</strong> para armar el detalle.
              </div>
            )}
          </div>
        </section>

        <section className="border-t border-gray-100 pt-4 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
          <div className="text-right space-y-1 text-sm sm:ml-auto">
            <div className="flex justify-between gap-8 text-gray-600">
              <span>Subtotal</span>
              <span className="tabular-nums">{sym} {formatNumber(subtotal)}</span>
            </div>
            <div className="flex justify-between gap-8 text-gray-600">
              <span>IGV</span>
              <span className="tabular-nums">{sym} {formatNumber(igv)}</span>
            </div>
            <div className="flex justify-between gap-8 font-bold text-gray-800 text-base pt-1 border-t border-gray-200">
              <span>Total</span>
              <span className="tabular-nums">{sym} {formatNumber(total)}</span>
            </div>
            {currency === 'USD' && rateNum > 0 && (
              <div className="flex justify-between gap-8 text-xs text-gray-500">
                <span>Equivalente en soles</span>
                <span className="tabular-nums">S/ {formatNumber(total * rateNum)}</span>
              </div>
            )}
          </div>
        </section>

        <div className="grid grid-cols-1 gap-2 pt-4 border-t border-gray-100 sm:grid-cols-3 md:flex md:flex-row md:justify-end">
          <Link
            to="/purchases"
            className="order-3 sm:order-1 md:order-none w-full md:w-auto inline-flex items-center justify-center px-3 md:px-5 py-2.5 border border-gray-200 rounded-xl text-sm text-gray-600 hover:bg-gray-50 md:min-w-[7.5rem]"
          >
            Cancelar
          </Link>
          <button
            type="button"
            onClick={() => void previewPurchase()}
            disabled={previewBusy || saving || items.length === 0}
            className="order-2 w-full md:w-auto inline-flex items-center justify-center gap-2 px-3 md:px-5 py-2.5 rounded-xl border border-amber-300 bg-amber-50 text-sm font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50 md:min-w-[9rem]"
          >
            {previewBusy ? <Loader2 size={16} className="animate-spin" /> : null}
            Previsualizar
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="order-1 sm:order-3 md:order-none w-full md:w-auto inline-flex items-center justify-center px-3 md:px-6 py-2.5 bg-[rgb(var(--p600))] text-white rounded-xl text-sm font-medium disabled:opacity-50 md:min-w-[9rem]"
          >
            {saving ? 'Guardando...' : 'Registrar compra'}
          </button>
        </div>
      </div>

      <PurchasePreviewModal open={previewInput != null} onClose={() => setPreviewInput(null)} input={previewInput} />

      <QuickContactCreateModal
        open={addSupplierOpen}
        onClose={() => {
          setAddSupplierOpen(false)
          setNewSupplierQuery('')
        }}
        contactType="supplier"
        defaultDocType={/^\d{8}$/.test(newSupplierQuery.trim()) ? '1' : '6'}
        defaultDocNumber={/^\d{8}$|^\d{11}$/.test(newSupplierQuery.trim()) ? newSupplierQuery.trim() : undefined}
        defaultBusinessName={newSupplierQuery.trim() && !/^\d{8}$|^\d{11}$/.test(newSupplierQuery.trim()) ? newSupplierQuery.trim() : undefined}
        onCreated={(contact) => {
          setSuppliers(prev => [...prev, contact])
          setForm(f => ({ ...f, contact_id: contact.id }))
        }}
      />

      <QuickProductCreateModal
        open={addQuickProductOpen}
        onClose={() => setAddQuickProductOpen(false)}
        onCreated={product => {
          void addProductToItems(product, { isNewlyCreated: true })
        }}
      />

      <Modal open={showProductPicker} onClose={() => setShowProductPicker(false)} contentClassName="max-w-5xl w-[min(100%,64rem)]">
        <ProductPickerModal
          variant="purchase"
          onAdd={p => {
            void addProductToItems(p)
          }}
          onClose={() => setShowProductPicker(false)}
          onNewProduct={canCreateProduct ? openQuickProduct : undefined}
        />
      </Modal>

      <Modal open={seriesModalItemIdx !== null} onClose={closeSeriesModal} contentClassName="max-w-md">
        {seriesModalItemIdx !== null && (
          <>
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <h3 className="font-bold text-gray-800">
                Números de serie — {items[seriesModalItemIdx]?.description}
              </h3>
              <button type="button" onClick={closeSeriesModal} className="p-1.5 hover:bg-gray-100 rounded-lg">
                <X size={18} />
              </button>
            </div>
            <p className="text-xs text-gray-500 mb-2">
              Un número de serie por línea. La cantidad se calculará automáticamente.
            </p>
            <textarea
              className="w-full min-h-[200px] border border-gray-200 rounded-xl px-3 py-2 text-sm font-mono resize-y"
              style={{ whiteSpace: 'pre-wrap' }}
              placeholder={'SN001\nSN002\nSN003'}
              value={seriesModalText}
              onChange={e => setSeriesModalText(e.target.value)}
            />
            <div className="flex gap-2 pt-3">
              <button
                type="button"
                onClick={closeSeriesModal}
                className="flex-1 py-2.5 border border-gray-200 rounded-xl text-sm text-gray-600 hover:bg-gray-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={saveSeriesModal}
                className="flex-1 py-2.5 bg-[rgb(var(--p600))] text-white rounded-xl text-sm font-medium hover:opacity-90"
              >
                Guardar
              </button>
            </div>
          </>
        )}
      </Modal>
    </div>
  )
}
