import { PosPageSkeleton, PosProductGridSkeleton } from '@/components/pos/PosSkeleton'
import { useDelayedFlag } from '@/hooks/useDelayedFlag'
import { PosProductViewModeToggle } from '@/components/pos/PosProductViewModeToggle'
import {
  readPosProductViewMode,
  savePosProductViewMode,
  type PosProductViewMode,
} from '@/utils/posProductViewMode'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { toast } from 'sonner'
import { Plus, Search, ShoppingCart, Trash2, X, ChevronRight, UserPlus, Package, ScanBarcode, LayoutGrid, Boxes, DollarSign, Tag, Eye } from 'lucide-react'
import { clsx } from 'clsx'
import { productsService, getProductImageUrl, type Product, type Category } from '@/services/products.service'
import { contactsService, type Contact } from '@/services/contacts.service'
import { salesService } from '@/services/sales.service'
import { checkoutErrorMessage } from '@/utils/checkoutError'
import { cashbankService, type CashSession, type PaymentMethodRecord, type BankAccount } from '@/services/cashbank.service'
import { companyService, tenantCanEmitFactura, type SunatConfig } from '@/services/company.service'
import { serviceChargeAmount, serviceChargeLabel } from '@/utils/serviceCharge'
import { useAuth } from '@/contexts/AuthContext'
import { useBranch } from '@/contexts/BranchContext'
import { useBranchCheckoutSeries } from '@/contexts/BranchCheckoutSeriesContext'
import { runWhenIdle } from '@/utils/runWhenIdle'
import RequireModule from '@/components/ui/RequireModule'
import { ReceiptPrintModal } from '@/components/ui/ReceiptPrintModal'
import { QuickContactCreateModal } from '@/components/contacts/QuickContactCreateModal'
import { POSCheckoutModal, type CheckoutPaymentLine } from '@/components/pos/POSCheckoutModal'
import type { PrintData } from '@/types/printData'
import {
  SUNAT_MAX_MONTO_CLIENTE_SIN_RUC,
  SUNAT_RUC_LENGTH,
} from '@/constants/sunat'
import { isBonificacionGravada } from '@/constants/igvAffectation'
import { calcSaleCheckout } from '@/utils/saleEngine'
import { getAfectacionGroup, type SunatAfectacionGroup } from '@/utils/taxCalc'
import { getTodayPeru } from '@/utils/datesPeru'
import { formatMoney, formatSaleDocumentNumber } from '@/utils/format'
import { docTypeShortLabel } from '@/utils/paymentMethodVisual'
import { BranchSeriesEmptyState } from '@/components/pos/BranchSeriesEmptyState'
import { pickVariosContactId, isFacturaDocType, checkoutContactIsValid, isVariosContact } from '@/utils/checkoutContacts'
import { pickDefaultCheckoutSeries } from '@/utils/posCheckoutSeries'
import { paidCoversTotal, roundDisplay, roundSunat, sumMoney, nonCashOverpay } from '@/utils/money'
import type { CheckoutDiscountMode } from '@/utils/checkoutDiscount'
import { buildTaxConfigFromSunat } from '@/constants/tax'
import { findPaymentMethodRecord, isPaymentMethodLinkedForSale } from '@/utils/paymentMethodCheckout'
import { defaultOperationalPaymentCode, filterOperationalPaymentMethods, missingRequiredReference } from '@/utils/operationalPaymentMethods'
import { BILLING_NOT_ENABLED_MESSAGE, isElectronicBillingSunatCode } from '@/utils/posCheckoutSeries'
import { PosMobileCartDrawer } from '@/components/pos/PosMobileCartDrawer'
import { ManualProductModal } from '@/components/pos/ManualProductModal'
import { PosProductInfoModal, type PosProductInfoMode } from '@/components/pos/PosProductInfoModal'
import { PosProductPreviewModal } from '@/components/pos/PosProductPreviewModal'
import { PosCategoriesModal } from '@/components/pos/PosCategoriesModal'
import { enrichPrintDataWithSaleUnitNames } from '@/utils/saleUnitNames'
import { MoneyAmountInput } from '@/components/pos/MoneyAmountInput'
import { isTabletCapacitorDevice } from '@/lib/platform/detect'
import { PosCartLineRow } from '@/components/pos/PosCartLineRow'
import { ProductConfigureModal } from '@/components/pos/ProductConfigureModal'
import { WeightQuantityModal, weightKindOfUnit } from '@/components/pos/WeightQuantityModal'
import { ComboConfigureModal } from '@/components/pos/ComboConfigureModal'
import { roundMoney } from '@/utils/checkoutDiscount'
import {
  appendCatalogLine,
  applyCatalogLineUnitPrice,
  cartLineHasMissingPrice,
  cartLineKey,
  cartLineLabel,
  cartLineUnitPrice,
  catalogLineComboJson,
  catalogLineModifiersJson,
  createCatalogCartLine,
  isCatalogCartLine,
  isManualCartLine,
  type CatalogCartLine,
  type ManualCartLine,
  type PosCartLine,
} from '@/utils/posCart'
import { useFlyToCart } from '@/hooks/useFlyToCart'
import { useBarcodeProductScanner } from '@/hooks/useBarcodeProductScanner'
import { BarcodeScannerModal } from '@/components/barcode/BarcodeScannerModal'
import { ScannerModeControl } from '@/components/barcode/ScannerModeControl'
import { playCartAddSound, playCartRemoveSound } from '@/utils/cartSounds'
import { usePendingWork } from '@/lib/branchScope/pendingWork'
import { descriptionWithPresentation, productConfigurationBadge, productNeedsSaleConfiguration, presentationIdFromSelection } from '@/utils/productModifiers'
import { useStockAvailability } from '@/hooks/useStockAvailability'
import { stockAvailabilityService } from '@/services/stockAvailability.service'
import {
  catalogLineAllowsDecimals,
  exceededLines,
  isSoldOut,
  limitQuantityChange,
  lineStockMessage,
  maxQuantity,
  planAdd,
  posCheckItem,
  posStockLine,
  remainingStock,
  shortageMarks,
  shortageText,
  soldOutMessage,
  stockErrorInfo,
  stockLimitMessage, shownMax,
  stockProductIds,
  stockSignature,
  type CheckItem,
  type StockShortage,
} from '@/utils/stockAvailability'

/** doc_type legacy → código SUNAT cuando sunat_code no viene en la serie */
function docTypeToSunatCode(docType: string): string {
  const u = (docType || '').toUpperCase()
  if (u.includes('NOTA') && u.includes('VENTA')) return '00'
  if (u === 'BOLETA') return '03'
  if (u === 'FACTURA') return '01'
  return ''
}

/** Tamaño de página del catálogo en POS: se cargan de 24 en 24 con scroll infinito. */
const POS_PRODUCTS_PER_PAGE = 24

const POS_CASCADE_MAX = 36 // tarjetas máximas que animan (lo visible)
const POS_CASCADE_STEP_MS = 45 // retraso por paso diagonal
const POS_CASCADE_CAP_MS = 450 // duración máxima de la ola

export default function POSPage() {
  // El POS forma parte del módulo de ventas
  return <RequireModule moduleKey="sales"><POSContent /></RequireModule>
}

function POSContent() {
  const { hasModule, hasPermission } = useAuth()
  const canOpenCash = hasPermission('cashbank.open')
  const canEditPrice = hasPermission('sales.override_price')
  const canViewStockInfo = hasPermission('pos.view_stock')
  const canViewCostInfo = hasPermission('pos.view_cost')
  const canViewPricesInfo = hasPermission('pos.view_prices')
  const { activeBranchId } = useBranch()
  const { checkoutSeries, seriesMetaReady, hasCheckoutSeries, sunat: cachedSunat } =
    useBranchCheckoutSeries()
  // Caja (null en sesión hasta saber si hay caja abierta o no)
  const [session, setSession] = useState<CashSession | null>(null)
  /** Solo hasta terminar getOpenSession (no espera series/SUNAT/etc.). */
  const [cashSessionLoading, setCashSessionLoading] = useState(true)
  /**
   * Datos que solo se usan AL COBRAR (métodos de pago, cuentas bancarias, clientes): se cargan después de
   * mostrar la primera pantalla (ver docs/POS-PERFORMANCE-CONTRACT.md). checkoutDataReady = ya llegaron.
   */
  const [checkoutDataReady, setCheckoutDataReady] = useState(false)
  /** El usuario pulsó cobrar antes de que los datos de cobro estuvieran listos: se abre al terminar. */
  const [checkoutRequested, setCheckoutRequested] = useState(false)
  const checkoutDataRef = useRef<{ branchId: number; promise: Promise<void> } | null>(null)
  const [sunat, setSunat] = useState<SunatConfig | null>(null)
  const [openingBalance, setOpeningBalance] = useState(0)
  const [openingSession, setOpeningSession] = useState(false)

  // Catálogo
  const [products, setProducts] = useState<Product[]>([])
  // Scroll infinito: en vez de traer todo el catálogo de golpe, se pide de a POS_PRODUCTS_PER_PAGE
  // y se acumula al hacer scroll. productsTotal viene del backend para saber si quedan más.
  const [productsTotal, setProductsTotal] = useState(0)
  const [productPage, setProductPage] = useState(1)
  const [loadingMoreProducts, setLoadingMoreProducts] = useState(false)
  const [categories, setCategories] = useState<Category[]>([])
  const [selectedCat, setSelectedCat] = useState<number | null>(null)
  const [q, setQ] = useState('')
  const [loadingProducts, setLoadingProducts] = useState(true)
  // Vista previa del efecto skeleton: abrir /pos?skeleton=1 (solo en desarrollo) lo deja fijo.
  const forceSkeleton = import.meta.env.DEV && new URLSearchParams(window.location.search).has('skeleton')
  const showPageSkeleton = useDelayedFlag(cashSessionLoading, 120) || forceSkeleton
  const showGridSkeleton = useDelayedFlag(loadingProducts && products.filter(p => p.active).length === 0, 120)

  // Carrito
  const [cart, setCart] = useState<PosCartLine[]>([])
  // Copia al día para los topes de stock: varias lecturas del escáner llegan antes de que React vuelva a pintar.
  const cartRef = useRef(cart)
  cartRef.current = cart
  // Faltantes que informó el servidor, por línea; dejan de valer si cambia el carrito.
  const [serverStockMarks, setServerStockMarks] = useState<{ signature: string; byIndex: Record<number, string> }>({ signature: '', byIndex: {} })
  // El carrito es de la sucursal activa (precios, stock, series): cambiar de sucursal pide confirmar y lo descarta
  // (el layout remonta la pantalla), así nunca se cobra con un carrito de otra sucursal.
  usePendingWork('carrito del POS', cart.length > 0)
  const [productViewMode, setProductViewMode] = useState<PosProductViewMode>(readPosProductViewMode)

  const changeProductViewMode = useCallback((mode: PosProductViewMode) => {
    setProductViewMode(mode)
    savePosProductViewMode(mode)
  }, [])
  const [manualProductOpen, setManualProductOpen] = useState(false)
  // Info rápida de producto desde su tarjeta (stock por sucursal / precio de compra / precio).
  const [productInfo, setProductInfo] = useState<{ mode: PosProductInfoMode; product: Product } | null>(null)
  const [productPreview, setProductPreview] = useState<Product | null>(null)

  // Cobro (modal)
  const [checkoutOpen, setCheckoutOpen] = useState(false)
  const [seriesId, setSeriesId] = useState(0)
  const [docType, setDocType] = useState('NOTA DE VENTA')
  const [contacts, setContacts] = useState<Contact[]>([])
  const [contactId, setContactId] = useState<number | null>(null)
  const [contactAddressId, setContactAddressId] = useState<number | null>(null)
  const [payments, setPayments] = useState<CheckoutPaymentLine[]>([])
  const [processing, setProcessing] = useState(false)
  const [successSale, setSuccessSale] = useState<{ id: number; series: string; number: string; total: number; clientEmail?: string } | null>(null)
  const [printData, setPrintData] = useState<PrintData | null>(null)
  const [receiptModalOpen, setReceiptModalOpen] = useState(false)
  const [cartModalOpen, setCartModalOpen] = useState(false)
  const [productToConfigure, setProductToConfigure] = useState<Product | null>(null)
  const [productToWeigh, setProductToWeigh] = useState<Product | null>(null)
  const [comboToConfigure, setComboToConfigure] = useState<Product | null>(null)
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethodRecord[]>([])
  const checkoutPaymentMethods = useMemo(() => filterOperationalPaymentMethods(paymentMethods, 'income'), [paymentMethods])
  const [bankAccounts, setBankAccounts] = useState<BankAccount[]>([])
  const [checkoutDiscountMode, setCheckoutDiscountMode] = useState<CheckoutDiscountMode>('percent')
  const [checkoutDiscountValue, setCheckoutDiscountValue] = useState(0)
  const [addClientModal, setAddClientModal] = useState(false)
  // Texto tipeado en el buscador de cliente cuando no encontró resultados y se usó "+ Agregar
  // «texto»" — precarga el modal de alta rápida, igual que en sales/register.
  const [newClientQuery, setNewClientQuery] = useState('')
  const [categoriesModalOpen, setCategoriesModalOpen] = useState(false)
  const categoriesScrollRef = useRef<HTMLDivElement>(null)
  const productsScrollRef = useRef<HTMLDivElement>(null)
  const loadMoreSentinelRef = useRef<HTMLDivElement>(null)
  // Cascada diagonal de tarjetas: se repite en carga inicial / cambio de categoría o sucursal (no al escribir
  // en el buscador). `cascadeCount` = cuántas tarjetas (las de la primera página) animan; las que llegan
  // luego por scroll infinito aparecen sin animación.
  const [cascadeRun, setCascadeRun] = useState(0)
  const cascadeCount = useRef(0)
  const [gridEl, setGridEl] = useState<HTMLDivElement | null>(null)
  const [gridCols, setGridCols] = useState(6)
  const cartBtnRef = useRef<HTMLButtonElement>(null)
  const desktopCartRef = useRef<HTMLDivElement>(null)
  const configureFlySourceRef = useRef<HTMLElement | undefined>(undefined)
  const { flyToCart, FlyToCartLayer, cancelFlyAnimations } = useFlyToCart(cartBtnRef, { desktopCartRef })
  const dragRef = useRef({ isDragging: false, startX: 0, startScrollLeft: 0 })
  const mouseUpRef = useRef<(() => void) | null>(null)
  const DRAG_THRESHOLD = 5

  // Sucursal de la venta (la misma para disponibilidad, escáner, series y cobro).
  const saleBranchId = activeBranchId || session?.branch_id || 0
  const stock = useStockAvailability(saleBranchId)

  // Primera pantalla = caja + productos + categorías, TODO en paralelo y una sola vez por sucursal.
  // Lo que solo se usa al cobrar se carga después (ensureCheckoutData). Contrato en docs/POS-PERFORMANCE-CONTRACT.md.
  useEffect(() => {
    let cancelled = false
    setCashSessionLoading(true)

    cashbankService
      .getOpenSession(activeBranchId || undefined)
      .then(sess => {
        if (!cancelled) setSession(sess)
      })
      .catch(() => {
        if (cancelled) return
        setSession(null)
        toast.error('Error comprobando caja')
      })
      .finally(() => {
        if (!cancelled) setCashSessionLoading(false)
      })

    if (activeBranchId) {
      productsService
        // Solo las categorías de esta sucursal (las de todas + las suyas): el administrador, sin esto, vería las de todas.
        .listCategories({ branchId: activeBranchId })
        .then(cats => {
          if (!cancelled) setCategories(Array.isArray(cats) ? cats : [])
        })
        .catch(() => {})
    }
    return () => {
      cancelled = true
    }
  }, [activeBranchId])

  // Datos de cobro (métodos de pago, cuentas, clientes): una vez por sucursal, idempotente.
  const ensureCheckoutData = useCallback((): Promise<void> => {
    if (!activeBranchId) return Promise.resolve()
    const cur = checkoutDataRef.current
    if (cur && cur.branchId === activeBranchId) return cur.promise
    const promise = Promise.all([
      cashbankService
        .listPaymentMethods()
        .then((methods) => {
          if (Array.isArray(methods) && methods.length > 0) setPaymentMethods(methods as PaymentMethodRecord[])
        })
        .catch(() => {}),
      cashbankService
        .listBankAccounts(true)
        .then((accounts) => setBankAccounts(Array.isArray(accounts) ? accounts : []))
        .catch(() => setBankAccounts([])),
      contactsService
        .list('', 'customer')
        .then((list) => {
          setContacts(list ?? [])
          const variosId = pickVariosContactId(list ?? [])
          if (variosId) setContactId((prev) => prev ?? variosId)
        })
        .catch(() => setContacts([])),
    ]).then(() => {
      if (checkoutDataRef.current?.branchId === activeBranchId) setCheckoutDataReady(true)
    })
    checkoutDataRef.current = { branchId: activeBranchId, promise }
    return promise
  }, [activeBranchId])

  // Al cambiar de sucursal los datos de cobro se descartan y se vuelven a cargar.
  useEffect(() => {
    checkoutDataRef.current = null
    setCheckoutDataReady(false)
    setCheckoutRequested(false)
  }, [activeBranchId])

  useEffect(() => {
    if (cachedSunat) setSunat(cachedSunat)
  }, [cachedSunat])

  useEffect(() => {
    if (!seriesMetaReady || checkoutSeries.length === 0) {
      setSeriesId(0)
      return
    }
    const def = pickDefaultCheckoutSeries(checkoutSeries)
    if (def) {
      setSeriesId(def.id)
      setDocType(String(def.doc_type || '').trim() || 'NOTA DE VENTA')
    }
  }, [checkoutSeries, seriesMetaReady])

  // Los productos se piden EN PARALELO con la comprobación de caja (antes esperaban a que llegara la sesión y,
  // como la sesión se reemplazaba al cambiar la sucursal, se pedían 3 veces). Sin caja abierta el resultado
  // simplemente no se muestra todavía. "cancelled" descarta respuestas viejas (búsqueda/categoría cambiaron).
  useEffect(() => {
    let cancelled = false
    setLoadingProducts(true)
    productsService
      .list(q, selectedCat ?? undefined, undefined, true, 1, POS_PRODUCTS_PER_PAGE, undefined, undefined, activeBranchId, undefined, undefined, undefined, 'catalog')
      .then(({ data, total }) => {
        if (cancelled) return
        setProducts(data ?? [])
        setProductsTotal(total ?? 0)
        setProductPage(1)
        if (q.trim() === '') {
          cascadeCount.current = Math.min((data ?? []).length, POS_CASCADE_MAX)
          setCascadeRun((n) => n + 1)
        } else {
          cascadeCount.current = 0
        }
        void stock.load((data ?? []).map((p) => p.id))
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingProducts(false)
      })
    return () => {
      cancelled = true
    }
  }, [q, selectedCat, activeBranchId])

  // Nº de columnas REALES de la grilla (auto-fill + container query: solo el navegador lo sabe).
  useEffect(() => {
    if (!gridEl) return
    const measure = () => {
      const n = getComputedStyle(gridEl).gridTemplateColumns.split(' ').filter(Boolean).length
      setGridCols(Math.max(1, n))
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(gridEl)
    return () => ro.disconnect()
  }, [gridEl])

  // Con la primera pantalla ya visible (caja abierta + primera página de productos) se cargan, en segundo plano,
  // los datos que solo hacen falta al cobrar.
  const firstScreenReady = Boolean(session) && !loadingProducts
  useEffect(() => {
    if (!firstScreenReady) return
    return runWhenIdle(() => void ensureCheckoutData(), { minDelayMs: 50, maxWaitMs: 1500 })
  }, [firstScreenReady, ensureCheckoutData])

  // ¿Quedan más productos por cargar? (paginación por scroll)
  const canLoadMoreProducts = products.length < productsTotal

  const loadMoreProducts = useCallback(() => {
    if (loadingProducts || loadingMoreProducts) return
    if (products.length >= productsTotal) return
    const next = productPage + 1
    setLoadingMoreProducts(true)
    productsService
      .list(q, selectedCat ?? undefined, undefined, true, next, POS_PRODUCTS_PER_PAGE, undefined, undefined, activeBranchId, undefined, undefined, undefined, 'catalog')
      .then(({ data }) => {
        setProducts((prev) => {
          const seen = new Set(prev.map((p) => p.id))
          return [...prev, ...(data ?? []).filter((p) => !seen.has(p.id))]
        })
        setProductPage(next)
        void stock.load((data ?? []).map((p) => p.id))
      })
      .catch(() => {})
      .finally(() => setLoadingMoreProducts(false))
  }, [q, selectedCat, productPage, products.length, productsTotal, loadingProducts, loadingMoreProducts, activeBranchId])

  // Observa un centinela al final de la lista: al acercarse, pide la siguiente página.
  useEffect(() => {
    const sentinel = loadMoreSentinelRef.current
    const root = productsScrollRef.current
    if (!sentinel || !root) return
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) loadMoreProducts()
      },
      { root, rootMargin: '240px' },
    )
    io.observe(sentinel)
    return () => io.disconnect()
  }, [loadMoreProducts])

  const billingModule = hasModule('billing')
  const sunatEnabled = billingModule && Boolean(cachedSunat?.sunat_enabled ?? sunat?.sunat_enabled)
  const canFactura = tenantCanEmitFactura(cachedSunat ?? sunat)

  // Arrastre horizontal en la lista de categorías (touch + ratón)
  const onCategoriesPointerDown = (clientX: number) => {
    const el = categoriesScrollRef.current
    if (!el) return
    dragRef.current.startX = clientX
    dragRef.current.startScrollLeft = el.scrollLeft
    dragRef.current.isDragging = false
  }
  const onCategoriesPointerMove = (clientX: number) => {
    const el = categoriesScrollRef.current
    if (!el) return
    const dx = dragRef.current.startX - clientX
    if (!dragRef.current.isDragging && Math.abs(dx) > DRAG_THRESHOLD) dragRef.current.isDragging = true
    el.scrollLeft = dragRef.current.startScrollLeft + dx
  }
  const onCategoryClick = (e: React.MouseEvent, fn: () => void) => {
    if (dragRef.current.isDragging) {
      e.preventDefault()
      e.stopPropagation()
      dragRef.current.isDragging = false
      return
    }
    fn()
  }

  const handleCategoriesMouseDown = (e: React.MouseEvent) => {
    onCategoriesPointerDown(e.clientX)
    const onMove = (ev: MouseEvent) => onCategoriesPointerMove(ev.clientX)
    const onUp = () => {
      document.removeEventListener('mousemove', onMove)
      document.removeEventListener('mouseup', onUp)
      if (mouseUpRef.current === onUp) mouseUpRef.current = null
    }
    mouseUpRef.current = onUp
    document.addEventListener('mousemove', onMove)
    document.addEventListener('mouseup', onUp)
  }

  // Centra la categoría seleccionada dentro de la barra horizontal (sin afectar el scroll de la página).
  useEffect(() => {
    const el = categoriesScrollRef.current
    if (!el) return
    if (selectedCat === null) {
      el.scrollTo({ left: 0, behavior: 'smooth' })
      return
    }
    const btn = el.querySelector<HTMLElement>(`[data-cat-id="${selectedCat}"]`)
    if (!btn) return
    const containerRect = el.getBoundingClientRect()
    const btnRect = btn.getBoundingClientRect()
    const delta = btnRect.left - containerRect.left - (el.clientWidth - btn.clientWidth) / 2
    el.scrollTo({ left: el.scrollLeft + delta, behavior: 'smooth' })
  }, [selectedCat, categories])

  const taxConfig = buildTaxConfigFromSunat(cachedSunat ?? sunat ?? undefined)
  const taxRate = taxConfig.taxRate

  // Fase 7E: cache de "este producto tiene SaleUnits activas" durante la sesión del POS. GET
  // /api/products (catálogo) no las incluye — confirmado en Fase 7A — así que hay que preguntar
  // con productsService.listSaleUnits por producto. Se cachea (incluso vacío) para no repetir la
  // consulta en cada click sobre el mismo producto; un ref porque no debe disparar renders.
  const saleUnitsCacheRef = useRef<Map<number, boolean>>(new Map())
  // Evita disparar un segundo GET idéntico si el usuario hace doble clic sobre el mismo producto
  // antes de que el primer fetch (el fallback de abajo, cuando has_sale_units no vino en el
  // catálogo) resuelva — sin esto cada click repetido sumaba su propia espera de red.
  const saleUnitsInFlightRef = useRef<Map<number, Promise<boolean>>>(new Map())

  // Único punto por el que una línea de catálogo entra al carrito: aquí se aplica el tope de stock.
  const addCatalogLine = useCallback(
    (line: CatalogCartLine, sourceEl?: HTMLElement): boolean => {
      const plan = planAdd(stock.map, cartRef.current.map(posStockLine), posStockLine(line), catalogLineAllowsDecimals(line))
      if (plan.quantity <= 0) {
        toast.error(stockLimitMessage(line.product.name, plan.max, canViewStockInfo))
        return false
      }
      const added = plan.quantity < line.quantity ? { ...line, quantity: plan.quantity } : line
      if (added !== line) toast.warning(stockLimitMessage(line.product.name, plan.max, canViewStockInfo))
      const { cart: nextCart, merged } = appendCatalogLine(cartRef.current, added)
      cartRef.current = nextCart
      setCart((c) => appendCatalogLine(c, added).cart)
      if (!merged && sourceEl) flyToCart(sourceEl, getProductImageUrl(line.product.image_url))
      playCartAddSound()
      return true
    },
    [flyToCart, canViewStockInfo, stock.map],
  )

  const handleConfigureConfirm = (line: CatalogCartLine) => {
    const source = configureFlySourceRef.current
    configureFlySourceRef.current = undefined
    setProductToConfigure(null)
    void stock.whenKnown(stockProductIds([posStockLine(line)]), () => addCatalogLine(line, source))
  }

  const directAddToCart = useCallback(
    (product: Product, sourceEl?: HTMLElement) => addCatalogLine(createCatalogCartLine(product), sourceEl),
    [addCatalogLine],
  )

  // Productos por kilo/litro sin unidades de venta: en vez de sumar 1 kg, se pregunta cuánto lleva el cliente.
  const addSimpleLine = useCallback(
    (product: Product, sourceEl?: HTMLElement): boolean => {
      if (weightKindOfUnit(product.unit) && !product.manage_series) {
        configureFlySourceRef.current = sourceEl
        cancelFlyAnimations()
        setProductToWeigh(product)
        return true
      }
      return directAddToCart(product, sourceEl)
    },
    [cancelFlyAnimations, directAddToCart],
  )

  const openConfigureModal = useCallback(
    (product: Product, sourceEl?: HTMLElement) => {
      configureFlySourceRef.current = sourceEl
      cancelFlyAnimations()
      setProductToConfigure(product)
      return true
    },
    [cancelFlyAnimations],
  )

  const routeToCart = useCallback(
    (product: Product, sourceEl?: HTMLElement): boolean | Promise<boolean> => {
      if (product.has_combo) {
        configureFlySourceRef.current = sourceEl
        cancelFlyAnimations()
        setComboToConfigure(product)
        return true
      }
      if (productNeedsSaleConfiguration(product)) {
        return openConfigureModal(product, sourceEl)
      }
      // Producto "simple" para presentaciones/extras/series — puede seguir siéndolo, o tener
      // SaleUnits activas configuradas en Fase 7B. El catálogo (GET /api/products) ya trae
      // has_sale_units batcheado — evita el fetch-por-producto-nuevo que hacía que el primer
      // click sobre cada producto distinto esperara un round-trip antes del fly-to-cart/sonido
      // (más lento cuantos más productos distintos se agregaban seguido, por el límite de
      // conexiones concurrentes del navegador). Solo faltan productos que no vienen de ese
      // listado (ej. lookup por código de barras) — ahí has_sale_units es undefined y se cae al
      // fetch de siempre, cacheado para no repetirlo.
      if (product.has_sale_units === true) {
        return openConfigureModal(product, sourceEl)
      }
      if (product.has_sale_units === false) {
        return addSimpleLine(product, sourceEl)
      }
      const hasSaleUnits = saleUnitsCacheRef.current.get(product.id)
      if (hasSaleUnits === true) {
        return openConfigureModal(product, sourceEl)
      }
      if (hasSaleUnits === false) {
        return addSimpleLine(product, sourceEl)
      }
      let pending = saleUnitsInFlightRef.current.get(product.id)
      if (!pending) {
        pending = productsService
          .listSaleUnits(product.id)
          .then((units) => (units ?? []).length > 0)
          .catch(() => false)
          .finally(() => {
            saleUnitsInFlightRef.current.delete(product.id)
          })
        saleUnitsInFlightRef.current.set(product.id, pending)
      }
      return pending.then((found) => {
        saleUnitsCacheRef.current.set(product.id, found)
        return found ? openConfigureModal(product, sourceEl) : addSimpleLine(product, sourceEl)
      })
    },
    [cancelFlyAnimations, addSimpleLine, openConfigureModal],
  )

  const addToCart = useCallback(
    (product: Product, sourceEl?: HTMLElement) =>
      stock.whenKnown([product.id], () => {
        if (isSoldOut(stock.map.get(product.id))) {
          toast.error(soldOutMessage(product.name))
          return false
        }
        // Todo lo disponible ya está en el carrito: no se abre ningún modal para no agregar nada.
        if (!product.has_combo && remainingStock(stock.map, cartRef.current.map(posStockLine), product.id) === 0) {
          toast.error(stockLimitMessage(product.name, 0, canViewStockInfo))
          return false
        }
        return routeToCart(product, sourceEl)
      }),
    [routeToCart, canViewStockInfo, stock.map, stock.whenKnown],
  )

  const barcodeScan = useBarcodeProductScanner({
    products,
    branchId: saleBranchId || undefined,
    onProductFound: product => addToCart(product),
    onClearSearch: () => setQ(''),
    // No cerrar la cámara tras cada escaneo: en una venta con varios productos, el
    // usuario debe poder escanear uno tras otro sin reabrir la cámara cada vez.
    closeCameraOnScan: false,
  })

  // Al activar la cámara para escanear, abrir el carrito: la cámara queda anclada arriba
  // (variant="compact", ~30% de alto) y el carrito abajo, así el usuario ve qué se va
  // agregando en cada escaneo sin que la cámara tape toda la pantalla.
  useEffect(() => {
    if (barcodeScan.cameraScannerOpen) setCartModalOpen(true)
  }, [barcodeScan.cameraScannerOpen])

  const setCartQty = (index: number, qty: number) => {
    if (qty <= 0) {
      playCartRemoveSound()
      setCart(c => c.filter((_, k) => k !== index))
      return
    }
    const item = cartRef.current[index]
    let next = qty
    if (item && isCatalogCartLine(item) && qty > item.quantity) {
      const lines = cartRef.current.map(posStockLine)
      const max = maxQuantity(stock.map, lines, lines[index], index)
      next = limitQuantityChange(item.quantity, qty, max, catalogLineAllowsDecimals(item))
      if (next < qty) {
        toast.warning(stockLimitMessage(item.product.name, shownMax(max, catalogLineAllowsDecimals(item)), canViewStockInfo), { id: `stock-${item.lineId}` })
      }
    }
    cartRef.current = cartRef.current.map((i, k) => (k === index ? { ...i, quantity: next } : i))
    setCart(c => c.map((i, k) => (k === index ? { ...i, quantity: next } : i)))
  }

  const setCartUnitPrice = (index: number, raw: string) => {
    const parsed = Number.parseFloat(raw.replace(',', '.'))
    if (Number.isNaN(parsed) || parsed < 0) return
    setCart(c =>
      c.map((x, i) => {
        if (i !== index) return x
        if (x.kind === 'manual') return { ...x, unit_price: roundMoney(parsed) }
        return applyCatalogLineUnitPrice(x, parsed)
      }),
    )
  }

  const emptyCart = () => {
    if (cart.length === 0) return
    cancelFlyAnimations()
    setCart([])
    playCartRemoveSound()
    toast.success('Carrito vaciado')
  }

  const renderCartHeader = (className?: string) => (
    <div className={clsx('flex items-center justify-between gap-2 shrink-0', className)}>
      <h3 className="text-sm font-semibold text-gray-800">Carrito ({cart.length})</h3>
      {cart.length > 0 && (
        <button
          type="button"
          onClick={emptyCart}
          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-red-600 hover:bg-red-50 transition-colors"
          title="Vaciar carrito"
        >
          <Trash2 size={13} />
          Vaciar
        </button>
      )}
    </div>
  )

  const addManualToCart = (line: ManualCartLine) => {
    setCart(c => [...c, line])
    playCartAddSound()
    toast.success('Producto manual agregado')
  }

  const cartToSaleLine = (item: PosCartLine) => {
    if (isManualCartLine(item)) {
      return {
        unitPrice: item.unit_price,
        quantity: item.quantity,
        igvAffectationType: item.igv_affectation_type,
        priceIncludesIgv: item.price_includes_igv,
      }
    }
    const p = item.product
    return {
      unitPrice: cartLineUnitPrice(item),
      quantity: item.quantity,
      igvAffectationType: p.igv_affectation_type ?? '10',
      priceIncludesIgv: p.price_includes_igv ?? true,
    }
  }

  const saleCalc = useMemo(
    () =>
      calcSaleCheckout({
        lines: cart.map(cartToSaleLine),
        globalDiscountMode: checkoutDiscountMode,
        globalDiscountValue: checkoutDiscountValue,
        taxRate,
        taxConfig,
      }),
    [cart, checkoutDiscountMode, checkoutDiscountValue, taxRate, taxConfig.igvRegime, taxConfig.taxBenefitZone],
  )

  const getCartItemTotals = (_item: PosCartLine, idx: number) => {
    const l = saleCalc.lines[idx]
    return { subtotal: l?.subtotal ?? 0, taxAmount: l?.taxAmount ?? 0, total: l?.total ?? 0 }
  }

  const cartStockLines = cart.map(posStockLine)
  const cartSignature = stockSignature(cart.map(posCheckItem))
  const exceeded = exceededLines(stock.map, cartStockLines)
  const stockNote = (index: number) =>
    (serverStockMarks.signature === cartSignature ? serverStockMarks.byIndex[index] : undefined) ??
    (exceeded[index] !== undefined ? lineStockMessage(exceeded[index], canViewStockInfo) : undefined)

  /** Avisa y marca los faltantes que informó la revisión del carrito. */
  const reportShortages = (sent: CheckItem[], shortages: StockShortage[]) => {
    setServerStockMarks({
      signature: stockSignature(sent),
      byIndex: shortageMarks(shortages, canViewStockInfo),
    })
    toast.error('Stock insuficiente', {
      description: shortages.map((s) => shortageText(s, canViewStockInfo)).join('\n'),
      style: { whiteSpace: 'pre-line' },
      duration: 8000,
    })
    void stock.refresh()
  }

  const renderCartLines = () =>
    cart.map((item, i) => {
      const aff = isManualCartLine(item) ? item.igv_affectation_type : (item.product.igv_affectation_type ?? '10')
      const lineTotals = getCartItemTotals(item, i)
      const subtotalLabel = isBonificacionGravada(aff)
        ? `Bonif. ref. ${formatMoney(lineTotals.subtotal)}`
        : `Subtotal: ${formatMoney(lineTotals.total)}`
      return (
      <PosCartLineRow
        key={cartLineKey(item)}
        line={item}
        subtotalLabel={subtotalLabel}
        onQtyChange={(d) => setCartQty(i, item.quantity + d)}
        onQtySet={(qty) => setCartQty(i, qty)}
        onUnitPriceChange={(v) => setCartUnitPrice(i, v)}
        // Solo restringe líneas de catálogo — una línea manual nunca tuvo precio de catálogo
        // que proteger, validateAuthorizedPrices no la valida (mismo criterio que SalesRegisterPage).
        canEditPrice={canEditPrice || !isCatalogCartLine(item)}
        stockNote={stockNote(i)}
      />
    )})

  const checkoutDiscountAmount = saleCalc.globalDiscountAmount
  // Recargo al consumo (DL 25988): % sobre el subtotal sin IGV tras descuentos; sin IGV, suma al total.
  const [serviceChargeCfg, setServiceChargeCfg] = useState<{ enabled: boolean; rate: number }>({ enabled: false, rate: 0 })
  const [applyServiceCharge, setApplyServiceCharge] = useState(true)
  useEffect(() => {
    let alive = true
    companyService
      .getConfig()
      .then((cfg) => {
        if (alive) setServiceChargeCfg({ enabled: cfg.service_charge_enabled === true, rate: Number(cfg.service_charge_rate) || 0 })
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [])
  const serviceChargeApplied = serviceChargeCfg.enabled && applyServiceCharge
  const serviceChargeValue = serviceChargeApplied ? serviceChargeAmount(saleCalc.subtotal, serviceChargeCfg.rate) : 0
  const payableTotal = roundSunat(saleCalc.total + serviceChargeValue)
  const taxGlobal = saleCalc.taxAmount
  const rawSubtotalGlobal = useMemo(
    () => roundSunat(saleCalc.lines.reduce((s, l) => s + l.grossSubtotal, 0)),
    [saleCalc],
  )

  const displayCartTotal = payableTotal

  const totalsByAfectacion = useMemo(
    () =>
      cart.reduce(
        (acc, i, idx) => {
          const { subtotal, taxAmount, total } = getCartItemTotals(i, idx)
          const aff = isManualCartLine(i) ? i.igv_affectation_type : (i.product.igv_affectation_type ?? '10')
          const group = getAfectacionGroup(aff)
          acc[group].subtotal = roundSunat(acc[group].subtotal + subtotal)
          acc[group].taxAmount = roundSunat(acc[group].taxAmount + taxAmount)
          acc[group].total = roundSunat(acc[group].total + total)
          return acc
        },
        {
          gravado: { subtotal: 0, taxAmount: 0, total: 0 },
          exonerado: { subtotal: 0, taxAmount: 0, total: 0 },
          inafecto: { subtotal: 0, taxAmount: 0, total: 0 },
          exportacion: { subtotal: 0, taxAmount: 0, total: 0 },
        } as Record<SunatAfectacionGroup, { subtotal: number; taxAmount: number; total: number }>,
      ),
    [cart, saleCalc, taxRate, taxConfig.igvRegime, taxConfig.taxBenefitZone],
  )

  const defaultContactId = useMemo(() => pickVariosContactId(contacts), [contacts])
  const selectedSeries = useMemo(
    () => checkoutSeries.find((s) => s.id === seriesId) ?? null,
    [checkoutSeries, seriesId],
  )
  // En factura NO se cae a Clientes Varios: debe elegirse un cliente con RUC explícitamente.
  // Ese fallback silencioso era lo que dejaba la factura con el cliente del comprobante previo.
  const effectiveContactId =
    contactId ?? (isFacturaDocType(docType, selectedSeries?.sunat_code) ? null : defaultContactId)
  const selectedContact = useMemo(
    () => contacts.find((c) => c.id === effectiveContactId) ?? null,
    [contacts, effectiveContactId],
  )
  const selectedSunatCode = useMemo(
    () => (selectedSeries ? (selectedSeries.sunat_code ?? '').trim() || docTypeToSunatCode(selectedSeries.doc_type) : ''),
    [selectedSeries],
  )

  const resetCheckoutToDefaultDocType = useCallback(() => {
    const def = pickDefaultCheckoutSeries(checkoutSeries) ?? null
    if (def) {
      setSeriesId(def.id)
      setDocType(String(def.doc_type || '').trim() || 'NOTA DE VENTA')
    }
    // Siempre se reasigna, aunque no haya Varios (null): de lo contrario el cliente del
    // comprobante anterior sobrevive al cierre del modal y reaparece en la venta siguiente.
    setContactId(pickVariosContactId(contacts))
  }, [checkoutSeries, contacts])

  // Series/SUNAT (contexto) + datos de cobro (métodos, cuentas, clientes) deben estar listos para cobrar.
  const checkoutReady = checkoutDataReady && seriesMetaReady

  const openCheckout = () => {
    if (branchSeriesMissing) return
    if (cart.length === 0) return
    if (!checkoutReady) {
      // Cobrar antes de que terminen de llegar los datos diferidos: se pide ya y se abre al terminar.
      setCheckoutRequested(true)
      void ensureCheckoutData()
      return
    }
    openCheckoutNow()
  }

  const openCheckoutNow = () => {
    resetCheckoutToDefaultDocType()
    const cashCode = defaultOperationalPaymentCode(paymentMethods)
    setPayments([{ method: cashCode, amount: roundDisplay(payableTotal), reference: '' }])
    setCheckoutOpen(true)
    // Faltantes que el tope por línea no ve (insumos compartidos, comandas, otra caja): avisar antes de recibir el dinero.
    const sent = cart.map(posCheckItem)
    void stockAvailabilityService.check(saleBranchId, sent).then((shortages) => {
      if (shortages.length > 0) reportShortages(sent, shortages)
    })
    // Al pasar a cobrar ya no se va a seguir escaneando: cerrar la cámara si estaba abierta.
    barcodeScan.closeScanner()
  }

  useEffect(() => {
    if (!checkoutRequested || !checkoutReady) return
    setCheckoutRequested(false)
    if (!branchSeriesMissing && cart.length > 0) openCheckoutNow()
    // openCheckoutNow lee el estado actual: solo debe re-evaluarse cuando los datos pasan a estar listos.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [checkoutRequested, checkoutReady])

  useEffect(() => {
    if (!checkoutOpen || payments.length !== 1) return
    setPayments((prev) => {
      if (prev.length !== 1) return prev
      const nextAmount = roundDisplay(payableTotal)
      if (Math.abs((prev[0]?.amount ?? 0) - nextAmount) < 0.009) return prev
      return [{ ...prev[0], amount: nextAmount }]
    })
  }, [checkoutOpen, payableTotal, payments.length])

  useEffect(() => {
    if (!checkoutOpen) {
      setCheckoutDiscountValue(0)
      setCheckoutDiscountMode('percent')
    }
  }, [checkoutOpen])

  const handleOpenSession = async () => {
    setOpeningSession(true)
    try {
      const branchId = activeBranchId
      if (!branchId) { toast.error('Seleccione una sucursal activa'); return }
      const sess = await cashbankService.openSession({ branch_id: branchId, opening_balance: openingBalance })
      setSession(sess)
      toast.success('Caja abierta')
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { error?: string } } })?.response?.data?.error
      toast.error(msg ?? 'Error abriendo caja')
    } finally { setOpeningSession(false) }
  }

  const handleCheckout = async () => {
    if (branchSeriesMissing) return
    if (cart.length === 0) { toast.error('Carrito vacío'); return }
    // Última barrera: ninguna línea puede tener precio 0 (ni bonificación — ahí lo que se zerea
    // es el total cobrado, no el precio de referencia).
    const missingPriceLine = cart.find((l) => cartLineHasMissingPrice(l))
    if (missingPriceLine) {
      toast.error(`«${cartLineLabel(missingPriceLine)}» no tiene precio de venta. Corrígelo antes de continuar.`)
      return
    }
    if (!seriesId || !selectedSeries) return

    if (!sunatEnabled && isElectronicBillingSunatCode(selectedSeries.sunat_code ?? selectedSunatCode)) {
      toast.error(BILLING_NOT_ENABLED_MESSAGE)
      return
    }

    const paid = payments.reduce((s, p) => s + (Number(p.amount) || 0), 0)
    if (!paidCoversTotal(paid, payableTotal)) {
      toast.error('El monto pagado debe cubrir el total')
      return
    }
    if (nonCashOverpay(payments, payableTotal) > 0) {
      toast.error('Los métodos electrónicos no admiten vuelto — ajusta el monto o agrega efectivo por el excedente')
      return
    }

    const contactForCheckout = contacts.find((c) => c.id === effectiveContactId) ?? null
    if (!checkoutContactIsValid(contactForCheckout, docType, selectedSeries.sunat_code)) {
      toast.error(
        isFacturaDocType(docType, selectedSeries.sunat_code)
          ? 'La factura requiere un cliente con RUC'
          : 'Selecciona un cliente',
      )
      return
    }

    if (isFacturaDocType(docType, selectedSeries.sunat_code)) {
      const docNum = (contactForCheckout?.doc_number ?? '').trim()
      if (docNum.length !== SUNAT_RUC_LENGTH || !/^\d+$/.test(docNum)) {
        toast.error(`El RUC del cliente debe tener exactamente ${SUNAT_RUC_LENGTH} dígitos`)
        return
      }
    }

    // Solo la boleta (03): es la que se declara. La nota de venta (00) es interna y no
    // hereda el tope de SUNAT.
    if (contactForCheckout && isVariosContact(contactForCheckout) && selectedSunatCode === '03') {
      if (payableTotal > SUNAT_MAX_MONTO_CLIENTE_SIN_RUC) {
        toast.error(`Con cliente sin RUC el monto máximo permitido por SUNAT en boleta es S/ ${SUNAT_MAX_MONTO_CLIENTE_SIN_RUC}`)
        return
      }
    }

    if (paymentMethods.length > 0) {
      for (const p of payments) {
        if (Number(p.amount) <= 0) continue
        const pm = findPaymentMethodRecord(paymentMethods, p.method)
        if (!pm) {
          toast.error('Método de pago no configurado. Revísalo en Caja → Métodos de pago.')
          return
        }
        if (!isPaymentMethodLinkedForSale(pm, bankAccounts)) {
          toast.error(`El método "${pm.name}" no tiene una cuenta vinculada.`)
          return
        }
      }
    }

    const validPayments = payments.filter((p) => Number(p.amount) > 0)
    const noRef = missingRequiredReference(paymentMethods, validPayments)
    if (noRef) {
      toast.error(`El método «${noRef.name}» exige el N° de operación o referencia`)
      return
    }
    // Ventas con total 0 (p. ej. solo bonificaciones/gratuitas) no requieren pago.
    const requiresPayment = roundSunat(payableTotal) > 0.009
    if (requiresPayment && validPayments.length === 0) { toast.error('Ingresa al menos un pago'); return }

    const branchId = saleBranchId
    if (!branchId) {
      toast.error('Seleccione una sucursal activa')
      return
    }

    setProcessing(true)
    try {
      const today = getTodayPeru()
      const sale = await salesService.create({
        branch_id: branchId,
        apply_service_charge: serviceChargeApplied ? true : undefined,
        contact_id: contactForCheckout?.id ?? null,
        contact_address_id: contactForCheckout ? contactAddressId : null,
        doc_type: selectedSeries.doc_type,
        series_id: seriesId,
        currency: 'PEN',
        cash_session_id: session?.id ?? null,
        issue_date: today,
        due_date: today,
        payments: validPayments.map((p) => ({
          method: p.method,
          amount: roundSunat(Number(p.amount)),
          destination_account_id: p.destination_account_id,
          reference: p.reference?.trim() || undefined,
        })),
        global_discount_mode: checkoutDiscountValue > 0 ? checkoutDiscountMode : undefined,
        global_discount_value: checkoutDiscountValue > 0 ? saleCalc.globalPayloadValue : undefined,
        items: cart.map((i) => {
          if (isManualCartLine(i)) {
            return {
              product_id: null,
              code: i.code,
              description: i.description,
              unit: i.unit,
              quantity: i.quantity,
              unit_price: i.unit_price,
              igv_affectation_type: i.igv_affectation_type || '10',
              price_includes_igv: i.price_includes_igv,
              modifiers_json: '',
              serials: [],
            }
          }
          const unitPrice = cartLineUnitPrice(i)
          return {
            product_id: i.product.id,
            // Variante elegida (ej. color): el backend descuenta el stock de esa presentación en
            // vez del agregado del producto cuando el producto tiene presentaciones con stock propio.
            presentation_id: presentationIdFromSelection(i.modifiers),
            // Unidad de venta elegida (Fase 7E), cuando la línea la usa. quantity/unit_price de
            // esta misma línea siguen siendo COMERCIALES (2, S/48) — nunca se convierten a
            // cantidad base ni se multiplican por el factor; eso lo hace el backend.
            sale_unit_id: i.sale_unit?.id,
            code: i.product.code,
            // Con presentación elegida el nombre la incluye: si no, el ticket/comprobante muestra
            // dos líneas "Pantalla" que solo se distinguen por el precio.
            description: descriptionWithPresentation(i.product.name, i.modifiers),
            // Siempre la unidad base del catálogo, aunque la línea use sale_unit_id: el campo
            // `unit` persistido se resuelve 100% server-side (ignora este string) y usa el código
            // propio de la SaleUnit cuando corresponde — ver resolveSaleItemUnitCode en
            // sale_service_calc.go y los tests de sale_unit_unit_code_test.go ("Corrección Unidad
            // Comercial Fiscal"). Este valor solo llena el campo requerido del payload.
            unit: i.product.unit,
            quantity: i.quantity,
            unit_price: unitPrice,
            igv_affectation_type: i.product.igv_affectation_type ?? '10',
            price_includes_igv: i.product.price_includes_igv ?? true,
            modifiers_json: catalogLineModifiersJson(i),
            // Vacío salvo en combos: el backend resuelve componentes, precio y stock.
            combo_json: catalogLineComboJson(i),
            serials: i.serials ?? [],
          }
        }),
      })
      setSuccessSale({
        id: sale.id,
        series: sale.series,
        number: sale.number,
        total: sale.total,
        clientEmail: contactForCheckout?.email?.trim(),
      })
      setPrintData(sale.print_data ? await enrichPrintDataWithSaleUnitNames(sale.print_data) : null)
      setReceiptModalOpen(true)
      const docLabel = docTypeShortLabel(sale.doc_type ?? selectedSeries.doc_type, selectedSunatCode)
      const docNum = formatSaleDocumentNumber(sale.series, sale.number)
      toast.success(`${docLabel} ${docNum} registrada`)
      setCheckoutOpen(false)
      resetCheckoutToDefaultDocType()
      setCart([])
      setPayments([])
      setCheckoutDiscountValue(0)
      setCheckoutDiscountMode('percent')
      // La búsqueda quedaba filtrando el catálogo (y sin texto visible en modo escáner) tras la venta.
      setQ('')
      // La cámara del escáner quedaba abierta detrás del recibo tras generar la venta.
      barcodeScan.closeScanner()
      void stock.refresh()
    } catch (e: unknown) {
      const rejected = stockErrorInfo(e, canViewStockInfo)
      if (rejected) {
        setServerStockMarks({ signature: cartSignature, byIndex: shortageMarks(rejected.shortages, canViewStockInfo) })
        void stock.refresh()
      }
      toast.error(rejected?.message ?? checkoutErrorMessage(e), { duration: 8000 })
    } finally { setProcessing(false) }
  }

  const openAddClientModal = (query = '') => {
    setNewClientQuery(query)
    setAddClientModal(true)
  }

  const cartCount = cart.length
  const branchSeriesMissing = Boolean(activeBranchId) && seriesMetaReady && !hasCheckoutSeries
  const posTablet = isTabletCapacitorDevice()

  if (cashSessionLoading || forceSkeleton) {
    // Antes del retraso anti-parpadeo se deja el hueco vacío (misma altura) en vez de un destello.
    return showPageSkeleton ? <PosPageSkeleton mode={productViewMode} /> : <div className="min-h-[50vh]" aria-busy="true" />
  }

  if (!session) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center">
        <ShoppingCart size={40} className="text-gray-300 mb-4" />
        <h3 className="text-xl font-bold text-gray-700">Caja cerrada</h3>
        <p className="text-gray-400 text-sm mt-1 mb-6">
          {canOpenCash ? 'Debes abrir la caja para usar el POS' : 'No tienes permiso para abrir caja. Pide a un usuario autorizado que la abra para usar el POS.'}
        </p>
        {canOpenCash && (
        <div className="flex items-center gap-3">
          <span className="text-sm text-gray-600">Balance inicial: S/</span>
          <MoneyAmountInput className="w-28 border border-gray-200 rounded-xl px-3 py-2 text-sm"
            value={openingBalance} onChange={setOpeningBalance} emptyWhenZero placeholder="0.00" />
          <button onClick={handleOpenSession} disabled={openingSession}
            className="px-5 py-2 bg-[rgb(var(--p600))] text-white rounded-xl text-sm font-medium hover:opacity-90 disabled:opacity-50">
            {openingSession ? 'Abriendo...' : 'Abrir caja'}
          </button>
        </div>
        )}
      </div>
    )
  }

  if (branchSeriesMissing) {
    return (
      <div className="max-w-lg mx-auto py-8 px-4">
        <BranchSeriesEmptyState />
      </div>
    )
  }

  const floatingCartButton =
    !cartModalOpen && typeof window !== 'undefined'
      ? createPortal(
          <button
            ref={cartBtnRef}
            type="button"
            onClick={() => cartCount > 0 && setCartModalOpen(true)}
            disabled={cartCount === 0}
            className={clsx(
              'pos-cart-fab fixed z-[105] touch-manipulation transition-transform',
              cartCount > 0 ? 'hover:bg-primary-700 active:scale-95' : 'pos-cart-fab--empty cursor-default',
            )}
            aria-label={cartCount > 0 ? `Abrir carrito, ${cartCount} artículos` : 'Carrito vacío'}
          >
            <ShoppingCart size={posTablet ? 32 : 28} strokeWidth={2.25} aria-hidden />
            {cartCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-[1.35rem] h-[1.35rem] px-1 flex items-center justify-center rounded-full bg-red-600 text-white text-[11px] font-bold ring-2 ring-white tabular-nums">
                {cartCount > 99 ? '99+' : cartCount}
              </span>
            )}
          </button>,
          document.body,
        )
      : null

  return (
    /* Altura: llena el <main> del layout, que ya es flex-1 con la altura resuelta. Antes
       restaba 9.5rem del viewport a ojo (header + barra superior + gutters); como esas
       alturas cambian por breakpoint, la resta no cuadraba y sobraba hueco abajo.
       El +N compensa el margen negativo con el que la vista sangra el padding del main. */
    <div className="pos-layout -m-2 flex h-[calc(100%+1rem)] min-h-[28rem] flex-col overflow-hidden pt-2 sm:-m-3 sm:h-[calc(100%+1.5rem)] sm:pt-3 md:-m-4 md:h-[calc(100%+2rem)] md:pt-3">
      {/* Columna izquierda: catálogo */}
      <div className="flex w-full min-w-0 max-w-full flex-1 flex-col min-h-0 overflow-hidden">
        {/* Filtro categorías */}
        <div className="flex w-full gap-1.5 overflow-x-auto pb-2 pt-0.5 min-w-0 shrink-0 scroll-drag-x mb-2">
          <button
            type="button"
            onClick={() => setSelectedCat(null)}
            className={clsx(
              'shrink-0 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors border',
              selectedCat === null
                ? 'bg-primary-600 text-white border-primary-600'
                : 'bg-white text-stone-600 border-stone-200 hover:bg-stone-100',
            )}
          >
            Todas
          </button>
          <div
            ref={categoriesScrollRef}
            className="flex gap-1.5 overflow-x-auto overflow-y-hidden min-w-0 flex-1 select-none cursor-grab active:cursor-grabbing"
            onTouchStart={e => onCategoriesPointerDown(e.touches[0].clientX)}
            onTouchMove={e => {
              e.preventDefault()
              onCategoriesPointerMove(e.touches[0].clientX)
            }}
            onMouseDown={handleCategoriesMouseDown}
            style={{ touchAction: 'pan-x' }}
          >
            {categories.map(c => (
              <button
                key={c.id}
                type="button"
                data-cat-id={c.id}
                onClick={e => onCategoryClick(e, () => setSelectedCat(c.id))}
                className={clsx(
                  'shrink-0 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors border whitespace-nowrap',
                  selectedCat === c.id
                    ? 'bg-primary-600 text-white border-primary-600'
                    : 'bg-white text-stone-600 border-stone-200 hover:bg-stone-100',
                )}
              >
                {c.name}
              </button>
            ))}
          </div>
          {categories.length > 0 && (
            <button
              type="button"
              onClick={() => setCategoriesModalOpen(true)}
              title="Ver todas las categorías"
              aria-label="Ver todas las categorías"
              className="shrink-0 flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium border border-primary-600 bg-white text-primary-700 hover:bg-primary-50 transition-colors"
            >
              <LayoutGrid size={14} aria-hidden />
              <span className="hidden sm:inline">Todas</span>
            </button>
          )}
        </div>

        {/* Panel de productos (mismo diseño que POS restaurante) */}
        <div className="flex w-full max-w-full min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-stone-200/80 bg-white shadow-sm sm:rounded-2xl">
          <div className="px-2 py-1.5 sm:px-3 sm:py-2 border-b border-stone-100 shrink-0">
            <div className="flex items-center gap-2">
              <div className="relative flex-1 min-w-0 flex items-center">
                {barcodeScan.scannerMode ? (
                  <ScanBarcode size={16} className="absolute left-2.5 text-primary-600 pointer-events-none" aria-hidden />
                ) : (
                  <Search size={16} className="absolute left-2.5 text-stone-400 pointer-events-none" aria-hidden />
                )}
                <input
                  ref={barcodeScan.searchInputRef}
                  type="search"
                  className={clsx(
                    'w-full rounded-xl border bg-white py-1.5 pl-8 pr-3 text-sm text-stone-800 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:border-primary-400',
                    barcodeScan.scannerMode
                      ? 'border-primary-300 focus:ring-primary-500/40'
                      : 'border-stone-200 focus:ring-primary-500/30',
                  )}
                  placeholder={
                    barcodeScan.scannerMode
                      ? barcodeScan.usingCameraNow
                        ? 'Cámara activa — apunta al código'
                        : 'Escanear con lector físico…'
                      : 'Buscar producto...'
                  }
                  value={q}
                  onChange={e => setQ(e.target.value)}
                  onKeyDown={barcodeScan.handleSearchKeyDown}
                  inputMode={barcodeScan.captureInputMode}
                  autoComplete="off"
                />
                {(loadingProducts || barcodeScan.scanProcessing) && (
                  <div className="absolute right-2.5 h-4 w-4 border-2 border-primary-500 border-t-transparent rounded-full animate-spin" aria-hidden />
                )}
              </div>
              <ScannerModeControl
                active={barcodeScan.scannerMode}
                mode={barcodeScan.usingCameraNow ? 'camera' : 'reader'}
                canUseCamera={barcodeScan.useCameraBarcodeScanner}
                onSelect={barcodeScan.selectScannerMode}
                softKeyboard={barcodeScan.softKeyboard}
                onToggleSoftKeyboard={barcodeScan.toggleSoftKeyboard}
              />
              <PosProductViewModeToggle mode={productViewMode} onChange={changeProductViewMode} />
            </div>
          </div>

          <div
            ref={productsScrollRef}
            className="flex-1 min-h-0 w-full overflow-y-auto p-1.5 sm:p-3 md:min-h-[280px]"
            style={{ containerType: 'inline-size' }}
          >
            {loadingProducts && products.filter(p => p.active).length === 0 ? (
              showGridSkeleton ? <PosProductGridSkeleton mode={productViewMode} /> : <div className="min-h-[50vh]" aria-busy="true" />
            ) : (
              // grid-template-columns con auto-fill + container query units (CSS puro, sin
              // JS/ResizeObserver): el layout tiene sidebar + grilla + carrito lado a lado, así
              // que el ancho REAL disponible para la grilla no tiene relación directa con el
              // ancho del viewport — breakpoints de Tailwind (atados al viewport) seguían
              // viéndose amontonados en pantallas medianas aunque el viewport ya fuera "grande".
              //
              // Un primer intento topó el ancho máximo de la grilla en px fijos para no pasar
              // de 6 columnas — funcionaba, pero por debajo de esa 6ª columna quedaba un hueco
              // vacío enorme en pantallas anchas (reportado): las columnas dejaban de crecer en
              // vez de estirarse a ocupar el espacio real. La solución real es que el ancho
              // MÍNIMO de cada columna escale con el contenedor: `100cqw` = 1% del ancho del
              // contenedor con `container-type: inline-size` (ver el div padre) — dividido
              // entre 6 le da a auto-fill un mínimo que, en un contenedor ancho, ya ES la 6ª
              // parte del espacio real (nunca cabe una 7ª columna, y las 6 sí se estiran a
              // ocupar todo el ancho). `max(100px, …)` es el piso en pantallas angostas, donde
              // ese cálculo daría columnas más chicas que lo legible — ahí manda el mínimo fijo
              // y auto-fill reduce la cantidad de columnas en su lugar.
              <div
                key={cascadeRun}
                ref={setGridEl}
                className={clsx(
                  'w-full',
                  productViewMode === 'list' ? 'flex flex-col gap-1.5' : 'grid gap-2.5 justify-items-stretch',
                )}
                style={
                  productViewMode === 'list'
                    ? undefined
                    : { gridTemplateColumns: 'repeat(auto-fill, minmax(max(100px, calc((100cqw - 70px) / 6)), 1fr))' }
                }
              >
                {products.filter(p => p.active).map((p, idx) => {
                  const imgUrl = getProductImageUrl(p.image_url)
                  // Agotado: se muestra deshabilitado (no se oculta) para que el cajero sepa por qué.
                  const soldOut = isSoldOut(stock.map.get(p.id))
                  const soldOutBadge = (
                    <span className="rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-red-700">Agotado</span>
                  )
                  const configBadge = productConfigurationBadge(p)
                  // Un producto con presentaciones suele tener sale_price 0 (el precio real vive en
                  // cada presentación): se muestra la más barata en vez de "Desde S/ 0.00".
                  const shownPrice =
                    p.has_variants && p.min_presentation_price !== undefined && !(Number(p.sale_price) > 0)
                      ? Number(p.min_presentation_price)
                      : Number(p.sale_price)
                  const priceLabel = `${productNeedsSaleConfiguration(p) ? 'Desde ' : ''}${formatMoney(shownPrice)}`
                  const onPick = (e: React.MouseEvent<HTMLButtonElement>) => {
                    const visual = (e.currentTarget as HTMLElement).querySelector(
                      '[data-product-visual]',
                    ) as HTMLElement | null
                    addToCart(p, visual ?? e.currentTarget)
                  }
                  // Misma tarjeta en lenguaje visual (borde, hover, foco); cambia la disposición.
                  const shell =
                    'group border border-stone-200 bg-stone-50/50 text-left transition-all duration-200 hover:border-primary-400 hover:shadow-md hover:shadow-primary-100/50 hover:bg-white focus:outline-none focus:ring-2 focus:ring-primary-400/50'

                  // Cascada diagonal: retraso = (fila + columna) * paso, con tope. Solo las primeras tarjetas.
                  const cols = productViewMode === 'list' ? 1 : gridCols
                  const cascading = idx < cascadeCount.current
                  const cascadeStyle = cascading
                    ? ({ '--d': `${Math.min(POS_CASCADE_CAP_MS, (Math.floor(idx / cols) + (idx % cols)) * POS_CASCADE_STEP_MS)}ms` } as React.CSSProperties)
                    : undefined

                  if (productViewMode === 'list') {
                    return (
                      <button
                        key={p.id}
                        style={cascadeStyle}
                        type="button"
                        onClick={onPick}
                        disabled={soldOut}
                        className={clsx(shell, 'flex items-center gap-3 rounded-xl p-2 active:scale-[0.99]', soldOut && 'cursor-not-allowed opacity-60', cascading && 'pos-cascade-item')}
                      >
                        <div
                          data-product-visual
                          className="relative h-12 w-12 shrink-0 overflow-hidden rounded-lg bg-stone-200/80"
                        >
                          {imgUrl ? (
                            <img
                              src={imgUrl}
                              alt={p.name}
                              className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                              loading="lazy"
                              decoding="async"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center text-stone-400">
                              <Package className="h-5 w-5" aria-hidden />
                            </div>
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="line-clamp-2 text-xs font-medium leading-tight text-stone-800">
                            {p.name}
                          </p>
                          {configBadge ? (
                            <p className="mt-0.5 line-clamp-1 text-[9px] leading-tight text-[rgb(var(--p700))]">
                              {configBadge}
                            </p>
                          ) : null}
                        </div>
                        {soldOut && soldOutBadge}
                        <p className="shrink-0 text-xs font-semibold tabular-nums text-primary-600">
                          {priceLabel}
                        </p>
                      </button>
                    )
                  }

                  // Botones de info rápida (stock/compra/precio): stopPropagation porque viven
                  // dentro de la misma tarjeta que agrega al carrito con un click — sin esto,
                  // tocarlos también metería el producto al carrito.
                  const openInfo = (mode: PosProductInfoMode) => (e: React.MouseEvent) => {
                    e.stopPropagation()
                    setProductInfo({ mode, product: p })
                  }

                  return (
                    <div key={p.id} style={cascadeStyle} className={clsx(shell, 'rounded-xl overflow-hidden flex flex-col', cascading && 'pos-cascade-item')}>
                      <button
                        type="button"
                        onClick={onPick}
                        disabled={soldOut}
                        className={clsx(
                          'text-left active:scale-[0.98] flex-1 flex flex-col focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400/50 rounded-t-xl',
                          soldOut && 'cursor-not-allowed opacity-60',
                        )}
                      >
                        <div data-product-visual className="aspect-square bg-stone-200/80 relative overflow-hidden">
                          {imgUrl ? (
                            <img
                              src={imgUrl}
                              alt={p.name}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                              loading="lazy"
                              decoding="async"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-stone-400">
                              <Package className="w-8 h-8" aria-hidden />
                            </div>
                          )}
                          {soldOut && <span className="absolute left-1.5 top-1.5">{soldOutBadge}</span>}
                        </div>
                        <div className="p-2 flex-1">
                          <p className="font-medium text-stone-800 text-xs leading-tight line-clamp-2 min-h-[2rem]">
                            {p.name}
                          </p>
                          {configBadge ? (
                            <p className="text-[9px] text-[rgb(var(--p700))] leading-tight mt-0.5 line-clamp-1">
                              {configBadge}
                            </p>
                          ) : null}
                          <p className="text-primary-600 font-semibold text-xs mt-1 tabular-nums">
                            {priceLabel}
                          </p>
                        </div>
                      </button>
                      <div className="flex border-t border-stone-200 divide-x divide-stone-200">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            setProductPreview(p)
                          }}
                          title="Ver producto"
                          aria-label="Ver producto ampliado"
                          className="flex-1 flex items-center justify-center py-1.5 text-stone-500 hover:text-primary-600 hover:bg-primary-50"
                        >
                          <Eye size={13} aria-hidden />
                        </button>
                        {canViewStockInfo && (
                          <button
                            type="button"
                            onClick={openInfo('stock')}
                            title="Stock por sucursal"
                            aria-label="Ver stock por sucursal"
                            className="flex-1 flex items-center justify-center py-1.5 text-stone-500 hover:text-primary-600 hover:bg-primary-50"
                          >
                            <Boxes size={13} aria-hidden />
                          </button>
                        )}
                        {canViewCostInfo && (
                          <button
                            type="button"
                            onClick={openInfo('purchase')}
                            title="Costo del producto"
                            aria-label="Ver costo del producto"
                            className="flex-1 flex items-center justify-center py-1.5 text-stone-500 hover:text-primary-600 hover:bg-primary-50"
                          >
                            <DollarSign size={13} aria-hidden />
                          </button>
                        )}
                        {canViewPricesInfo && (
                          <button
                            type="button"
                            onClick={openInfo('price')}
                            title="Precios"
                            aria-label="Ver precios"
                            className="flex-1 flex items-center justify-center py-1.5 text-stone-500 hover:text-primary-600 hover:bg-primary-50"
                          >
                            <Tag size={13} aria-hidden />
                          </button>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
            {canLoadMoreProducts && (
              <div ref={loadMoreSentinelRef} className="flex items-center justify-center py-4">
                {loadingMoreProducts && (
                  <div className="inline-block w-5 h-5 border-2 border-primary-500 border-t-transparent rounded-full animate-spin" aria-hidden />
                )}
              </div>
            )}
            {!loadingProducts && products.filter(p => p.active).length === 0 && (
              <div className="py-8 text-center text-stone-400 text-xs sm:text-sm">
                No hay productos con este filtro.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Columna derecha: carrito (solo landscape ancho) */}
      <div
        ref={desktopCartRef}
        className="pos-cart-sidebar md:w-80 lg:w-[22rem] md:min-h-0 md:h-full md:max-h-full md:flex-shrink-0 flex-col bg-white rounded-2xl shadow-sm border border-stone-200/80 overflow-hidden"
      >
        <div className="px-4 py-3 border-b border-gray-100 shrink-0">
          {renderCartHeader()}
        </div>
        <ul className="flex-1 min-h-0 overflow-y-auto overscroll-contain list-none m-0 p-0">
          {cart.length === 0 ? (
            <li className="flex flex-col items-center justify-center h-full min-h-[12rem] text-center py-10">
              <ShoppingCart size={28} className="text-gray-300 mb-2" />
              <p className="text-gray-400 text-sm">Carrito vacío</p>
            </li>
          ) : (
            renderCartLines()
          )}
        </ul>
        <div className="p-3 border-t border-gray-100 space-y-2 shrink-0 bg-white">
          <button
            type="button"
            onClick={() => setManualProductOpen(true)}
            className="w-full inline-flex items-center justify-center gap-1 py-2 border border-amber-300 bg-amber-50 text-amber-900 rounded-xl text-xs font-semibold hover:bg-amber-100"
          >
            <Plus size={14} /> Producto manual
          </button>
        {cart.length > 0 && (
          <>
            {totalsByAfectacion.gravado.total > 0 && (
              <>
                <div className="flex justify-between text-xs text-gray-500"><span>Op. gravada – Subtotal</span><span>S/ {totalsByAfectacion.gravado.subtotal.toFixed(2)}</span></div>
                <div className="flex justify-between text-xs text-gray-500"><span>Op. gravada – IGV</span><span>S/ {totalsByAfectacion.gravado.taxAmount.toFixed(2)}</span></div>
              </>
            )}
            {totalsByAfectacion.exonerado.total > 0 && (
              <div className="flex justify-between text-xs text-gray-500"><span>Op. exonerada</span><span>S/ {totalsByAfectacion.exonerado.total.toFixed(2)}</span></div>
            )}
            {totalsByAfectacion.inafecto.total > 0 && (
              <div className="flex justify-between text-xs text-gray-500"><span>Op. inafecta</span><span>S/ {totalsByAfectacion.inafecto.total.toFixed(2)}</span></div>
            )}
            {totalsByAfectacion.exportacion.total > 0 && (
              <div className="flex justify-between text-xs text-gray-500"><span>Op. exportación</span><span>S/ {totalsByAfectacion.exportacion.total.toFixed(2)}</span></div>
            )}
            {serviceChargeValue > 0 && (
              <div className="flex justify-between text-xs text-gray-500"><span>{serviceChargeLabel(serviceChargeCfg.rate)}</span><span>{formatMoney(serviceChargeValue)}</span></div>
            )}
            <div className="flex justify-between font-bold text-gray-800"><span>Total</span><span>{formatMoney(displayCartTotal)}</span></div>
            <button
              type="button"
              onClick={openCheckout}
              disabled={branchSeriesMissing}
              className="w-full flex items-center justify-center gap-2 py-2.5 bg-[rgb(var(--p600))] text-white rounded-xl text-sm font-bold hover:opacity-90 disabled:opacity-50"
            >
              Cobrar <ChevronRight size={15} />
            </button>
          </>
        )}
        </div>
      </div>

      {/* Botón flotante de carrito (portrait / móvil) */}
      {floatingCartButton}

      <FlyToCartLayer />

      {/* Panel carrito móvil (bottom sheet) */}
      <PosMobileCartDrawer
        open={cartModalOpen}
        onClose={() => setCartModalOpen(false)}
        itemCount={cartCount}
        // Con la cámara abierta (compact, ~32dvh arriba) el carrito no puede crecer hasta
        // 88dvh como de costumbre: quedaba tapado/recortado detrás de la cámara.
        maxHeightDvh={barcodeScan.cameraScannerOpen ? 62 : undefined}
        footer={
          <div className="p-3 sm:p-4 border-t border-gray-100 space-y-2 shrink-0 bg-white pb-[max(0.75rem,var(--safe-bottom))]">
            <button
              type="button"
              onClick={() => setManualProductOpen(true)}
              className="w-full inline-flex items-center justify-center gap-1 py-2.5 border border-amber-300 bg-amber-50 text-amber-900 rounded-xl text-xs font-semibold hover:bg-amber-100"
            >
              <Plus size={14} /> Producto manual
            </button>
            {cart.length > 0 && (
              <>
                {totalsByAfectacion.gravado.total > 0 && (
                  <>
                    <div className="flex justify-between text-xs text-gray-500">
                      <span>Op. gravada – Subtotal</span>
                      <span>S/ {totalsByAfectacion.gravado.subtotal.toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between text-xs text-gray-500">
                      <span>Op. gravada – IGV</span>
                      <span>S/ {totalsByAfectacion.gravado.taxAmount.toFixed(2)}</span>
                    </div>
                  </>
                )}
                {totalsByAfectacion.exonerado.total > 0 && (
                  <div className="flex justify-between text-xs text-gray-500">
                    <span>Op. exonerada</span>
                    <span>S/ {totalsByAfectacion.exonerado.total.toFixed(2)}</span>
                  </div>
                )}
                {totalsByAfectacion.inafecto.total > 0 && (
                  <div className="flex justify-between text-xs text-gray-500">
                    <span>Op. inafecta</span>
                    <span>S/ {totalsByAfectacion.inafecto.total.toFixed(2)}</span>
                  </div>
                )}
                {totalsByAfectacion.exportacion.total > 0 && (
                  <div className="flex justify-between text-xs text-gray-500">
                    <span>Op. exportación</span>
                    <span>S/ {totalsByAfectacion.exportacion.total.toFixed(2)}</span>
                  </div>
                )}
                {serviceChargeValue > 0 && (
                  <div className="flex justify-between text-xs text-gray-500">
                    <span>{serviceChargeLabel(serviceChargeCfg.rate)}</span>
                    <span>{formatMoney(serviceChargeValue)}</span>
                  </div>
                )}
                <div className="flex justify-between font-bold text-gray-800 text-base">
                  <span>Total</span>
                  <span>{formatMoney(displayCartTotal)}</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setCartModalOpen(false)
                    openCheckout()
                  }}
                  disabled={branchSeriesMissing}
                  className="w-full flex items-center justify-center gap-2 py-3 bg-[rgb(var(--p600))] text-white rounded-xl text-sm font-bold hover:opacity-90 disabled:opacity-50"
                >
                  Cobrar <ChevronRight size={15} />
                </button>
              </>
            )}
          </div>
        }
      >
        {cart.length > 0 && (
          <div className="px-4 py-2 border-b border-gray-100 shrink-0 flex justify-end">
            <button
              type="button"
              onClick={emptyCart}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-red-600 hover:bg-red-50 transition-colors"
            >
              <Trash2 size={13} />
              Vaciar
            </button>
          </div>
        )}
        <ul className="flex-1 min-h-[min(50dvh,22rem)] overflow-y-auto overscroll-contain list-none m-0 p-0">
          {cart.length === 0 ? (
            <li className="flex flex-col items-center justify-center text-center py-16 px-4">
              <ShoppingCart size={36} className="text-gray-300 mb-3" />
              <p className="text-gray-400 text-sm">Carrito vacío</p>
            </li>
          ) : (
            renderCartLines()
          )}
        </ul>
      </PosMobileCartDrawer>

      {/* Modal configurar producto (presentaciones, extras, series, unidades de venta) */}
      <ProductConfigureModal
        product={productToConfigure}
        branchId={saleBranchId}
        stock={{
          availability: stock.map,
          lines: cartStockLines,
          usedSerials: cart.flatMap((l) => (isCatalogCartLine(l) ? l.serials ?? [] : [])),
          block: true,
          canViewStock: canViewStockInfo,
        }}
        enableSaleUnits
        onClose={() => setProductToConfigure(null)}
        onConfirm={handleConfigureConfirm}
      />

      <WeightQuantityModal
        product={productToWeigh}
        maxQuantity={productToWeigh ? maxQuantity(stock.map, cartStockLines, { productId: productToWeigh.id, quantity: 1 }) : null}
        canViewStock={canViewStockInfo}
        onClose={() => setProductToWeigh(null)}
        onConfirm={handleConfigureConfirm}
      />

      <ComboConfigureModal
        product={comboToConfigure}
        stock={{ branchId: saleBranchId, lines: cartStockLines, block: true, canViewStock: canViewStockInfo }}
        onClose={() => setComboToConfigure(null)}
        onConfirm={(line) => {
          handleConfigureConfirm(line)
          setComboToConfigure(null)
        }}
      />

      <QuickContactCreateModal
        open={addClientModal}
        onClose={() => {
          setAddClientModal(false)
          setNewClientQuery('')
        }}
        stacked
        defaultDocType={
          /^\d{11}$/.test(newClientQuery.trim())
            ? '6'
            : /^\d{8}$/.test(newClientQuery.trim())
              ? '1'
              : isFacturaDocType(docType, selectedSeries?.sunat_code)
                ? '6'
                : '1'
        }
        defaultDocNumber={/^\d{8}$|^\d{11}$/.test(newClientQuery.trim()) ? newClientQuery.trim() : undefined}
        defaultBusinessName={
          newClientQuery.trim() && !/^\d{8}$|^\d{11}$/.test(newClientQuery.trim())
            ? newClientQuery.trim()
            : undefined
        }
        onCreated={(contact) => {
          setContacts((prev) => [...prev, contact])
          setContactId(contact.id)
          setNewClientQuery('')
        }}
      />

      <POSCheckoutModal
        open={checkoutOpen}
        onClose={() => setCheckoutOpen(false)}
        loading={processing}
        rawTotal={rawSubtotalGlobal}
        payableTotal={payableTotal}
        serviceCharge={
          serviceChargeCfg.enabled
            ? { rate: serviceChargeCfg.rate, amount: serviceChargeValue, applied: applyServiceCharge, onToggle: setApplyServiceCharge }
            : undefined
        }
        discountBase={checkoutDiscountAmount}
        discountMode={checkoutDiscountMode}
        discountValue={checkoutDiscountValue}
        onDiscountModeChange={setCheckoutDiscountMode}
        onDiscountValueChange={setCheckoutDiscountValue}
        igvAmount={taxGlobal}
        series={checkoutSeries}
        seriesId={seriesId}
        docType={docType}
        onSeriesChange={(id, dt) => {
          setSeriesId(id)
          setDocType(dt)
        }}
        contactId={effectiveContactId}
        contacts={contacts}
        onContactChange={(id) => { setContactId(id); setContactAddressId(null) }}
        contactAddressId={contactAddressId}
        onContactAddressChange={setContactAddressId}
        onAddContact={openAddClientModal}
        onPreferVariosContact={() => {
          // setContactId siempre, aunque no exista Varios: si no, arrastra el cliente anterior.
          setContactId(pickVariosContactId(contacts))
        }}
        onRequireRucContact={() => setContactId(null)}
        paymentMethods={checkoutPaymentMethods}
        payments={payments}
        onPaymentsChange={setPayments}
        onConfirm={handleCheckout}
        confirmDisabled={!checkoutContactIsValid(selectedContact, docType, selectedSeries?.sunat_code) || !seriesId}
        allowDiscount
        sunatEnabled={sunatEnabled}
        billingModule={billingModule}
        canFactura={canFactura}
      />

      {/* Modal de éxito con opciones de impresión */}
      <ReceiptPrintModal
        open={receiptModalOpen && !!successSale}
        onClose={() => { setReceiptModalOpen(false); setSuccessSale(null); setPrintData(null) }}
        printData={printData}
        saleId={successSale?.id}
        defaultEmail={successSale?.clientEmail ?? printData?.client?.email ?? ''}
        saleNumber={successSale ? (successSale.number?.includes('-') ? successSale.number : `${successSale.series}-${String(successSale.number).padStart(8, '0')}`) : undefined}
        total={successSale?.total}
      />

      <ManualProductModal
        open={manualProductOpen}
        onClose={() => setManualProductOpen(false)}
        onAdd={addManualToCart}
      />

      <PosProductPreviewModal
        open={productPreview != null}
        onClose={() => setProductPreview(null)}
        product={productPreview}
      />

      <PosProductInfoModal
        open={productInfo != null}
        onClose={() => setProductInfo(null)}
        mode={productInfo?.mode ?? null}
        product={productInfo?.product ?? null}
      />

      <BarcodeScannerModal
        open={barcodeScan.cameraScannerOpen}
        onClose={barcodeScan.closeScanner}
        onScan={barcodeScan.handleBarcodeScan}
        busy={barcodeScan.scanProcessing}
        title="Escanear producto"
        subtitle="Apunta al código de barras"
        footerHint="El producto se agregará al carrito al detectar el código"
        variant="compact"
      />

      <PosCategoriesModal
        open={categoriesModalOpen}
        onClose={() => setCategoriesModalOpen(false)}
        categories={categories}
        selectedCat={selectedCat}
        onSelect={setSelectedCat}
      />
    </div>
  )
}
