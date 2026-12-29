import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { Plus, Pencil, Search, ToggleLeft, ToggleRight, ChevronDown, ChevronRight, Package, Upload, Download, Layers, RefreshCw, FileSpreadsheet, ScanBarcode, Barcode, Tags, Trash2, CheckCircle, Eye, EyeOff, Loader2, Tag, SlidersHorizontal, X, Store } from 'lucide-react'
import { ProductImportModal } from '@/components/products/ProductImportModal'
import { InitialSerialsModal } from '@/components/products/InitialSerialsModal'
import { checkSerials, resizeSerials, MAX_INITIAL_SERIALS } from '@/utils/initialSerials'
import { ProductPriceUpdateModal } from '@/components/products/ProductPriceUpdateModal'
import { BulkDeleteProductsPinModal } from '@/components/products/BulkDeleteProductsPinModal'
import { MoneyAmountInput } from '@/components/pos/MoneyAmountInput'
import { ProductPresentationsModal } from '@/components/products/ProductPresentationsModal'
import { SaleUnitsModal } from '@/components/products/SaleUnitsModal'
import { ProductAttributesModal } from '@/components/products/ProductAttributesModal'
import { ProductBranchPricesPanel } from '@/components/products/ProductBranchPricesPanel'
import { ModifierOptionsEditor } from '@/components/modifiers/ModifierOptionsEditor'
import { productsService, getProductImageUrl, type Product, type Category, type Brand, type Unit, type CreateProductInput, type ModifierGroup, type ProductCatalogType, type ProductPresentation, type BulkDeleteProductsResult } from '@/services/products.service'
import { createEmptyOptionDraft, draftsFromApiOptions, optionDraftsToPayload, validateOptionDrafts, type ModifierOptionDraft } from '@/utils/modifierOptionText'
import {
  QUANTITY_MAX_DECIMALS,
  productUnitFormDisplayName,
  unitAllowsDecimals,
} from '@/constants/sunatUnits'
import { weightKindOfUnit } from '@/components/pos/WeightQuantityModal'
import { inventoryService, type StockByBranch } from '@/services/inventory.service'
import { StockAdjustmentModal } from '@/components/inventory/StockAdjustmentModal'
import { companyService } from '@/services/company.service'
import RequireModule from '@/components/ui/RequireModule'
import { PlanLimitBanner } from '@/components/ui/PlanLimitBanner'
import { Modal } from '@/components/ui/Modal'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { SearchSelect, MIN_OPTIONS_FOR_SEARCH } from '@/components/ui/SearchSelect'
import { useBarcodeFieldScanner } from '@/hooks/useBarcodeFieldScanner'
import { BarcodeScannerModal } from '@/components/barcode/BarcodeScannerModal'
import { ScannerModeControl } from '@/components/barcode/ScannerModeControl'
import { useBranch } from '@/contexts/BranchContext'
import { useAuth } from '@/contexts/AuthContext'
import { useCatalogAccess } from '@/hooks/useCatalogAccess'
import { categoriesForProduct, categoryLabel, categoryProductConflict } from '@/utils/categoryBranch'
import { useBranchWriteGuard } from '@/hooks/useBranchWriteGuard'
import { clsx } from 'clsx'
import ProductGalleryEditor from '@/components/products/ProductGalleryEditor'
import { productTypeCaps } from './productTypeCapabilities'
import {
  formatExpiryDisplay,
  getProductExpiryStatus,
  PRODUCT_EXPIRY_BADGE_CLASS,
} from '@/utils/productExpiry'
import { exportCatalogProductsToExcel, type CatalogExportRow } from '@/utils/catalogProductImport'
import { exportProductBarcodesToPdf } from '@/utils/productBarcodePdf'
import { ProductLabelsModal } from '@/components/products/ProductLabelsModal'

import {
  PRODUCT_IGV_AFFECTATION_OPTIONS,
  isGravadoIgv,
} from '@/constants/igvAffectation'
import { formatNumber, formatQty, formatCount } from '@/utils/formatNumber'

/** Código interno de 6 caracteres (letras A–Z y dígitos); el valor se puede sustituir manualmente. */
function generateRandomProductCode(length = 6): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
  const bytes = new Uint8Array(length)
  crypto.getRandomValues(bytes)
  let s = ''
  for (let i = 0; i < length; i++) s += chars[bytes[i]! % chars.length]
  return s
}

function validateProductImageFile(file: File): string | null {
  if (!file.type.startsWith('image/')) return 'Selecciona una imagen (JPG, PNG o WebP)'
  if (file.size > 5 * 1024 * 1024) return 'La imagen no debe superar 5 MB'
  return null
}

function emptyForm(pageMode: ProductCatalogType, units: Unit[] = []): CreateProductInput {
  const defaultCode = pageMode === 'service' ? 'ZZ' : 'NIU'
  const defaultUnitId = units.find((u) => u.code === defaultCode)?.id ?? null
  if (pageMode === 'service') {
    return {
      name: '',
      type: 'service',
      unit: 'ZZ',
      unit_id: defaultUnitId,
      sale_price: 0,
      purchase_price: 0,
      igv_affectation_type: '10',
      price_includes_igv: true,
      manage_stock: false,
      min_stock: 0,
      has_expiry_date: false,
      expiry_date: null,
      is_restaurant: false,
      show_in_digital_catalog: false,
      category_id: null,
      brand_id: null,
      code: '',
      description: '',
      image_url: '',
      manage_series: false,
      has_variants: false,
      has_modifiers: false,
      modifier_group_ids: [],
    }
  }
  return {
    name: '',
    type: 'product',
    unit: 'NIU',
    unit_id: defaultUnitId,
    sale_price: 0,
    purchase_price: 0,
    igv_affectation_type: '10',
    price_includes_igv: true,
    manage_stock: false,
    min_stock: 0,
    has_expiry_date: false,
    expiry_date: null,
    is_restaurant: false,
    show_in_digital_catalog: false,
    preparation_area: '',
    category_id: null,
    brand_id: null,
    code: '',
    description: '',
    image_url: '',
    manage_series: false,
    has_variants: false,
    has_modifiers: false,
    modifier_group_ids: [],
    initial_stock: undefined,
    initial_serials: undefined,
  }
}

const PER_PAGE_OPTIONS = [10, 25, 50, 100] as const

/** "kg" / "L" cuando la unidad base es KGM / LTR (venta por peso/volumen en el POS); null en el resto. */
function weightUnitShort(unit: string | undefined | null): string | null {
  const k = weightKindOfUnit(unit)
  return k === 'mass' ? 'kg' : k === 'volume' ? 'L' : null
}

/** Layout del modal crear/editar producto: siempre 2 columnas (Unidad/Categoría, Precio venta/
 * compra, etc.), incluso en pantallas angostas — a pedido del usuario (14-sep-2026), no debe
 * colapsar a una sola columna en móvil. */
const PRODUCT_FORM_GRID = 'grid grid-cols-2 gap-3 sm:gap-4'
const PRODUCT_FORM_INPUT =
  'w-full min-w-0 border border-gray-200 rounded-xl px-3 py-2.5 sm:py-2 text-base sm:text-sm outline-none focus:ring-2 focus:ring-[rgb(var(--p200))] focus:border-[rgb(var(--p400))]'
// Ancho mayor que antes (lg:max-w-3xl): el modal ahora unifica alta/edición + Unidades de venta/
// Atributos/Stock en pestañas (antes eran modales separados), necesita más aire para las tablas
// de SaleUnitsEditor/ProductAttributesEditor.
const PRODUCT_FORM_MODAL_CLASS =
  'w-full max-w-none sm:max-w-2xl lg:max-w-4xl max-h-[min(92dvh,880px)] !overflow-hidden flex flex-col gap-0 !p-0'

const PREPARATION_AREAS = [
  { value: '', label: 'Sin área' },
  { value: 'cocina', label: 'Cocina' },
  { value: 'bar', label: 'Bar' },
  { value: 'barra', label: 'Barra' },
  { value: 'postres', label: 'Postres' },
  { value: 'otro', label: 'Otro' },
] as const

type AdvancedTab = 'general' | 'modificadores' | 'unidades' | 'atributos' | 'stock'

export default function ProductsPage() {
  return (
    <RequireModule moduleKey="products">
      <ProductsContent pageMode="product" />
    </RequireModule>
  )
}

export function ProductsContent({ pageMode }: { pageMode: ProductCatalogType }) {
  const { activeBranchId, activeBranch, isAllBranches } = useBranch()
  const { hasPermission } = useAuth()
  // Mismos permisos que exige el servidor. Catálogo GLOBAL (crear, importar, editar datos, activar, eliminar, imágenes,
  // acciones masivas globales) = products.create/edit/delete + products.manage_global. Lo comercial POR SUCURSAL
  // (precio por sucursal, asignar a sucursal, actualizar precios de la sucursal) = products.edit a secas.
  const catalog = useCatalogAccess()
  const { canWrite: canWriteNow } = useBranchWriteGuard()
  const canDeleteProducts = catalog.canDeleteGlobal
  const canCreateProducts = catalog.canCreateGlobal
  const canEditProducts = catalog.canEditGlobal
  const canEditBranchData = catalog.canEditBranchData
  // El precio por sucursal se fija por permiso, sin depender de la sucursal activa ni del modo "Todas".
  const canEditBranchPrices = hasPermission('products.edit') || hasPermission('products.create')
  const canSelectRows = canDeleteProducts || canEditProducts || canEditBranchData
  const canAdjustStock = canWriteNow && hasPermission('inventory.adjust')
  // Sin products.view_cost el servidor omite el costo y no deja pisarlo al guardar: no se muestra el campo.
  const canViewCost = hasPermission('products.view_cost')
  const [products, setProducts] = useState<Product[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [brands, setBrands] = useState<Brand[]>([])
  const [units, setUnits] = useState<Unit[]>([])
  const [modifierGroups, setModifierGroups] = useState<ModifierGroup[]>([])
  const [loading, setLoading] = useState(true)
  const [q, setQ] = useState('')
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set())
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false)
  const [bulkActionInProgress, setBulkActionInProgress] = useState(false)
  const [bulkToggleOpen, setBulkToggleOpen] = useState(false)
  /** Acción masiva "Asignar a sucursal…" (tenant_product_branches). */
  const [bulkBranchesOpen, setBulkBranchesOpen] = useState(false)
  const [bulkBranchIds, setBulkBranchIds] = useState<number[]>([])
  const [bulkBranchMode, setBulkBranchMode] = useState<'set' | 'add' | 'all'>('set')
  /** Listado: false = solo productos de la sucursal activa (por defecto); true = todo el catálogo. */
  const [showAllBranches, setShowAllBranches] = useState(false)
  const [bulkRestaurantConfirm, setBulkRestaurantConfirm] = useState<boolean | null>(null)
  const [bulkDigitalConfirm, setBulkDigitalConfirm] = useState<boolean | null>(null)
  const [bulkStockConfirm, setBulkStockConfirm] = useState<boolean | null>(null)
  /** Texto enviado al listado: solo con 2+ caracteres; con 0–1 no filtra por nombre/código. */
  const listSearchQuery = useMemo(() => {
    const t = q.trim()
    return t.length < 2 ? '' : t
  }, [q])
  const [catFilter, setCatFilter] = useState<number | undefined>()
  const [brandFilter, setBrandFilter] = useState<number | undefined>()
  /** Cuando está activo, el listado muestra SOLO los inactivos (no los suma a los activos). */
  const [onlyInactive, setOnlyInactive] = useState(false)
  const [page, setPage] = useState(1)
  const [perPage, setPerPage] = useState(10)
  const [total, setTotal] = useState(0)
  const [show, setShow] = useState(false)
  const [showMoreOptions, setShowMoreOptions] = useState(false)
  const [editing, setEditing] = useState<Product | null>(null)
  const [form, setForm] = useState<CreateProductInput>(() => emptyForm(pageMode, units))
  const [serialsModalOpen, setSerialsModalOpen] = useState(false)
  /** "Disponible en": false = todas las sucursales; true = solo las de form.branch_ids. */
  const [branchRestrict, setBranchRestrict] = useState(false)
  const [saving, setSaving] = useState(false)
  const [newCatName, setNewCatName] = useState('')
  const [addingCat, setAddingCat] = useState(false)
  const [newBrandName, setNewBrandName] = useState('')
  const [addingBrand, setAddingBrand] = useState(false)
  const [uploadingImage, setUploadingImage] = useState(false)
  const [pendingImageFile, setPendingImageFile] = useState<File | null>(null)
  const [pendingImagePreview, setPendingImagePreview] = useState<string | null>(null)
  // Imágenes de la galería elegidas antes de que el producto exista: se suben al guardarlo.
  const [pendingGallery, setPendingGallery] = useState<File[]>([])
  const fileInputRef = useRef<HTMLInputElement>(null)
  const listImageInputRef = useRef<HTMLInputElement>(null)
  const listImageTargetIdRef = useRef<number | null>(null)
  const [listUploadingImageId, setListUploadingImageId] = useState<number | null>(null)
  const catInputRef = useRef<HTMLInputElement>(null)
  const brandInputRef = useRef<HTMLInputElement>(null)
  const loadSeqRef = useRef(0)

  // Modal grupos de modificadores
  const [showModifierGroups, setShowModifierGroups] = useState(false)
  const [editingModifierGroup, setEditingModifierGroup] = useState<ModifierGroup | null>(null)
  const [groupFormName, setGroupFormName] = useState('')
  const [groupFormRequired, setGroupFormRequired] = useState(false)
  const [groupFormMultiSelect, setGroupFormMultiSelect] = useState(false)
  const [groupOptionDrafts, setGroupOptionDrafts] = useState<ModifierOptionDraft[]>([createEmptyOptionDraft()])
  const [savingGroup, setSavingGroup] = useState(false)
  const [presentations, setPresentations] = useState<ProductPresentation[]>([])
  const [showPresentationsModal, setShowPresentationsModal] = useState(false)
  const [branchPricesOpen, setBranchPricesOpen] = useState(false)
  /** Producto cuyo precio por sucursal se abre desde la lista (sin pasar por el formulario global de edición). */
  const [branchPricesTarget, setBranchPricesTarget] = useState<Product | null>(null)
  /** Alta en curso + clic en "Precio por sucursal": confirmar antes de registrar el producto. */
  const [confirmRegisterForBranchPrices, setConfirmRegisterForBranchPrices] = useState(false)

  // Panel avanzado — unificado con el modal de alta/edición (una sola pantalla con pestañas, en
  // vez de "Editar" + "Administrar" abriendo dos modales separados que a su vez abrían otros
  // anidados para Unidades de venta/Atributos). `activeTab` reemplaza al viejo `panelTab`; las
  // pestañas 'unidades'/'atributos' ya no tienen resumen de solo lectura propio (panelSaleUnits/
  // panelAttributes) — se embebe directo el editor completo (SaleUnitsModal/ProductAttributesModal
  // con `embedded`), que gestiona su propio fetch/guardado.
  const [activeTab, setActiveTab] = useState<AdvancedTab>('general')
  // Qué partes del formulario aplican al tipo (ver productTypeCapabilities.ts).
  const caps = productTypeCaps(pageMode, { editing: Boolean(editing), hasLegacySaleUnits: Boolean(editing?.has_sale_units) })
  const [panelSerials, setPanelSerials] = useState<{ serial: string; branch_id: number; status: string }[]>([])
  const [branches, setBranches] = useState<{ id: number; name: string }[]>([])
  const [stockRows, setStockRows] = useState<StockByBranch[]>([])
  const [panelLoading, setPanelLoading] = useState(false)

  // Stock en lista (total por producto) y modal de ajuste
  const [stockByProductId, setStockByProductId] = useState<Record<string, number>>({})
  const [adjustmentProduct, setAdjustmentProduct] = useState<Product | null>(null)
  const [importModalOpen, setImportModalOpen] = useState(false)
  const [priceUpdateModalOpen, setPriceUpdateModalOpen] = useState(false)
  // Móvil: filtros secundarios (categoría, marca, solo inactivos, por página, Excel, precio,
  // extras) van a un modal aparte para priorizar la lista — a pedido del usuario (14-sep-2026),
  // antes ocupaban casi toda la pantalla antes de llegar a ver un solo producto.
  const [filtersModalOpen, setFiltersModalOpen] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null)
  const [deletingProduct, setDeletingProduct] = useState(false)

  const handleProductCodeScan = useCallback((code: string) => {
    setForm(f => ({ ...f, code: code.trim() }))
    toast.success('Código de barras capturado')
  }, [])

  const codeBarcodeScan = useBarcodeFieldScanner({ onScan: handleProductCodeScan })

  const clearPendingImage = useCallback(() => {
    setPendingImagePreview(prev => {
      if (prev?.startsWith('blob:')) URL.revokeObjectURL(prev)
      return null
    })
    setPendingImageFile(null)
    setPendingGallery([])
  }, [])

  const closeProductModal = () => {
    setShow(false)
    setEditing(null)
    setPresentations([])
    setShowPresentationsModal(false)
    setActiveTab('general')
    setPanelSerials([])
    setStockRows([])
    codeBarcodeScan.deactivateScanner()
    clearPendingImage()
  }

  const resetModifierGroupForm = () => {
    setEditingModifierGroup(null)
    setGroupFormName('')
    setGroupFormRequired(false)
    setGroupFormMultiSelect(false)
    setGroupOptionDrafts([createEmptyOptionDraft()])
  }

  const load = () => {
    const seq = ++loadSeqRef.current
    setLoading(true)
    // Un producto con control de stock solo pertenece a las sucursales donde tiene stock
    // vinculado (alta en esa sucursal, o recibido por una transferencia); sin esto, el mismo
    // producto aparecía en todas las sucursales aunque nunca se le haya asignado stock ahí.
    // Los servicios/productos sin control de stock (manage_stock=false) siguen viéndose en todas.
    // Productos y servicios con sucursales asignadas ("Disponible en") también se filtran aquí; con
    // "Ver todas las sucursales" se lista el catálogo completo.
    const stockBranchId = activeBranchId > 0 && !showAllBranches && !isAllBranches ? activeBranchId : undefined
    return productsService
      // Los combos se administran en /products/combos: aquí solo el catálogo suelto.
      .list(listSearchQuery, catFilter, undefined, !onlyInactive, page, perPage, undefined, pageMode, stockBranchId, true, brandFilter, onlyInactive)
      .then(({ data: p, total: t }) => {
        if (seq !== loadSeqRef.current) return [] as Product[]
        setProducts(p ?? [])
        setTotal(t ?? 0)
        return (p ?? []) as Product[]
      })
      .then(productsList =>
        Promise.all([
          productsService.listCategories(),
          productsService.listBrands(),
          productsService.listUnits(),
          productsService.listModifierGroups(),
          productsList.filter(x => x.manage_stock).length > 0
            ? inventoryService
                .getStockSummary(
                  productsList.filter(x => x.manage_stock).map(x => x.id),
                  stockBranchId,
                )
                .catch(() => ({}))
            : Promise.resolve({} as Record<string, number>),
        ]) as Promise<[Category[], Brand[], Unit[], ModifierGroup[], Record<string, number>]>
      )
      .then(([categoriesList, brandsList, unitsList, modifierGroupsList, summary]) => {
        if (seq !== loadSeqRef.current) return
        setCategories(categoriesList ?? [])
        setBrands(brandsList ?? [])
        setUnits(unitsList ?? [])
        setModifierGroups(modifierGroupsList ?? [])
        setStockByProductId(summary ?? {})
      })
      .catch((e: unknown) => {
        if (seq !== loadSeqRef.current) return
        setProducts([])
        setTotal(0)
        setStockByProductId({})
        toast.error((e as { response?: { data?: { error?: string } } })?.response?.data?.error ?? 'Error al cargar productos')
      })
      .finally(() => {
        if (seq === loadSeqRef.current) setLoading(false)
      })
  }

  useEffect(() => {
    void load()
    setSelectedIds(new Set())
  }, [listSearchQuery, catFilter, brandFilter, onlyInactive, page, perPage, pageMode, activeBranchId, showAllBranches, isAllBranches])

  // Todas las sucursales del tenant (no solo las del usuario): las usan "Disponible en" del
  // formulario —también al crear— y la acción masiva "Asignar a sucursal…".
  useEffect(() => {
    companyService.listBranches().then((b) => setBranches(b ?? [])).catch(() => {})
  }, [])

  // Nota: se removió el refetch automático al volver a la pestaña (visibilitychange).
  // Provocaba recargas y 3-4 peticiones al backend cada vez que se cambiaba de pestaña.
  // La lista se refresca al cambiar filtros/página/sucursal y tras crear/editar/eliminar.

  /**
   * Exporta el catálogo con las mismas columnas de la plantilla de importación (mismos filtros
   * que la lista en pantalla: búsqueda, categoría, activos/inactivos, sucursal). Trae TODAS las
   * filas que calzan, no solo la página actual, paginando el mismo endpoint del listado.
   */
  const handleExport = async () => {
    setExporting(true)
    try {
      const stockBranchId = activeBranchId > 0 && !showAllBranches && !isAllBranches ? activeBranchId : undefined
      const all: Product[] = []
      let p = 1
      const per = 100
      for (;;) {
        const { data, total: t } = await productsService.list(
          listSearchQuery, catFilter, undefined, !onlyInactive, p, per, undefined, pageMode, stockBranchId, true, brandFilter, onlyInactive,
        )
        if (!data || data.length === 0) break
        all.push(...data)
        if (all.length >= (t ?? 0)) break
        p++
      }
      if (all.length === 0) {
        toast.error('No hay productos para exportar con los filtros actuales')
        return
      }
      const stockedIds = all.filter((x) => x.manage_stock).map((x) => x.id)
      const stockMap =
        stockedIds.length > 0
          ? await inventoryService.getStockSummary(stockedIds, stockBranchId).catch(() => ({}) as Record<string, number>)
          : ({} as Record<string, number>)
      const rows: CatalogExportRow[] = all.map((item) => ({
        code: item.code ?? '',
        name: item.name,
        description: item.description ?? '',
        sale_price: item.sale_price,
        purchase_price: item.purchase_price,
        unit: item.unit,
        category_name: item.category_name ?? categories.find((c) => c.id === item.category_id)?.name ?? '',
        brand_name: item.brand_name ?? '',
        igv_affectation_type: item.igv_affectation_type,
        price_includes_igv: item.price_includes_igv,
        manage_stock: item.manage_stock,
        stock: stockMap[String(item.id)],
        is_restaurant: item.is_restaurant,
        preparation_area: item.preparation_area ?? '',
        type: item.type,
        expiry_date: item.expiry_date ?? null,
      }))
      const filename = pageMode === 'service' ? 'servicios-catalogo.xlsx' : 'productos-catalogo.xlsx'
      await exportCatalogProductsToExcel(rows, filename)
      toast.success(`${formatCount(rows.length)} ${pageMode === 'service' ? 'servicio(s)' : 'producto(s)'} exportado(s)`)
    } catch {
      toast.error('Error al exportar el catálogo')
    } finally {
      setExporting(false)
    }
  }

  const openNew = () => {
    clearPendingImage()
    setEditing(null)
    setForm({ ...emptyForm(pageMode, units), code: generateRandomProductCode(), branch_ids: [] })
    setBranchRestrict(false)
    setPresentations([])
    setShowMoreOptions(false)
    setActiveTab('general')
    setShow(true)
  }

  /** Tras cambiar algo en «Precio por sucursal»: el formulario debe mostrar el precio vigente, no el que cargó
   *  al abrir (guardarlo de nuevo pisaría lo recién cambiado). */
  const refreshFormPrice = async () => {
    load()
    if (!editing || branchPricesTarget) return
    const branchId = form.price_branch_id ?? (activeBranchId > 0 && !showAllBranches && !isAllBranches ? activeBranchId : 0)
    try {
      const [detail, rows] = await Promise.all([
        productsService.get(editing.id),
        productsService.listProductBranchPrices(editing.id),
      ])
      const own = rows.find((r) => r.branch_id === branchId && r.active)
      setForm((f) => ({ ...f, sale_price: own ? own.sale_price : detail.data.sale_price, price_branch_id: own?.branch_id }))
    } catch {
      toast.error('No se pudo actualizar el precio mostrado: cierra y vuelve a abrir el producto')
    }
  }

  const openEdit = async (p: Product) => {
    clearPendingImage()
    setEditing(p)
    setForm({
      // Producto viejo sin código: se propone uno al abrir, para que se corrija al pasar por aquí.
      code: p.code?.trim() || generateRandomProductCode(),
      name: p.name,
      type: (p.type as ProductCatalogType | undefined) ?? pageMode,
      unit: p.unit,
      unit_id: p.unit_id ?? null,
      sale_price: p.sale_price,
      price_branch_id: p.price_branch_id,
      purchase_price: p.purchase_price ?? 0,
      igv_affectation_type: p.igv_affectation_type,
      price_includes_igv: p.price_includes_igv,
      manage_stock: p.manage_stock,
      min_stock: p.min_stock ?? 0,
      has_expiry_date: p.has_expiry_date ?? false,
      expiry_date: p.expiry_date ? String(p.expiry_date).slice(0, 10) : null,
      is_restaurant: p.is_restaurant ?? false,
      show_in_digital_catalog: p.show_in_digital_catalog ?? false,
      preparation_area: p.preparation_area ?? '',
      category_id: p.category_id,
      brand_id: p.brand_id,
      description: p.description ?? '',
      image_url: p.image_url ?? '',
      manage_series: p.manage_series ?? false,
      has_variants: p.has_variants ?? false,
      has_modifiers: p.has_modifiers ?? false,
      modifier_group_ids: [],
      active: p.active,
      // undefined hasta que llegue el detalle: si se guarda antes, el backend no toca las sucursales.
      branch_ids: undefined,
    })
    setBranchRestrict(false)
    setShow(true)
    setShowMoreOptions(false)
    setPresentations([])
    setActiveTab('general')
    // Datos de las demás pestañas (antes vivían en el Panel avanzado aparte, openPanel): se
    // cargan en paralelo acá para que Presentaciones/Stock ya estén listos si el usuario cambia
    // de pestaña — Unidades de venta/Atributos se cargan solas al montar su propio editor
    // embebido (SaleUnitsModal/ProductAttributesModal con `embedded`).
    setPanelSerials([])
    setStockRows([])
    setPanelLoading(true)
    try {
      const [detail, b, stock, serials] = await Promise.all([
        productsService.get(p.id),
        companyService.listBranches(),
        p.manage_stock ? inventoryService.getStock(p.id) : Promise.resolve([]),
        p.manage_series ? productsService.getSerials(p.id) : Promise.resolve([]),
      ])
      setForm(f => ({
        ...f,
        modifier_group_ids: detail.modifier_group_ids ?? [],
        preparation_area: detail.data.preparation_area ?? '',
        branch_ids: detail.branch_ids ?? [],
      }))
      setBranchRestrict((detail.branch_ids ?? []).length > 0)
      setPresentations(detail.presentations ?? [])
      setBranches(b ?? [])
      setStockRows(Array.isArray(stock) ? stock : [])
      setPanelSerials(Array.isArray(serials) ? serials : [])
    } catch {
      // Si GET /products/:id falla (ej. backend en otro puerto), los datos ya vienen del listado
    } finally {
      setPanelLoading(false)
    }
  }

  const setF = (k: keyof CreateProductInput, v: any) => setForm(f => ({ ...f, [k]: v }))

  /** Stock actual por presentación (todas las sucursales), para avisar en el gestor que una
   *  presentación con stock no se puede quitar (el backend lo rechaza al guardar). */
  const stockByPresentation = useMemo(() => {
    const out: Record<number, number> = {}
    for (const s of stockRows) {
      if (!s.presentation_id) continue
      out[s.presentation_id] = (out[s.presentation_id] ?? 0) + Number(s.quantity || 0)
    }
    return out
  }, [stockRows])

  /** Quitar todas las filas en el gestor equivale a dejar de usar presentaciones: antes quedaba
   *  has_variants=true con la lista vacía y Guardar fallaba con «Agrega al menos una presentación»,
   *  así que la única forma de borrar la última era desmarcar el checkbox (poco evidente). */
  const handlePresentationsSaved = (rows: ProductPresentation[]) => {
    setPresentations(rows)
    if (rows.length === 0) setF('has_variants', false)
  }

  /** Checkbox + resumen + botón "Gestionar presentaciones". Se usa en General (producto y
   *  servicio) y en la pestaña Presentaciones — siempre sobre el mismo estado `presentations`. */
  /** Sección "Disponible en" (tenant_product_branches): en qué sucursales se vende el producto,
   * controle stock o no. Solo se muestra con más de una sucursal. */
  const renderBranchAvailability = () => {
    if (branches.length <= 1 || form.branch_ids === undefined) return null
    const selected = form.branch_ids
    const label = pageMode === 'service' ? 'servicio' : 'producto'
    return (
      <div className="border border-gray-100 rounded-xl p-3 space-y-2">
        <p className="text-xs font-medium text-gray-600">Disponible en</p>
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          <label className="flex items-center gap-2 cursor-pointer text-sm text-gray-700">
            <input type="radio" checked={!branchRestrict} onChange={() => setBranchRestrict(false)} />
            Todas las sucursales
          </label>
          <label className="flex items-center gap-2 cursor-pointer text-sm text-gray-700">
            <input
              type="radio"
              checked={branchRestrict}
              onChange={() => {
                setBranchRestrict(true)
                // Al restringir por primera vez, propone la sucursal activa.
                if (selected.length === 0 && activeBranchId > 0) setF('branch_ids', [activeBranchId])
              }}
            />
            Solo en algunas sucursales
          </label>
        </div>
        {branchRestrict && (
          <>
            <div className="flex flex-wrap gap-2">
              {branches.map((b) => (
                <label
                  key={b.id}
                  className="inline-flex items-center gap-1.5 px-2 py-1 border border-gray-200 rounded-lg text-xs cursor-pointer hover:bg-gray-50"
                >
                  <input
                    type="checkbox"
                    className="rounded"
                    checked={selected.includes(b.id)}
                    onChange={(e) =>
                      setF('branch_ids', e.target.checked ? [...selected, b.id] : selected.filter((id) => id !== b.id))
                    }
                  />
                  <span>{b.name}</span>
                </label>
              ))}
            </div>
            <p className="text-[11px] text-gray-500">
              El {label} solo aparece y se vende en las sucursales marcadas. Si entra stock en otra (compra o
              transferencia), se agrega a esa sucursal automáticamente.
            </p>
          </>
        )}
      </div>
    )
  }

  const renderPresentationsSection = (label: string) => {
    const named = presentations.filter(p => p.name.trim())
    return (
      <>
        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={form.has_variants ?? false}
            onChange={e => {
              const checked = e.target.checked
              setF('has_variants', checked)
              if (!checked) setPresentations([])
            }}
            className="rounded"
          />
          <span className="text-sm text-gray-700">{label}</span>
        </label>
        {form.has_variants && (
          <div className="rounded-xl border border-[rgb(var(--p200))] bg-[rgb(var(--p50))]/40 px-3 py-2.5 space-y-2">
            {named.length > 0 ? (
              <ul className="space-y-1">
                {named.map((pres, i) => (
                  <li key={pres.id ?? `new-${i}`} className="text-gray-600 text-xs border border-gray-100 bg-white rounded-lg px-2 py-1.5 flex justify-between gap-2">
                    <span className="truncate">{pres.name} — S/ {formatNumber(pres.sale_price)}</span>
                    {pres.id && (stockByPresentation[pres.id] ?? 0) > 0 && (
                      <span className="text-amber-700 shrink-0">Stock: {formatQty(stockByPresentation[pres.id])}</span>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-gray-600">Aún no hay presentaciones. Configúralas antes de guardar.</p>
            )}
            <button
              type="button"
              onClick={() => setShowPresentationsModal(true)}
              className="w-full sm:w-auto px-4 py-2 rounded-xl text-sm font-medium border border-[rgb(var(--p300))] text-[rgb(var(--p700))] hover:bg-[rgb(var(--p100))]"
            >
              Gestionar presentaciones
            </button>
            {editing && (
              <p className="text-[11px] text-gray-500">Los cambios (agregar, editar o quitar) se aplican al presionar Guardar.</p>
            )}
          </div>
        )}
      </>
    )
  }

  const handleAddCategory = async () => {
    if (!newCatName.trim()) return
    try {
      const cat = await productsService.createCategory(newCatName.trim())
      if (!cat?.id) { toast.error('Error creando categoría'); return }
      setCategories(c => [...c, cat])
      setF('category_id', cat.id)
      setNewCatName('')
      setAddingCat(false)
      toast.success('Categoría creada')
    } catch { toast.error('Error creando categoría') }
  }

  const handleAddBrand = async () => {
    if (!newBrandName.trim()) return
    try {
      const brand = await productsService.createBrand(newBrandName.trim())
      if (!brand?.id) { toast.error('Error creando marca'); return }
      setBrands(b => [...b, brand])
      setF('brand_id', brand.id)
      setNewBrandName('')
      setAddingBrand(false)
      toast.success('Marca creada')
    } catch { toast.error('Error creando marca') }
  }

  const formImagePreview =
    pendingImagePreview ?? ((form.image_url ?? '') ? getProductImageUrl(form.image_url) : null)

  const handleFormImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const validationError = validateProductImageFile(file)
    if (validationError) {
      toast.error(validationError)
      return
    }
    setPendingImagePreview(prev => {
      if (prev?.startsWith('blob:')) URL.revokeObjectURL(prev)
      return URL.createObjectURL(file)
    })
    setPendingImageFile(file)
  }

  const openListImagePicker = (productId: number) => {
    listImageTargetIdRef.current = productId
    listImageInputRef.current?.click()
  }

  const handleListImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    const productId = listImageTargetIdRef.current
    e.target.value = ''
    listImageTargetIdRef.current = null
    if (!file || productId == null) return
    const validationError = validateProductImageFile(file)
    if (validationError) {
      toast.error(validationError)
      return
    }
    setListUploadingImageId(productId)
    try {
      const imageUrl = await productsService.uploadImage(productId, file)
      setProducts(prev => prev.map(p => (p.id === productId ? { ...p, image_url: imageUrl } : p)))
      toast.success('Imagen actualizada')
    } catch (err: any) {
      toast.error(err.response?.data?.error ?? 'Error subiendo imagen')
    } finally {
      setListUploadingImageId(null)
    }
  }

  /** Valida el formulario "General" y arma el payload — sin llamar al backend. Devuelve `null`
   * (mostrando el toast correspondiente) si algo falta, para que el llamador aborte sin guardar. */
  const buildPayload = (): CreateProductInput | null => {
    if (!form.name) { toast.error('Nombre requerido'); return null }
    // El formulario sugiere un código al abrirse, pero puede haberse borrado: sin él el
    // producto se guarda y luego no se puede facturar (SUNAT lo exige por línea).
    if (!form.code?.trim()) {
      const suggested = generateRandomProductCode()
      setF('code', suggested)
      form.code = suggested
    }
    const payload: CreateProductInput = { ...form, type: pageMode === 'service' ? 'service' : 'product' }
    // "Disponible en": [] = todas. undefined (edición con el detalle aún sin cargar) = no tocar.
    if (form.branch_ids !== undefined) {
      if (branchRestrict && form.branch_ids.length === 0) {
        toast.error('Elige al menos una sucursal en «Disponible en», o marca «Todas las sucursales»')
        return null
      }
      payload.branch_ids = branchRestrict ? form.branch_ids : []
    }
    if (pageMode === 'service' || payload.type === 'service') {
      payload.type = 'service'
      payload.unit = 'ZZ'
      payload.purchase_price = 0
      payload.manage_stock = false
      payload.manage_series = false
      // has_variants NO se fuerza: un servicio puede tener presentaciones (ej. "Corte simple" /
      // "Corte + barba"), igual que un producto — ver el bloque de abajo que arma
      // payload.presentations sin importar pageMode.
      payload.has_modifiers = false
      payload.is_restaurant = false
      payload.min_stock = 0
      payload.has_expiry_date = false
      payload.expiry_date = null
      payload.modifier_group_ids = []
    }
    if (!isGravadoIgv(form.igv_affectation_type)) payload.price_includes_igv = false
    if (!payload.is_restaurant) payload.preparation_area = ''
    else if (payload.preparation_area) payload.preparation_area = payload.preparation_area.trim().toLowerCase()
    if (pageMode === 'product') {
      payload.manage_stock = Boolean(form.manage_stock || form.manage_series)
      if (!payload.manage_stock) {
        payload.min_stock = 0
        delete payload.initial_stock
      }
      payload.has_expiry_date = Boolean(form.has_expiry_date)
      if (payload.has_expiry_date) {
        const raw = (form.expiry_date ?? '').trim()
        if (!raw) {
          toast.error('Indique la fecha de vencimiento')
          return null
        }
        payload.expiry_date = raw.slice(0, 10)
      } else {
        payload.expiry_date = null
      }
    }
    // Presentaciones: sin importar el modo — un servicio también puede tenerlas (ver el
    // checkbox "Tiene presentaciones" del formulario de servicio). initial_stock nunca aplica
    // a un servicio (siempre manage_stock=false), así que Math.max(0, …) simplemente queda en 0
    // y el backend lo ignora igual que ignora cualquier stock inicial cuando manage_stock=false.
    if (payload.has_variants) {
      const pres = presentations.filter((p) => p.name.trim())
      if (pres.length === 0) {
        toast.error('Agrega al menos una presentación con nombre')
        return null
      }
      payload.presentations = pres.map((p) => ({
        id: p.id,
        name: p.name.trim(),
        sale_price: Number(p.sale_price) || 0,
        // Solo aplica a filas nuevas (sin id); las existentes ya tienen su stock propio y el
        // backend lo ignora para esas.
        initial_stock: p.id ? undefined : Math.max(0, Number(p.initial_stock) || 0),
      }))
    } else if (editing) {
      payload.presentations = []
    }
    // No se exige sale_price > 0 aquí a propósito: se puede crear un producto "base" sin precio
    // (contenedor pendiente de presentaciones, o combo a configurar después) y completarlo en una
    // edición posterior. Lo que nunca se permite es VENDERLO en 0 — eso se bloquea en el POS/
    // registro de ventas al cobrar, no aquí. Las presentaciones sí exigen precio propio (abajo),
    // porque ahí ya se está declarando una variante concreta y vendible.
    if (payload.has_variants && payload.presentations) {
      const missingPrice = payload.presentations.find((p) => !(Number(p.sale_price) > 0))
      if (missingPrice) {
        toast.error(`La presentación «${missingPrice.name}» debe tener un precio mayor a S/ 0`)
        return null
      }
    }
    if (editing) {
      delete payload.initial_stock
    } else if (!payload.manage_stock || !(payload.initial_stock != null && payload.initial_stock > 0)) {
      delete payload.initial_stock
    }
    // Producto con series y stock inicial: una serie por unidad (se ingresan en su propio modal).
    delete payload.initial_serials
    if (!editing && payload.manage_series && payload.initial_stock != null && payload.initial_stock > 0) {
      const qty = payload.initial_stock
      if (qty > MAX_INITIAL_SERIALS) {
        toast.error(`Para más de ${MAX_INITIAL_SERIALS} unidades con serie registra el ingreso desde una compra`)
        return null
      }
      const serials = resizeSerials(form.initial_serials, qty)
      const check = checkSerials(serials, qty)
      if (!check.ok) {
        toast.error(check.message)
        setSerialsModalOpen(true)
        return null
      }
      payload.initial_serials = serials.map((s) => s.trim())
    }
    return payload
  }

  /** Crea o actualiza el producto (según haya o no `editing`) y sube la imagen pendiente si hay.
   * No cierra el modal ni recarga el listado — eso lo decide cada llamador (`handleSave` vs
   * `ensureProductCreated`). Devuelve el producto persistido, o `null` si la request falló
   * (ya se mostró el toast de error). `imageFailed` indica que el producto sí se guardó pero la
   * imagen no — el llamador decide si igual lo trata como éxito. */
  const persistProduct = async (
    payload: CreateProductInput,
  ): Promise<{ product: Product; imageFailed: boolean } | null> => {
    try {
      const product = editing ? editing : await productsService.create(payload)
      if (editing) await productsService.update(editing.id, payload)
      let imageFailed = false
      if (pendingImageFile) {
        setUploadingImage(true)
        try {
          await productsService.uploadImage(product.id, pendingImageFile)
        } catch (err: any) {
          toast.error(err.response?.data?.error ?? 'Producto guardado, pero falló la imagen')
          imageFailed = true
        } finally {
          setUploadingImage(false)
        }
      }
      if (pendingGallery.length > 0) {
        setUploadingImage(true)
        try {
          for (const f of pendingGallery) await productsService.uploadGalleryImage(product.id, f)
          setPendingGallery([])
        } catch (err: any) {
          toast.error(err.response?.data?.error ?? 'Producto guardado, pero falló alguna imagen de la galería')
          imageFailed = true
        } finally {
          setUploadingImage(false)
        }
      }
      return { product, imageFailed }
    } catch (e: any) {
      toast.error(e.response?.data?.error ?? 'Error')
      return null
    }
  }

  const handleSave = async () => {
    const payload = buildPayload()
    if (!payload) return
    setSaving(true)
    const result = await persistProduct(payload)
    setSaving(false)
    if (!result) return
    if (!result.imageFailed) toast.success(editing ? 'Producto actualizado' : 'Producto creado')
    closeProductModal()
    load()
  }

  /** Si el producto ya existe (`editing`), no hace nada. Si es un alta en curso, lo guarda de
   * inmediato con los datos ya cargados en "General", para poder configurar lo que necesita un
   * producto ya persistido (unidades de venta, atributos, precios por sucursal: endpoints REST
   * propios por productId). Solo se llama por una acción EXPLÍCITA del usuario ("Registrar
   * producto y continuar" en esas pestañas, o confirmar el aviso de precios por sucursal): antes
   * se disparaba solo con cambiar de pestaña — incluida Presentaciones, que no lo necesita — y el
   * producto quedaba registrado a mitad de llenar el formulario sin que el usuario lo pidiera. */
  const ensureProductCreated = async (): Promise<boolean> => {
    if (editing) return true
    const payload = buildPayload()
    if (!payload) return false
    setSaving(true)
    const result = await persistProduct(payload)
    setSaving(false)
    if (!result) return false
    setEditing(result.product)
    setPanelLoading(true)
    try {
      const [detail, b] = await Promise.all([
        productsService.get(result.product.id),
        companyService.listBranches(),
      ])
      // Las presentaciones del alta ya tienen id: sin esto, el siguiente Guardar las mandaba sin id
      // (el backend las empareja por nombre, pero el gestor no podía mostrar su stock).
      setPresentations(detail.presentations ?? [])
      setBranches(b ?? [])
    } catch {
      // Igual que openEdit: si el GET falla, seguimos con lo que ya tenemos.
    } finally {
      setPanelLoading(false)
    }
    toast.success(pageMode === 'service' ? 'Servicio registrado' : 'Producto registrado')
    load()
    return true
  }

  /** Precio por sucursal: necesita el producto ya registrado. En un alta se pide confirmación
   * antes de registrarlo (ver ensureProductCreated), nunca se registra en silencio. */
  const openBranchPrices = async () => {
    if (!editing) {
      setConfirmRegisterForBranchPrices(true)
      return
    }
    setBranchPricesOpen(true)
  }

  const handleToggle = async (p: Product) => {
    try { await productsService.toggle(p.id); load() }
    catch { toast.error('Error') }
  }

  const handleConfirmDeleteProduct = async () => {
    if (!deleteTarget) return
    const label = pageMode === 'service' ? 'servicio' : 'producto'
    setDeletingProduct(true)
    try {
      await productsService.delete(deleteTarget.id)
      toast.success(`${label.charAt(0).toUpperCase()}${label.slice(1)} eliminado`)
      setSelectedIds((prev) => {
        const next = new Set(prev)
        next.delete(deleteTarget.id)
        return next
      })
      setDeleteTarget(null)
      load()
    } catch (e: unknown) {
      toast.error((e as { response?: { data?: { error?: string } } })?.response?.data?.error ?? 'Error al eliminar')
    } finally {
      setDeletingProduct(false)
    }
  }

  const selectedCount = selectedIds.size
  const pageIds = products.map((p) => p.id)
  const allPageSelected = pageIds.length > 0 && pageIds.every((id) => selectedIds.has(id))
  const somePageSelected = pageIds.some((id) => selectedIds.has(id))

  const toggleSelect = (id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const toggleSelectAllPage = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (allPageSelected) pageIds.forEach((id) => next.delete(id))
      else pageIds.forEach((id) => next.add(id))
      return next
    })
  }

  const [labelsModalOpen, setLabelsModalOpen] = useState(false)

  const handlePrintBarcodes = async () => {
    const selected = products.filter((p) => selectedIds.has(p.id))
    if (selected.length === 0) return
    setBulkActionInProgress(true)
    try {
      const { skipped } = await exportProductBarcodesToPdf(selected)
      if (skipped.length > 0) {
        toast.warning(
          `${formatCount(skipped.length)} producto(s) sin código no se incluyeron: ${skipped.slice(0, 3).join(', ')}${skipped.length > 3 ? '…' : ''}`,
        )
      }
      if (skipped.length < selected.length) {
        toast.success('PDF de códigos de barras generado')
      }
    } catch {
      toast.error('No se pudo generar el PDF de códigos de barras')
    } finally {
      setBulkActionInProgress(false)
    }
  }

  const handleBulkDeleteDone = (result: BulkDeleteProductsResult) => {
    if (result.deleted.length > 0) {
      const deletedSet = new Set(result.deleted.map((p) => p.id))
      setSelectedIds((prev) => {
        const next = new Set(prev)
        deletedSet.forEach((id) => next.delete(id))
        return next
      })
      load()
    }
    if (result.deleted.length > 0 && result.blocked.length === 0) {
      toast.success(`${formatCount(result.deleted.length)} producto(s) eliminado(s)`)
    } else if (result.deleted.length > 0) {
      toast.success(`${formatCount(result.deleted.length)} eliminado(s), ${formatCount(result.blocked.length)} bloqueado(s)`)
    } else if (result.blocked.length > 0) {
      toast.error('Ningún producto pudo eliminarse')
    }
  }

  const handleBulkBranches = async () => {
    if (bulkBranchMode !== 'all' && bulkBranchIds.length === 0) {
      toast.error('Elige al menos una sucursal')
      return
    }
    setBulkActionInProgress(true)
    try {
      const mode = bulkBranchMode === 'add' ? 'add' : 'set'
      const ids = bulkBranchMode === 'all' ? [] : bulkBranchIds
      const result = await productsService.bulkBranches([...selectedIds], ids, mode)
      toast.success(`Sucursales actualizadas en ${formatCount(result.updated)} producto(s)`)
      setSelectedIds(new Set())
      setBulkBranchesOpen(false)
      load()
    } catch (e: any) {
      toast.error(e?.response?.data?.error ?? 'Error al asignar sucursales')
    } finally {
      setBulkActionInProgress(false)
    }
  }

  const handleBulkToggle = async (action: 'activate' | 'deactivate') => {
    setBulkActionInProgress(true)
    try {
      const updates = { active: action === 'activate' }
      const result = await productsService.bulkUpdate([...selectedIds], updates)
      if (result.success) {
        const verb = action === 'activate' ? 'activado(s)' : 'desactivado(s)'
        toast.success(`${formatCount(result.updated)} producto(s) ${verb}`)
        setSelectedIds(new Set())
        load()
      }
    } catch (error) {
      toast.error('Error al actualizar productos')
    } finally {
      setBulkActionInProgress(false)
      setBulkToggleOpen(false)
    }
  }

  const handleBulkUpdate = async (updates: Parameters<typeof productsService.bulkUpdate>[1]) => {
    setBulkActionInProgress(true)
    try {
      const result = await productsService.bulkUpdate([...selectedIds], updates)
      if (result.success) {
        const updateDesc = Object.entries(updates)
          .map(([k, v]) => {
            if (k === 'is_restaurant') return v ? 'marcados como restaurante' : 'desmarcados como restaurante'
            if (k === 'show_in_digital_catalog') return v ? 'mostrados en catálogo digital' : 'ocultados del catálogo digital'
            if (k === 'manage_stock') return v ? 'con control de stock' : 'sin control de stock'
            return k
          })
          .join(', ')
        toast.success(`${formatCount(result.updated)} producto(s) ${updateDesc}`)
        setSelectedIds(new Set())
        load()
      }
    } catch (error) {
      toast.error('Error al actualizar productos')
    } finally {
      setBulkActionInProgress(false)
      setBulkRestaurantConfirm(null)
      setBulkDigitalConfirm(null)
      setBulkStockConfirm(null)
    }
  }

  const handleSaveModifierGroup = async () => {
    const name = groupFormName.trim()
    if (!name) { toast.error('Nombre del grupo requerido'); return }
    const validationErr = validateOptionDrafts(groupOptionDrafts)
    if (validationErr) { toast.error(validationErr); return }
    const options = optionDraftsToPayload(groupOptionDrafts)
    setSavingGroup(true)
    try {
      const payload = { name, required: groupFormRequired, multi_select: groupFormMultiSelect, options }
      if (editingModifierGroup) {
        await productsService.updateModifierGroup(editingModifierGroup.id, payload)
        toast.success('Grupo actualizado')
      } else {
        await productsService.createModifierGroup(payload)
        toast.success('Grupo creado')
      }
      resetModifierGroupForm()
      load()
    } catch (e: any) {
      toast.error(e.response?.data?.error ?? 'Error al guardar grupo')
    } finally {
      setSavingGroup(false)
    }
  }

  const handleDeleteModifierGroup = async (g: ModifierGroup) => {
    if (!window.confirm(`¿Eliminar el grupo «${g.name}»?`)) return
    setSavingGroup(true)
    try {
      await productsService.deleteModifierGroup(g.id)
      toast.success('Grupo eliminado')
      if (editingModifierGroup?.id === g.id) resetModifierGroupForm()
      load()
    } catch (e: any) {
      toast.error(e.response?.data?.error ?? 'No se pudo eliminar')
    } finally {
      setSavingGroup(false)
    }
  }

  const branchName = (id: number) => branches.find(b => b.id === id)?.name ?? `Sucursal ${id}`

  // Sucursales donde se vende lo que se está editando ([] = todas): define qué categorías admite (una categoría de sucursal
  // solo admite productos que se vendan únicamente allí).
  const formBranchSet = branchRestrict ? (form.branch_ids ?? []) : []
  const formCategories = categoriesForProduct(categories.filter(Boolean), formBranchSet, form.category_id)
  const formCategoryConflict = categoryProductConflict(
    categories.find((c) => c?.id === form.category_id),
    formBranchSet,
    branches,
  )

  const categoryField = (
    <div className="min-w-0">
      <div className="flex items-center justify-between gap-2 mb-1">
        <label className="text-xs font-medium text-gray-600">Categoría</label>
        {canCreateProducts && <button type="button" onClick={() => { setAddingCat(true); setTimeout(() => catInputRef.current?.focus(), 50) }} className="text-xs text-[rgb(var(--p600))] hover:underline shrink-0">+ Nueva</button>}
      </div>
      {addingCat ? (
        <div className="flex flex-col sm:flex-row gap-2 sm:gap-1">
          <input ref={catInputRef} className={`flex-1 ${PRODUCT_FORM_INPUT}`} placeholder="Nombre categoría" value={newCatName} onChange={e => setNewCatName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') handleAddCategory(); if (e.key === 'Escape') setAddingCat(false) }} />
          <button type="button" onClick={handleAddCategory} className="touch-target sm:min-h-0 sm:min-w-0 px-4 py-2.5 sm:px-2 sm:py-1.5 bg-[rgb(var(--p600))] text-white rounded-xl text-sm sm:text-xs font-medium shrink-0">OK</button>
        </div>
      ) : formCategories.length >= MIN_OPTIONS_FOR_SEARCH ? (
        <SearchSelect
          options={formCategories.map(c => ({ value: String(c.id), label: categoryLabel(c, branches) }))}
          value={String(form.category_id ?? '')}
          onChange={(v) => setF('category_id', v ? Number(v) : null)}
          placeholder="Sin categoría"
        />
      ) : (
        <select className={PRODUCT_FORM_INPUT} value={form.category_id ?? ''} onChange={e => setF('category_id', e.target.value ? Number(e.target.value) : null)}>
          <option value="">Sin categoría</option>
          {formCategories.map(c => <option key={c.id} value={c.id}>{categoryLabel(c, branches)}</option>)}
        </select>
      )}
      {formCategoryConflict && <p className="text-[11px] text-amber-700 mt-1">{formCategoryConflict}</p>}
    </div>
  )

  const brandField = (
    <div className="min-w-0">
      <div className="flex items-center justify-between gap-2 mb-1">
        <label className="text-xs font-medium text-gray-600">Marca</label>
        {canCreateProducts && <button type="button" onClick={() => { setAddingBrand(true); setTimeout(() => brandInputRef.current?.focus(), 50) }} className="text-xs text-[rgb(var(--p600))] hover:underline shrink-0">+ Nueva</button>}
      </div>
      {addingBrand ? (
        <div className="flex flex-col sm:flex-row gap-2 sm:gap-1">
          <input ref={brandInputRef} className={`flex-1 ${PRODUCT_FORM_INPUT}`} placeholder="Nombre marca" value={newBrandName} onChange={e => setNewBrandName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') handleAddBrand(); if (e.key === 'Escape') setAddingBrand(false) }} />
          <button type="button" onClick={handleAddBrand} className="touch-target sm:min-h-0 sm:min-w-0 px-4 py-2.5 sm:px-2 sm:py-1.5 bg-[rgb(var(--p600))] text-white rounded-xl text-sm sm:text-xs font-medium shrink-0">OK</button>
        </div>
      ) : brands.filter(Boolean).length >= MIN_OPTIONS_FOR_SEARCH ? (
        <SearchSelect
          options={brands.filter(Boolean).map(b => ({ value: String(b.id), label: b.name }))}
          value={String(form.brand_id ?? '')}
          onChange={(v) => setF('brand_id', v ? Number(v) : null)}
          placeholder="Sin marca"
        />
      ) : (
        <select className={PRODUCT_FORM_INPUT} value={form.brand_id ?? ''} onChange={e => setF('brand_id', e.target.value ? Number(e.target.value) : null)}>
          <option value="">Sin marca</option>
          {brands.filter(Boolean).map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
      )}
    </div>
  )

  return (
    <div className="space-y-4">
      {pageMode === 'product' && <PlanLimitBanner resource="products" />}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-lg font-bold text-gray-800">
            {pageMode === 'service' ? 'Servicios' : 'Productos'}
          </h2>
          {/* Oculto en móvil (14-sep-2026): es texto explicativo, no imprescindible, y en
              pantallas chicas le quita espacio a lo que sí importa, la lista de productos.
              Corte en md (768px), no sm (640px): hay celulares (sobre todo en horizontal) con
              ancho de viewport por encima de 640px que igual deben ver la versión compacta. */}
          <p className="hidden md:block text-sm text-gray-500">
            {pageMode === 'service'
              ? 'Prestaciones sin control de stock (unidad SUNAT ZZ). Para bienes use Productos.'
              : 'Catálogo de bienes; los servicios se administran en Inventario → Servicios.'}
          </p>
        </div>
        {/* Escritorio/tablet (≥768px): todos los botones inline, como siempre. Por debajo
            quedan en el modal de "Filtros" salvo "Nuevo producto", que se repite fuera para
            no perderlo. */}
        <div className="hidden md:flex items-center gap-2 flex-wrap">
          {pageMode === 'product' && (
            <>
              {canCreateProducts && <button
                type="button"
                onClick={() => setImportModalOpen(true)}
                className="touch-target sm:min-h-0 flex items-center gap-1.5 px-4 py-2 border border-gray-200 rounded-xl text-sm font-medium hover:bg-gray-50"
              >
                <FileSpreadsheet size={15} /> Importar Excel
              </button>}
              <button
                type="button"
                onClick={() => void handleExport()}
                disabled={exporting}
                className="touch-target sm:min-h-0 flex items-center gap-1.5 px-4 py-2 border border-gray-200 rounded-xl text-sm font-medium hover:bg-gray-50 disabled:opacity-50"
              >
                {exporting ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />} Exportar Excel
              </button>
              {canEditBranchData && <button
                type="button"
                onClick={() => setPriceUpdateModalOpen(true)}
                className="touch-target sm:min-h-0 flex items-center gap-1.5 px-4 py-2 border border-gray-200 rounded-xl text-sm font-medium hover:bg-gray-50"
              >
                <Tag size={15} /> Actualizar precio
              </button>}
              <button
                type="button"
                onClick={() => setLabelsModalOpen(true)}
                className="touch-target sm:min-h-0 flex items-center gap-1.5 px-4 py-2 border border-gray-200 rounded-xl text-sm font-medium hover:bg-gray-50"
              >
                <Tags size={15} /> Etiquetas
              </button>
              <button
                type="button"
                onClick={() => setShowModifierGroups(true)}
                className="touch-target sm:min-h-0 flex items-center gap-1.5 px-4 py-2 border border-[rgb(var(--p300))] text-[rgb(var(--p700))] rounded-xl text-sm font-medium hover:bg-[rgb(var(--p50))]"
              >
                <Layers size={15} /> Grupos de extras
              </button>
            </>
          )}
          {canCreateProducts && <button
            onClick={openNew}
            className="flex items-center gap-1.5 px-4 py-2 bg-[rgb(var(--p600))] text-white rounded-xl text-sm font-medium hover:opacity-90"
          >
            <Plus size={15} /> {pageMode === 'service' ? 'Nuevo servicio' : 'Nuevo producto'}
          </button>}
        </div>
      </div>

      {/* Móvil (<768px, cubre celulares en vertical Y horizontal): se prioriza la lista — solo
          "Nuevo producto" y el buscador quedan a la vista; el resto (Excel, precio, extras,
          categoría, marca, solo inactivos, por página) va al modal de "Filtros" para no ocupar
          toda la pantalla antes de ver un solo producto. */}
      <div className="md:hidden space-y-2">
        {canCreateProducts && <button
          onClick={openNew}
          className="touch-target flex w-full items-center justify-center gap-1.5 px-4 py-2.5 bg-[rgb(var(--p600))] text-white rounded-xl text-sm font-medium hover:opacity-90"
        >
          <Plus size={15} /> {pageMode === 'service' ? 'Nuevo servicio' : 'Nuevo producto'}
        </button>}
        <div className="flex gap-2">
          <div className="relative flex-1 min-w-0">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input className="w-full border border-gray-200 rounded-xl pl-8 pr-3 py-2.5 text-base"
              placeholder={pageMode === 'service' ? 'Buscar servicio…' : 'Buscar producto…'}
              value={q}
              onChange={e => setQ(e.target.value)}
            />
          </div>
          <button
            type="button"
            onClick={() => setFiltersModalOpen(true)}
            className="touch-target shrink-0 flex items-center gap-1.5 px-3.5 rounded-xl border border-gray-200 bg-white text-sm font-medium text-gray-700 hover:bg-gray-50"
          >
            <SlidersHorizontal size={16} /> Filtros
          </button>
        </div>
      </div>

      {/* Escritorio/tablet (≥768px): fila de filtros completa, como siempre. */}
      <div className="hidden md:flex gap-3 flex-wrap">
        <div className="relative flex-1 min-w-52">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input className="w-full border border-gray-200 rounded-xl pl-8 pr-3 py-2 text-sm"
            placeholder={pageMode === 'service' ? 'Buscar servicio… (mín. 2 caracteres)' : 'Buscar producto… (mín. 2 caracteres)'}
            value={q}
            onChange={e => setQ(e.target.value)}
          />
        </div>
        {categories.filter(Boolean).length >= MIN_OPTIONS_FOR_SEARCH ? (
          <SearchSelect
            options={categories.filter(Boolean).map(c => ({ value: String(c.id), label: categoryLabel(c, branches) }))}
            value={String(catFilter ?? '')}
            onChange={(v) => setCatFilter(v ? Number(v) : undefined)}
            placeholder="Todas las categorías"
          />
        ) : (
          <select className="border border-gray-200 rounded-xl px-3 py-2 text-sm"
            value={catFilter ?? ''} onChange={e => setCatFilter(e.target.value ? Number(e.target.value) : undefined)}>
            <option value="">Todas las categorías</option>
            {categories.filter(Boolean).map(c => <option key={c.id} value={c.id}>{categoryLabel(c, branches)}</option>)}
          </select>
        )}
        {brands.filter(Boolean).length >= MIN_OPTIONS_FOR_SEARCH ? (
          <SearchSelect
            options={brands.filter(Boolean).map(b => ({ value: String(b.id), label: b.name }))}
            value={String(brandFilter ?? '')}
            onChange={(v) => setBrandFilter(v ? Number(v) : undefined)}
            placeholder="Todas las marcas"
          />
        ) : (
          <select className="border border-gray-200 rounded-xl px-3 py-2 text-sm"
            value={brandFilter ?? ''} onChange={e => setBrandFilter(e.target.value ? Number(e.target.value) : undefined)}>
            <option value="">Todas las marcas</option>
            {brands.filter(Boolean).map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        )}
        <label className="flex items-center gap-2 cursor-pointer px-3 py-2 text-sm text-gray-700">
          <input type="checkbox" checked={onlyInactive} onChange={e => setOnlyInactive(e.target.checked)} className="rounded" />
          Solo inactivos
        </label>
        {branches.length > 1 && (
          <label className="flex items-center gap-2 cursor-pointer px-3 py-2 text-sm text-gray-700" title="Por defecto se listan solo los de la sucursal activa">
            <input type="checkbox" checked={showAllBranches} onChange={e => setShowAllBranches(e.target.checked)} className="rounded" />
            Ver todas las sucursales
          </label>
        )}
        <div className="flex items-center gap-2">
          <span className="text-sm text-gray-600 whitespace-nowrap">Mostrar</span>
          <select
            className="border border-gray-200 rounded-xl px-3 py-2 text-sm"
            value={perPage}
            onChange={e => { setPerPage(Number(e.target.value)); setPage(1) }}
          >
            {PER_PAGE_OPTIONS.map(n => (
              <option key={n} value={n}>{n}</option>
            ))}
          </select>
          <span className="text-sm text-gray-600 whitespace-nowrap">por página</span>
        </div>
      </div>

      {/* Móvil: modal con todo lo que no cabe en la barra compacta de arriba. */}
      <Modal open={filtersModalOpen} onClose={() => setFiltersModalOpen(false)} contentClassName="max-w-md">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-gray-800">Filtros</h3>
          <button
            type="button"
            onClick={() => setFiltersModalOpen(false)}
            className="p-1.5 rounded-lg hover:bg-gray-100"
            aria-label="Cerrar filtros"
          >
            <X size={18} />
          </button>
        </div>
        {pageMode === 'product' && (
          <div className="grid grid-cols-2 gap-2">
            {canCreateProducts && <button
              type="button"
              onClick={() => { setFiltersModalOpen(false); setImportModalOpen(true) }}
              className="touch-target flex items-center justify-center gap-1.5 px-3 py-2.5 border border-gray-200 rounded-xl text-sm font-medium hover:bg-gray-50"
            >
              <FileSpreadsheet size={15} /> Importar Excel
            </button>}
            <button
              type="button"
              onClick={() => void handleExport()}
              disabled={exporting}
              className="touch-target flex items-center justify-center gap-1.5 px-3 py-2.5 border border-gray-200 rounded-xl text-sm font-medium hover:bg-gray-50 disabled:opacity-50"
            >
              {exporting ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />} Exportar Excel
            </button>
            {canEditBranchData && <button
              type="button"
              onClick={() => { setFiltersModalOpen(false); setPriceUpdateModalOpen(true) }}
              className="touch-target flex items-center justify-center gap-1.5 px-3 py-2.5 border border-gray-200 rounded-xl text-sm font-medium hover:bg-gray-50"
            >
              <Tag size={15} /> Actualizar precio
            </button>}
            <button
              type="button"
              onClick={() => { setFiltersModalOpen(false); setLabelsModalOpen(true) }}
              className="touch-target flex items-center justify-center gap-1.5 px-3 py-2.5 border border-gray-200 rounded-xl text-sm font-medium hover:bg-gray-50"
            >
              <Tags size={15} /> Etiquetas
            </button>
            <button
              type="button"
              onClick={() => { setFiltersModalOpen(false); setShowModifierGroups(true) }}
              className="touch-target flex items-center justify-center gap-1.5 px-3 py-2.5 border border-[rgb(var(--p300))] text-[rgb(var(--p700))] rounded-xl text-sm font-medium hover:bg-[rgb(var(--p50))]"
            >
              <Layers size={15} /> Grupos de extras
            </button>
          </div>
        )}
        <div className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Categoría</label>
            {categories.filter(Boolean).length >= MIN_OPTIONS_FOR_SEARCH ? (
              <SearchSelect
                options={categories.filter(Boolean).map(c => ({ value: String(c.id), label: categoryLabel(c, branches) }))}
                value={String(catFilter ?? '')}
                onChange={(v) => setCatFilter(v ? Number(v) : undefined)}
                placeholder="Todas las categorías"
              />
            ) : (
              <select className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm"
                value={catFilter ?? ''} onChange={e => setCatFilter(e.target.value ? Number(e.target.value) : undefined)}>
                <option value="">Todas las categorías</option>
                {categories.filter(Boolean).map(c => <option key={c.id} value={c.id}>{categoryLabel(c, branches)}</option>)}
              </select>
            )}
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Marca</label>
            {brands.filter(Boolean).length >= MIN_OPTIONS_FOR_SEARCH ? (
              <SearchSelect
                options={brands.filter(Boolean).map(b => ({ value: String(b.id), label: b.name }))}
                value={String(brandFilter ?? '')}
                onChange={(v) => setBrandFilter(v ? Number(v) : undefined)}
                placeholder="Todas las marcas"
              />
            ) : (
              <select className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm"
                value={brandFilter ?? ''} onChange={e => setBrandFilter(e.target.value ? Number(e.target.value) : undefined)}>
                <option value="">Todas las marcas</option>
                {brands.filter(Boolean).map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            )}
          </div>
          <label className="flex items-center gap-2 cursor-pointer py-1 text-sm text-gray-700">
            <input type="checkbox" checked={onlyInactive} onChange={e => setOnlyInactive(e.target.checked)} className="rounded" />
            Solo inactivos
          </label>
          {branches.length > 1 && (
            <label className="flex items-center gap-2 cursor-pointer px-3 py-2 text-sm text-gray-700" title="Por defecto se listan solo los de la sucursal activa">
              <input type="checkbox" checked={showAllBranches} onChange={e => setShowAllBranches(e.target.checked)} className="rounded" />
              Ver todas las sucursales
            </label>
          )}
          <div className="flex items-center gap-2">
            <span className="text-sm text-gray-600 whitespace-nowrap">Mostrar</span>
            <select
              className="border border-gray-200 rounded-xl px-3 py-2 text-sm"
              value={perPage}
              onChange={e => { setPerPage(Number(e.target.value)); setPage(1) }}
            >
              {PER_PAGE_OPTIONS.map(n => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>
            <span className="text-sm text-gray-600 whitespace-nowrap">por página</span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setFiltersModalOpen(false)}
          className="w-full py-2.5 bg-[rgb(var(--p600))] text-white rounded-xl text-sm font-medium hover:opacity-90"
        >
          Aplicar
        </button>
      </Modal>

      {canSelectRows && selectedCount > 0 && (
        <div className="space-y-2 px-1 py-2 rounded-xl border border-blue-200 bg-blue-50/80">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-blue-900">
              {selectedCount} {pageMode === 'service' ? 'servicio' : 'producto'}{selectedCount === 1 ? '' : 's'} seleccionado{selectedCount === 1 ? '' : 's'}
            </span>
            <button
              type="button"
              onClick={() => setSelectedIds(new Set())}
              className="px-2 py-1 text-xs font-medium border border-gray-200 rounded-lg bg-white text-gray-700 hover:bg-gray-50"
            >
              Limpiar
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {canEditProducts && <>
            <button
              type="button"
              disabled={bulkActionInProgress}
              onClick={() => setBulkToggleOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
            >
              <ToggleLeft size={14} />
              Activar/Desactivar
            </button>
            <button
              type="button"
              disabled={bulkActionInProgress}
              onClick={() => setBulkRestaurantConfirm(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-amber-600 text-white hover:bg-amber-700 disabled:opacity-50"
            >
              <Package size={14} />
              Marcar restaurante
            </button>
            <button
              type="button"
              disabled={bulkActionInProgress}
              onClick={() => setBulkDigitalConfirm(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-purple-600 text-white hover:bg-purple-700 disabled:opacity-50"
            >
              <Eye size={14} />
              Mostrar en catálogo
            </button>
            </>}
            {canEditBranchData && branches.length > 1 && (
              <button
                type="button"
                disabled={bulkActionInProgress}
                onClick={() => {
                  setBulkBranchIds(activeBranchId > 0 ? [activeBranchId] : [])
                  setBulkBranchMode('set')
                  setBulkBranchesOpen(true)
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-teal-600 text-white hover:bg-teal-700 disabled:opacity-50"
              >
                <Store size={14} />
                Asignar a sucursal…
              </button>
            )}
            {canEditProducts && pageMode === 'product' && (
              <button
                type="button"
                disabled={bulkActionInProgress}
                onClick={() => setBulkStockConfirm(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-green-600 text-white hover:bg-green-700 disabled:opacity-50"
              >
                <CheckCircle size={14} />
                Controlar stock
              </button>
            )}
            <button
              type="button"
              disabled={bulkActionInProgress}
              onClick={() => void handlePrintBarcodes()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-700 text-white hover:bg-slate-800 disabled:opacity-50"
            >
              <Barcode size={14} />
              Código de barras
            </button>
            {canDeleteProducts && <button
              type="button"
              onClick={() => setBulkDeleteOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-red-600 text-white hover:bg-red-700"
            >
              <Trash2 size={14} />
              Eliminar
            </button>}
          </div>
        </div>
      )}

      <div className="bg-white rounded-2xl shadow-sm overflow-hidden relative min-h-[200px]">
        {loading && (
          <div
            className="absolute inset-0 z-10 bg-white/70 flex items-center justify-center"
            aria-busy="true"
            aria-live="polite"
          >
            <div className="w-8 h-8 border-2 border-gray-300 border-t-[rgb(var(--p600))] rounded-full animate-spin" />
          </div>
        )}
        <div className="w-full overflow-x-auto">
          <table className="w-full min-w-[720px] text-xs sm:text-sm">
          <thead className="bg-gray-50 border-b border-gray-100">
            <tr>
              {canSelectRows && (
                <th className="text-left px-2 py-3 w-9">
                  <input
                    type="checkbox"
                    checked={allPageSelected}
                    ref={(el) => {
                      if (el) el.indeterminate = somePageSelected && !allPageSelected
                    }}
                    onChange={toggleSelectAllPage}
                    aria-label="Seleccionar todos en esta página"
                    className="rounded border-gray-300"
                  />
                </th>
              )}
              {(
                pageMode === 'service'
                  ? (['Código', 'Servicio', 'Categoría', 'Precio venta', 'IGV', 'Estado', ''] as const)
                  : (['Código', 'Producto', 'Categoría', 'Precio venta', 'IGV', 'Stock', 'Vencimiento', 'Modif.', 'Estado', ''] as const)
              ).map((h) => (
                <th key={h} className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="cascade-rows">
            {products.map(p => (
              <tr key={p.id} className="border-b border-gray-50 hover:bg-gray-50">
                {canSelectRows && (
                  <td className="px-2 py-3">
                    <input
                      type="checkbox"
                      checked={selectedIds.has(p.id)}
                      onChange={() => toggleSelect(p.id)}
                      aria-label={`Seleccionar ${p.name}`}
                      className="rounded border-gray-300"
                    />
                  </td>
                )}
                <td className="px-4 py-3 font-mono text-xs text-gray-500">{p.code || '-'}</td>
                <td className="px-4 py-3">
                  {/* max-w: sin tope, una descripción larga ensancha toda la tabla (el truncate no actúa). */}
                  <div className="flex items-center gap-2 max-w-[26rem]">
                    {caps.images ? (
                      <button
                        type="button"
                        onClick={() => openListImagePicker(p.id)}
                        disabled={listUploadingImageId === p.id || !canEditProducts}
                        title={canEditProducts ? 'Cambiar imagen' : undefined}
                        aria-label={`Cambiar imagen de ${p.name}`}
                        className="group relative w-10 h-10 rounded-xl bg-[rgb(var(--p50))] flex items-center justify-center overflow-hidden flex-shrink-0 border border-transparent hover:border-[rgb(var(--p300))] focus:outline-none focus-visible:ring-2 focus-visible:ring-[rgb(var(--p400))] disabled:opacity-60"
                      >
                        {listUploadingImageId === p.id ? (
                          <RefreshCw size={14} className="animate-spin text-[rgb(var(--p600))]" aria-hidden />
                        ) : p.image_url ? (
                          <>
                            <img
                              src={getProductImageUrl(p.image_url)}
                              alt={p.name}
                              className="w-full h-full object-cover"
                              loading="lazy"
                            />
                            <span className="absolute inset-0 flex items-center justify-center bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity">
                              <Upload size={14} className="text-white" aria-hidden />
                            </span>
                          </>
                        ) : (
                          <>
                            <span className="text-xs font-bold text-[rgb(var(--p400))]">
                              {p.name?.charAt(0).toUpperCase()}
                            </span>
                            <span className="absolute inset-0 flex items-center justify-center bg-black/35 opacity-0 group-hover:opacity-100 transition-opacity">
                              <Upload size={14} className="text-white" aria-hidden />
                            </span>
                          </>
                        )}
                      </button>
                    ) : (
                      <div className="w-10 h-10 rounded-xl bg-[rgb(var(--p50))] flex items-center justify-center overflow-hidden flex-shrink-0">
                        {p.image_url ? (
                          <img
                            src={getProductImageUrl(p.image_url)}
                            alt={p.name}
                            className="w-full h-full object-cover"
                            loading="lazy"
                          />
                        ) : (
                          <span className="text-xs font-bold text-[rgb(var(--p400))]">
                            {p.name?.charAt(0).toUpperCase()}
                          </span>
                        )}
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="font-medium text-gray-800 truncate">{p.name}</p>
                      {p.description && (
                        <p className="text-xs text-gray-500 truncate" title={p.description}>{p.description}</p>
                      )}
                    </div>
                  </div>
                </td>
                <td className="px-4 py-3 text-gray-500 text-xs">
                  {p.category_name ?? categories.find((c) => c.id === p.category_id)?.name ?? '-'}
                </td>
                <td className="px-4 py-3 font-semibold text-gray-800">
                  {p.has_variants && p.min_presentation_price !== undefined && !(Number(p.sale_price) > 0) ? (
                    <>
                      <span className="block text-[10px] font-normal text-gray-400">Desde</span>
                      S/ {formatNumber(p.min_presentation_price)}
                    </>
                  ) : (
                    <>S/ {formatNumber(p.sale_price)}</>
                  )}
                </td>
                <td className="px-4 py-3"><span className="text-xs bg-gray-100 text-gray-600 px-1.5 py-0.5 rounded font-mono">{p.igv_affectation_type}</span></td>
                {pageMode === 'product' && (
                  <>
                    <td className="px-4 py-3">
                      {p.manage_stock ? (
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-sm text-gray-800">
                            {typeof stockByProductId[p.id] === 'number' ? stockByProductId[p.id] : '—'}
                          </span>
                          {canAdjustStock && (
                            <button
                              type="button"
                              onClick={() => setAdjustmentProduct(p)}
                              className="text-xs px-2 py-1 rounded-lg border border-[rgb(var(--p300))] text-[rgb(var(--p700))] hover:bg-[rgb(var(--p50))]"
                            >
                              Ajustar
                            </button>
                          )}
                        </div>
                      ) : (
                        <span className="text-xs text-gray-400">No controla stock</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {p.has_expiry_date && p.expiry_date ? (() => {
                        const dateStr = String(p.expiry_date).slice(0, 10)
                        const status = getProductExpiryStatus(dateStr)
                        return (
                          <span
                            className={clsx(
                              'inline-flex flex-col gap-0.5 rounded-lg px-2 py-1 text-xs font-medium',
                              PRODUCT_EXPIRY_BADGE_CLASS[status],
                            )}
                            title={status === 'expired' ? 'Producto vencido' : status === 'critical' ? 'Vence en 7 días o menos' : status === 'warning' ? 'Vence en 30 días o menos' : 'Vigente'}
                          >
                            <span>{formatExpiryDisplay(dateStr)}</span>
                          </span>
                        )
                      })() : (
                        <span className="text-xs text-gray-400">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {(p as Product).has_modifiers ? (
                        <span className="text-xs bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded">Modificadores</span>
                      ) : (
                        <span className="text-xs text-gray-400">—</span>
                      )}
                    </td>
                  </>
                )}
                <td className="px-4 py-3"><span className={`text-xs px-2 py-0.5 rounded-full font-medium ${p.active ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}>{p.active ? 'Activo' : 'Inactivo'}</span></td>
                <td className="px-4 py-3">
                  <div className="flex gap-1 justify-end">
                    {canEditBranchPrices && pageMode === 'product' && (
                      <button
                        type="button"
                        onClick={() => {
                          setBranchPricesTarget(p)
                          setBranchPricesOpen(true)
                        }}
                        className="p-1.5 text-emerald-600 hover:bg-emerald-50 rounded-lg"
                        title="Precio por sucursal"
                      >
                        <Tag size={14} />
                      </button>
                    )}
                    {canEditProducts && <button onClick={() => handleToggle(p)} className="p-1.5 rounded-lg" title="Activar/Desactivar">
                      {p.active ? <ToggleRight size={16} className="text-green-600 hover:bg-green-50" /> : <ToggleLeft size={16} className="text-gray-400 hover:text-gray-600 hover:bg-gray-100" />}
                    </button>}
                    {canEditProducts && <button onClick={() => openEdit(p)} className="p-1.5 text-[rgb(var(--p600))] hover:bg-[rgb(var(--p50))] rounded-lg" title="Editar"><Pencil size={14} /></button>}
                    {canDeleteProducts && (
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(p)}
                        className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg"
                        title="Eliminar"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
        {products.length === 0 && !loading && (
          <div className="text-center py-10 text-gray-400 text-sm">
            {pageMode === 'service' ? 'No se encontraron servicios' : 'No se encontraron productos'}
          </div>
        )}
      </div>

      {/* Paginación */}
      {total > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 py-2 px-1">
          <p className="text-sm text-gray-600">
            Mostrando {formatCount((page - 1) * perPage + 1)}-{formatCount(Math.min(page * perPage, total))} de {formatCount(total)}{' '}
            {pageMode === 'service' ? 'servicios' : 'productos'}
          </p>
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

      {/* Modal crear/editar */}
      <Modal
        open={show}
        onClose={closeProductModal}
        closeOnBackdropClick={false}
        contentClassName={PRODUCT_FORM_MODAL_CLASS}
      >
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-6 md:p-7 space-y-4">
        <h3 className="text-base sm:text-lg font-bold text-gray-800 pr-2">
          {pageMode === 'service'
            ? editing
              ? 'Editar servicio'
              : 'Nuevo servicio'
            : editing
              ? 'Editar producto'
              : 'Nuevo producto'}
        </h3>

        {/* Pestañas: visibles también al crear. Cambiar de pestaña NUNCA registra el producto: se
            registra con Guardar. Unidades de venta y Atributos necesitan el producto ya registrado
            y, en un alta, muestran un botón explícito para hacerlo (ver ensureProductCreated).
            Stock no aplica hasta que el producto exista. */}
        <div className="flex gap-1 border-b border-gray-100 pb-2 overflow-x-auto -mt-1">
          {(
            [
              'general',
              'modificadores',
              caps.saleUnitsTab && 'unidades',
              caps.attributesTab && 'atributos',
              caps.stockTab && 'stock',
            ].filter(Boolean) as AdvancedTab[]
          ).map((tab) => (
            <button
              key={tab}
              type="button"
              disabled={saving}
              onClick={() => setActiveTab(tab)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap disabled:opacity-50 ${
                activeTab === tab ? 'bg-[rgb(var(--p100))] text-[rgb(var(--p700))]' : 'text-gray-600 hover:bg-gray-100'
              }`}
            >
              {tab === 'general' && 'General'}
              {tab === 'modificadores' && (pageMode === 'service' ? 'Presentaciones' : 'Presentaciones y extras')}
              {tab === 'unidades' && 'Unidades de venta'}
              {tab === 'atributos' && 'Atributos'}
              {tab === 'stock' && 'Stock'}
            </button>
          ))}
        </div>

        {activeTab === 'general' && <>
        {caps.images && (
          <div className="min-w-0">
            <label className="block text-xs font-medium text-gray-600 mb-1">Imagen del {pageMode === 'service' ? 'servicio' : 'producto'}</label>
            <div className="flex flex-wrap items-center gap-3">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={handleFormImageSelect}
                disabled={saving || uploadingImage}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={saving || uploadingImage}
                title="Subir o cambiar imagen"
                className="group relative w-20 h-20 rounded-xl overflow-hidden bg-gray-100 border border-gray-200 flex-shrink-0 hover:border-[rgb(var(--p300))] focus:outline-none focus-visible:ring-2 focus-visible:ring-[rgb(var(--p400))] disabled:opacity-50"
              >
                {formImagePreview ? (
                  <>
                    <img src={formImagePreview} alt="Vista previa" className="w-full h-full object-cover" />
                    <span className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity">
                      <Upload size={16} className="text-white" aria-hidden />
                    </span>
                  </>
                ) : (
                  <span className="flex flex-col items-center justify-center h-full text-[rgb(var(--p600))] gap-1">
                    <Upload size={18} aria-hidden />
                    <span className="text-[10px] font-medium">Subir</span>
                  </span>
                )}
              </button>
              <div className="min-w-0">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={saving || uploadingImage}
                  className="flex items-center gap-1.5 px-3 py-1.5 border border-[rgb(var(--p300))] rounded-xl text-xs font-medium text-[rgb(var(--p700))] hover:bg-[rgb(var(--p50))] disabled:opacity-50"
                >
                  <Upload size={12} /> {formImagePreview ? 'Cambiar imagen' : 'Subir imagen'}
                </button>
                <p className="text-[11px] text-gray-400 mt-1">
                  JPG, PNG o WebP · máx. 5 MB
                  {!editing && pendingImageFile ? ' · Se subirá al guardar' : ''}
                </p>
              </div>
            </div>
          </div>
        )}
        {caps.images && (
          <ProductGalleryEditor
            productId={editing?.id ?? null}
            pending={pendingGallery}
            onPendingChange={setPendingGallery}
            onMainChanged={(url) => {
              setF('image_url', url)
              if (editing) setProducts((prev) => prev.map((p) => (p.id === editing.id ? { ...p, image_url: url } : p)))
            }}
            disabled={saving || uploadingImage}
          />
        )}
        <div className={PRODUCT_FORM_GRID}>
          <div className="min-w-0 col-span-2 lg:col-span-1">
            <label className="block text-xs font-medium text-gray-600 mb-1">
              {pageMode === 'product' ? 'Código (barras)' : 'Código'}
            </label>
            <div className="flex flex-row items-start gap-2">
              <div
                className={clsx(
                  'flex flex-1 min-w-0 rounded-xl border overflow-hidden bg-white focus-within:ring-2',
                  pageMode === 'product' && codeBarcodeScan.scannerMode
                    ? 'border-primary-300 focus-within:ring-primary-500/40 focus-within:border-primary-400'
                    : 'border-gray-200 focus-within:ring-[rgb(var(--p200))] focus-within:border-[rgb(var(--p400))]',
                )}
              >
                {pageMode === 'product' && codeBarcodeScan.scannerMode && (
                  <span className="pl-2.5 flex items-center text-primary-600 shrink-0">
                    <ScanBarcode size={16} aria-hidden />
                  </span>
                )}
                <input
                  ref={pageMode === 'product' ? codeBarcodeScan.inputRef : undefined}
                  className="flex-1 min-w-0 px-3 py-2.5 sm:py-2 text-base sm:text-sm font-mono border-0 outline-none bg-transparent"
                  placeholder={
                    pageMode === 'product' && codeBarcodeScan.scannerMode
                      ? codeBarcodeScan.cameraScannerOpen
                        ? 'Cámara activa — apunta al código'
                        : 'Escanear con lector físico o pegar código…'
                      : pageMode === 'product'
                        ? 'Código de barras'
                        : 'Ej. A3K9Z1'
                  }
                  value={form.code ?? ''}
                  onChange={(e) => setF('code', e.target.value)}
                  onKeyDown={pageMode === 'product' ? codeBarcodeScan.handleKeyDown : undefined}
                  inputMode={pageMode === 'product' ? codeBarcodeScan.captureInputMode : undefined}
                  aria-label={pageMode === 'product' ? 'Código de barras' : 'Código de producto'}
                  autoComplete="off"
                />
                <button
                  type="button"
                  title="Generar otro código"
                  aria-label="Generar otro código"
                  className="touch-target sm:min-h-0 sm:min-w-0 shrink-0 px-2.5 border-l border-gray-200 text-[rgb(var(--p600))] hover:bg-[rgb(var(--p50))] active:bg-[rgb(var(--p100))] transition-colors"
                  onClick={() => setF('code', generateRandomProductCode())}
                >
                  <RefreshCw size={16} strokeWidth={2} className="mx-auto" />
                </button>
              </div>
              {pageMode === 'product' && (
                <ScannerModeControl
                  active={codeBarcodeScan.scannerMode}
                  mode={codeBarcodeScan.usingCameraNow ? 'camera' : 'reader'}
                  canUseCamera={codeBarcodeScan.useCameraBarcodeScanner}
                  onSelect={codeBarcodeScan.selectScannerMode}
                  softKeyboard={codeBarcodeScan.softKeyboard}
                  onToggleSoftKeyboard={codeBarcodeScan.toggleSoftKeyboard}
                />
              )}
            </div>
            {pageMode === 'product' && codeBarcodeScan.scannerMode && !codeBarcodeScan.cameraScannerOpen && (
              <p className="mt-1.5 text-xs text-gray-500 leading-snug">
                Escanee con el lector físico (pistola) o pegue el código. El valor se rellena en el campo al escanear.
              </p>
            )}
            {pageMode === 'product' && codeBarcodeScan.scannerMode && codeBarcodeScan.cameraScannerOpen && (
              <p className="mt-1.5 text-xs text-primary-700 leading-snug">
                Apunta la cámara al código de barras del producto.
              </p>
            )}
          </div>
          <div className="min-w-0 col-span-2 lg:col-span-1">
            <label className="block text-xs font-medium text-gray-600 mb-1">Nombre *</label>
            <input className={PRODUCT_FORM_INPUT} value={form.name} onChange={e => setF('name', e.target.value)} />
          </div>
        </div>
        {pageMode === 'product' ? (
          <div className={PRODUCT_FORM_GRID}>
            <div className="min-w-0">
              <label className="block text-xs font-medium text-gray-600 mb-1">Unidad</label>
              <select
                className={PRODUCT_FORM_INPUT}
                value={form.unit_id ?? ''}
                onChange={(e) => {
                  const selected = units.find((u) => u.id === Number(e.target.value))
                  setForm((f) => ({
                    ...f,
                    unit_id: selected?.id ?? null,
                    unit: selected?.code ?? f.unit,
                  }))
                }}
              >
                {/* Producto ya guardado con una unidad que el select no trae cargada todavía
                    (recién creada desde otra pestaña) — se muestra igual en vez de forzar NIU. */}
                {form.unit_id != null && !units.some((u) => u.id === form.unit_id) && (
                  <option value={form.unit_id}>{productUnitFormDisplayName(form.unit)}</option>
                )}
                {units.length === 0 && <option value="">Cargando…</option>}
                {units.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.code} - {u.name}
                  </option>
                ))}
              </select>
            </div>
            {categoryField}
          </div>
        ) : (
          categoryField
        )}
        {brandField}
        <div className={PRODUCT_FORM_GRID}>
          <div className="min-w-0">
            <div className="flex items-center justify-between gap-2 mb-1">
              <label className="block text-xs font-medium text-gray-600">Precio venta *{weightUnitShort(form.unit) ? ` (S/ por ${weightUnitShort(form.unit)})` : ''}</label>
              <button
                type="button"
                onClick={() => void openBranchPrices()}
                disabled={saving}
                className="flex items-center gap-1 text-[11px] font-semibold text-[rgb(var(--p700))] hover:text-[rgb(var(--p900))] disabled:opacity-50"
              >
                <Store size={12} aria-hidden />
                Precio por sucursal
              </button>
            </div>
            {/* MoneyAmountInput: permite vaciar y teclear libre; el input number crudo con
                value=0 no dejaba borrar el cero (Number('')||0 lo devolvía a 0). */}
            <MoneyAmountInput
              className={PRODUCT_FORM_INPUT}
              value={form.sale_price}
              onChange={v => setF('sale_price', Math.max(0, v))}
              emptyWhenZero
              clearOnFocus
            />
            {form.price_branch_id ? (
              <p className="mt-1 text-[11px] text-amber-700">
                Precio propio de {branches.find((b) => b.id === form.price_branch_id)?.name ?? 'esta sucursal'}: el
                cambio se guarda solo ahí.
              </p>
            ) : null}
            {/* Las presentaciones ya no se ven en General (viven en su pestaña): sin esta nota no
                se entiende por qué el precio base puede quedar vacío. */}
            {form.has_variants && (
              <button
                type="button"
                onClick={() => setActiveTab('modificadores')}
                className="mt-1 text-left text-[11px] text-[rgb(var(--p700))] hover:underline"
              >
                Tiene {presentations.filter(p => p.name.trim()).length} presentación(es) con precio propio — ver
                pestaña Presentaciones
              </button>
            )}
          </div>
          {pageMode === 'product' && canViewCost && (
            <div className="min-w-0">
              <label className="block text-xs font-medium text-gray-600 mb-1">Precio compra{weightUnitShort(form.unit) ? ` (S/ por ${weightUnitShort(form.unit)})` : ''}</label>
              <MoneyAmountInput
                className={PRODUCT_FORM_INPUT}
                value={form.purchase_price ?? 0}
                onChange={v => setF('purchase_price', Math.max(0, v))}
                emptyWhenZero
                clearOnFocus
              />
            </div>
          )}
        </div>
        <div className={PRODUCT_FORM_GRID}>
          <div className="min-w-0">
            <label className="block text-xs font-medium text-gray-600 mb-1">Tipo afectación IGV</label>
            <select className={PRODUCT_FORM_INPUT} value={form.igv_affectation_type} onChange={e => {
              const v = e.target.value
              setF('igv_affectation_type', v)
              if (!isGravadoIgv(v)) setF('price_includes_igv', false)
            }}>
              {PRODUCT_IGV_AFFECTATION_OPTIONS.map(t => <option key={t.code} value={t.code}>{t.label}</option>)}
            </select>
          </div>
          {isGravadoIgv(form.igv_affectation_type) && (
            <div className="flex flex-col justify-end min-w-0">
              <label className="flex items-center gap-2 cursor-pointer py-2 touch-manipulation">
                <div onClick={() => setF('price_includes_igv', !form.price_includes_igv)} className={`w-11 h-6 shrink-0 rounded-full transition-colors ${form.price_includes_igv ? 'bg-[rgb(var(--p500))]' : 'bg-gray-300'}`}>
                  <div className={`w-5 h-5 bg-white rounded-full shadow mt-0.5 transition-transform ${form.price_includes_igv ? 'translate-x-5 ml-0.5' : 'translate-x-0.5'}`} />
                </div>
                <span className="text-xs sm:text-sm text-gray-600">Precio incluye IGV</span>
              </label>
            </div>
          )}
        </div>
        {pageMode === 'product' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-gray-100 bg-gray-50/60 p-3 sm:p-4">
            <label className="flex items-center gap-2.5 cursor-pointer touch-manipulation min-h-[2.75rem] sm:min-h-0">
              <input type="checkbox" checked={form.manage_stock} disabled={Boolean(form.manage_series)} onChange={(e) => {
                const on = e.target.checked
                setF('manage_stock', on)
                if (!on) setForm((f) => ({ ...f, manage_stock: false, initial_stock: undefined }))
              }} className="rounded w-4 h-4 shrink-0 disabled:opacity-60" />
              <span className="text-sm text-gray-700">Control stock</span>
              {form.manage_series && <span className="text-xs text-gray-500">(obligatorio: el producto maneja series)</span>}
            </label>
            {weightUnitShort(form.unit) && (
              <p className="text-xs text-gray-500 sm:col-span-2">
                Producto por {weightUnitShort(form.unit) === 'kg' ? 'kilo' : 'litro'}: registra el precio y el stock de UN {weightUnitShort(form.unit) === 'kg' ? 'kilo' : 'litro'}. En el punto de venta se elige cuánto lleva el cliente ({weightUnitShort(form.unit) === 'kg' ? 'gramos, kilos o un monto en soles' : 'mililitros, litros o un monto en soles'}) y el precio se calcula solo.
              </p>
            )}
            {form.manage_stock && (
              <div className="flex flex-row flex-wrap items-center gap-x-4 gap-y-2 sm:col-span-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-xs text-gray-600 shrink-0 whitespace-nowrap">Stock mín{weightUnitShort(form.unit) ? ` (${weightUnitShort(form.unit)})` : ''}:</span>
                  <input
                    type="number"
                    min={0}
                    step={unitAllowsDecimals(form.unit ?? '') ? 'any' : 1}
                    inputMode={unitAllowsDecimals(form.unit ?? '') ? 'decimal' : 'numeric'}
                    className="w-20 sm:w-24 border border-gray-200 rounded-lg px-2 py-2 sm:py-1 text-base sm:text-sm"
                    value={form.min_stock ?? 0}
                    onChange={(e) => setF('min_stock', Number(e.target.value))}
                  />
                </div>
                {!editing && (
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-xs text-gray-600 shrink-0 whitespace-nowrap">Stock inicial{weightUnitShort(form.unit) ? ` (${weightUnitShort(form.unit)})` : ''}:</span>
                    {/* La divisibilidad sigue a la unidad elegida: Kilos admite 2.5; Unidades solo enteros. */}
                    <input
                      type="number"
                      min={0}
                      step={unitAllowsDecimals(form.unit ?? '') ? 'any' : 1}
                      inputMode={unitAllowsDecimals(form.unit ?? '') ? 'decimal' : 'numeric'}
                      className="w-24 sm:w-28 border border-gray-200 rounded-lg px-2 py-2 sm:py-1 text-base sm:text-sm"
                      value={form.initial_stock != null ? form.initial_stock : ''}
                      onChange={(e) => {
                        const raw = e.target.value
                        if (raw === '') {
                          setF('initial_stock', undefined)
                          return
                        }
                        const n = Math.max(0, Number(raw) || 0)
                        const factor = 10 ** QUANTITY_MAX_DECIMALS
                        // Con series cada unidad lleva su serie: solo cantidades enteras.
                        const value = unitAllowsDecimals(form.unit ?? '') && !form.manage_series
                          ? Math.round(n * factor) / factor
                          : Math.round(n)
                        setForm((f) => ({ ...f, initial_stock: value, initial_serials: f.manage_series ? resizeSerials(f.initial_serials, value) : undefined }))
                      }}
                      onBlur={() => {
                        // Al indicar el stock inicial de un producto con series se piden las series (una casilla por unidad).
                        const q = form.initial_stock ?? 0
                        if (form.manage_series && q > 0 && q <= MAX_INITIAL_SERIALS && !checkSerials(resizeSerials(form.initial_serials, q), q).ok) {
                          setSerialsModalOpen(true)
                        }
                      }}
                      placeholder="0"
                    />
                    {form.manage_series && (form.initial_stock ?? 0) > 0 && (
                      <button
                        type="button"
                        onClick={() => setSerialsModalOpen(true)}
                        className={clsx(
                          'shrink-0 rounded-lg border px-2.5 py-1.5 text-xs font-semibold',
                          checkSerials(resizeSerials(form.initial_serials, form.initial_stock), form.initial_stock ?? 0).ok
                            ? 'border-green-300 bg-green-50 text-green-700'
                            : 'border-amber-300 bg-amber-50 text-amber-800',
                        )}
                      >
                        Series ({checkSerials(resizeSerials(form.initial_serials, form.initial_stock), form.initial_stock ?? 0).filled}/{form.initial_stock})
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
            <label className="flex items-center gap-2.5 cursor-pointer touch-manipulation min-h-[2.75rem] sm:min-h-0 sm:col-span-2">
              <input
                type="checkbox"
                checked={form.has_expiry_date ?? false}
                onChange={(e) => {
                  const on = e.target.checked
                  setForm(f => ({
                    ...f,
                    has_expiry_date: on,
                    expiry_date: on ? f.expiry_date ?? '' : null,
                  }))
                }}
                className="rounded w-4 h-4 shrink-0"
              />
              <span className="text-sm text-gray-700">Tiene fecha de vencimiento</span>
            </label>
            {form.has_expiry_date && (
              <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2 min-w-0 sm:col-span-2">
                <span className="text-xs text-gray-600 shrink-0">Vence:</span>
                <input
                  type="date"
                  className={`${PRODUCT_FORM_INPUT} sm:max-w-xs`}
                  value={(form.expiry_date ?? '').slice(0, 10)}
                  onChange={(e) => setF('expiry_date', e.target.value || null)}
                />
              </div>
            )}
            <label className="flex items-center gap-2.5 cursor-pointer touch-manipulation min-h-[2.75rem] sm:min-h-0">
              <input type="checkbox" checked={form.is_restaurant ?? false} onChange={(e) => setF('is_restaurant', e.target.checked)} className="rounded w-4 h-4 shrink-0" />
              <span className="text-sm text-gray-700">Producto de restaurante</span>
            </label>
            {form.is_restaurant && (
              <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2 min-w-0 sm:col-span-2">
                <span className="text-xs text-gray-600 shrink-0">Área prep.:</span>
                <select
                  className={`${PRODUCT_FORM_INPUT} sm:max-w-xs`}
                  value={form.preparation_area ?? ''}
                  onChange={(e) => setF('preparation_area', e.target.value)}
                >
                  {PREPARATION_AREAS.map((a) => (
                    <option key={a.value || 'none'} value={a.value}>{a.label}</option>
                  ))}
                </select>
              </div>
            )}
            {/* Canal de difusión: independiente de "Producto de restaurante" (que es del módulo
                Restaurante/comandas). Controla si el producto aparece en la tienda pública. */}
            <label className="flex items-center gap-2.5 cursor-pointer touch-manipulation min-h-[2.75rem] sm:min-h-0 sm:col-span-2">
              <input
                type="checkbox"
                checked={form.show_in_digital_catalog ?? false}
                onChange={(e) => setF('show_in_digital_catalog', e.target.checked)}
                className="rounded w-4 h-4 shrink-0"
              />
              <span className="text-sm text-gray-700">Mostrar en Catálogo Digital (tienda virtual)</span>
            </label>
          </div>
        )}

        {pageMode === 'service' && caps.digitalCatalog && (
          <div className="rounded-xl border border-gray-100 bg-gray-50/60 p-3 sm:p-4">
            {/* Canal de difusión: el servicio aparece en la tienda pública (con su imagen y galería). */}
            <label className="flex items-center gap-2.5 cursor-pointer touch-manipulation min-h-[2.75rem] sm:min-h-0">
              <input
                type="checkbox"
                checked={form.show_in_digital_catalog ?? false}
                onChange={(e) => setF('show_in_digital_catalog', e.target.checked)}
                className="rounded w-4 h-4 shrink-0"
              />
              <span className="text-sm text-gray-700">Mostrar en Catálogo Digital (tienda virtual)</span>
            </label>
          </div>
        )}

        {renderBranchAvailability()}

        {/* Más opciones (colapsable) — solo catálogo de productos */}
        {pageMode === 'product' && (
        <div className="border border-gray-100 rounded-xl overflow-hidden">
          <button type="button" onClick={() => setShowMoreOptions(!showMoreOptions)} className="w-full flex items-center justify-between px-3 py-3 sm:py-2 text-left text-sm text-gray-600 hover:bg-gray-50 touch-manipulation">
            <span className="font-medium">Más opciones</span>
            {showMoreOptions ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
          </button>
          {showMoreOptions && (
            <div className="px-3 pb-3 pt-0 space-y-3 border-t border-gray-100">
              <div className="min-w-0">
                <label className="block text-xs font-medium text-gray-600 mb-1">Descripción</label>
                <textarea className={`${PRODUCT_FORM_INPUT} resize-none min-h-[5rem]`} rows={2} value={form.description ?? ''} onChange={e => setF('description', e.target.value)} placeholder="Opcional" />
              </div>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={form.manage_series ?? false} onChange={e => {
                  // Las series se guardan en el inventario: sin control de stock la compra las pierde.
                  const on = e.target.checked
                  setForm(f => ({
                    ...f,
                    manage_series: on,
                    manage_stock: on ? true : f.manage_stock,
                    // Al quitar las series se descartan las ya escritas; al ponerlas se arma una casilla por unidad.
                    initial_serials: on ? resizeSerials(f.initial_serials, f.initial_stock) : undefined,
                  }))
                }} className="rounded" />
                <span className="text-sm text-gray-700">Maneja series/lotes</span>
              </label>
              {/* Presentaciones y extras ya no se editan aquí: viven solo en su pestaña (antes el
                  mismo control estaba en los dos lugares). */}
            </div>
          )}
        </div>
        )}

        {pageMode === 'service' && (
          <div className="space-y-3">
            <div className="min-w-0">
              <label className="block text-xs font-medium text-gray-600 mb-1">Descripción (opcional)</label>
              <textarea
                className={`${PRODUCT_FORM_INPUT} resize-none min-h-[5rem]`}
                rows={2}
                value={form.description ?? ''}
                onChange={(e) => setF('description', e.target.value)}
                placeholder="Detalle del servicio"
              />
            </div>
            {/* Las presentaciones del servicio (ej. "Corte simple" / "Corte + barba") se editan
                en su pestaña "Presentaciones", igual que en productos. */}
          </div>
        )}
        </>}

        {activeTab === 'modificadores' && (
          panelLoading ? (
            <div className="flex justify-center py-8"><div className="w-6 h-6 border-2 border-gray-300 border-t-transparent rounded-full animate-spin" /></div>
          ) : (
            // ÚNICO lugar donde se editan presentaciones y extras (antes también estaban en
            // General → Más opciones, con el mismo estado, y aquí los extras eran una lista de solo
            // lectura). Todo es estado del formulario: sirve igual al crear y al editar, y se
            // guarda con el Guardar de abajo.
            <div className="text-sm space-y-5">
              <div className="space-y-2">
                <p className="font-medium text-gray-700">Presentaciones</p>
                {renderPresentationsSection(pageMode === 'service'
                  ? 'Tiene presentaciones (ej. duración, nivel, tipo)'
                  : 'Tiene presentaciones (tamaño, empaque, etc.)')}
              </div>
              {pageMode === 'product' && (
                <div className="space-y-2">
                  <p className="font-medium text-gray-700">Extras / adicionales</p>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={form.has_modifiers ?? false} onChange={e => setF('has_modifiers', e.target.checked)} className="rounded" />
                    <span className="text-sm text-gray-700">Tiene extras / adicionales</span>
                  </label>
                  {form.has_modifiers && modifierGroups.length > 0 && (
                    <div className="space-y-2">
                      <p className="text-xs font-medium text-gray-600">Grupos de extras</p>
                      {modifierGroups.map(g => (
                        <label key={g.id} className="flex items-start gap-2 border border-gray-100 rounded-lg p-2 cursor-pointer hover:bg-gray-50">
                          <input
                            type="checkbox"
                            checked={(form.modifier_group_ids ?? []).includes(g.id)}
                            onChange={e => {
                              const ids = form.modifier_group_ids ?? []
                              setF('modifier_group_ids', e.target.checked ? [...ids, g.id] : ids.filter(id => id !== g.id))
                            }}
                            className="rounded mt-0.5"
                          />
                          <span className="min-w-0">
                            <span className="block font-medium text-gray-800">{g.name}</span>
                            <span className="block text-xs text-gray-500">
                              Opciones: {(g.options ?? []).map(o => o.name + (o.extra_price ? ` (+S/ ${formatNumber(o.extra_price)})` : '')).join(', ') || '—'}
                            </span>
                          </span>
                        </label>
                      ))}
                    </div>
                  )}
                  {form.has_modifiers && modifierGroups.length === 0 && (
                    <p className="text-xs text-amber-600">Crea grupos con el botón &quot;Grupos de extras&quot; de la lista de productos y asígnalos aquí.</p>
                  )}
                </div>
              )}
            </div>
          )
        )}

        {(activeTab === 'unidades' || activeTab === 'atributos') && !editing && (
          <div className="rounded-xl border border-[rgb(var(--p200))] bg-[rgb(var(--p50))]/40 p-4 text-sm space-y-3">
            <p className="text-gray-700">
              {activeTab === 'unidades' ? 'Las unidades de venta' : 'Los atributos'} se configuran sobre un{' '}
              {pageMode === 'service' ? 'servicio' : 'producto'} ya registrado. Completa los datos de General y
              regístralo para continuar aquí, o usa Guardar desde General y configúralo después al editar.
            </p>
            <button
              type="button"
              disabled={saving}
              onClick={() => void ensureProductCreated()}
              className="px-4 py-2 rounded-xl bg-[rgb(var(--p600))] text-white text-sm font-medium disabled:opacity-50"
            >
              {saving ? 'Registrando...' : `Registrar ${pageMode === 'service' ? 'servicio' : 'producto'} y continuar`}
            </button>
          </div>
        )}

        {activeTab === 'unidades' && editing && (
          <SaleUnitsModal
            embedded
            open
            productId={editing.id}
            productName={editing.name}
            baseUnitLabel={productUnitFormDisplayName(editing.unit ?? '')}
            baseUnitCode={editing.unit ?? ''}
            basePrice={Number(editing.sale_price) || 0}
            onClose={() => {}}
          />
        )}

        {activeTab === 'atributos' && editing && (
          <ProductAttributesModal
            embedded
            open
            productId={editing.id}
            productName={editing.name}
            onClose={() => {}}
          />
        )}

        {activeTab === 'stock' && (
          <div className="text-sm space-y-4">
            {editing?.manage_stock && (
              <div className="overflow-x-auto">
                <p className="font-medium text-gray-700 mb-1">
                  {editing?.has_variants ? 'Stock por sucursal y presentación' : 'Stock por sucursal'}
                </p>
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b">
                      <th className="text-left py-2">Sucursal</th>
                      {editing?.has_variants && <th className="text-left py-2">Presentación</th>}
                      <th className="text-right py-2">Cantidad</th>
                    </tr>
                  </thead>
                  <tbody className="cascade-rows">
                    {stockRows.length === 0 && (
                      <tr><td colSpan={editing?.has_variants ? 3 : 2} className="py-4 text-gray-400 text-center">Sin stock registrado</td></tr>
                    )}
                    {stockRows.map((s, i) => (
                      <tr key={i} className="border-b border-gray-50">
                        <td className="py-2">{branchName(s.branch_id)}</td>
                        {editing?.has_variants && <td className="py-2">{s.presentation_name || '—'}</td>}
                        <td className="text-right py-2 font-mono">{formatQty(s.quantity)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="text-gray-500 mt-2">Total: {formatQty(stockRows.reduce((a, s) => a + Number(s.quantity), 0))}</p>
                <div className="flex gap-2 mt-3 flex-wrap">
                  <Link to={`/inventory/kardex?product_id=${editing?.id}`} className="text-xs text-[rgb(var(--p600))] hover:underline">Ver Kardex completo</Link>
                  <Link to="/inventory/transfers" className="text-xs text-[rgb(var(--p600))] hover:underline">Ir a Transferencias</Link>
                </div>
              </div>
            )}
            {editing?.manage_series && (
              <div>
                <p className="font-medium text-gray-700 mb-1">Números de serie</p>
                {panelSerials.length === 0 ? (
                  <p className="text-gray-400 text-xs">Sin series registradas (se registran al comprar o transferir).</p>
                ) : (
                  <div className="max-h-40 overflow-y-auto border border-gray-100 rounded-lg">
                    <table className="w-full text-xs">
                      <thead className="bg-gray-50 sticky top-0"><tr><th className="text-left px-2 py-1.5">Serie</th><th className="text-left px-2 py-1.5">Sucursal</th><th className="text-left px-2 py-1.5">Estado</th></tr></thead>
                      <tbody className="cascade-rows">
                        {panelSerials.map((s, i) => (
                          <tr key={i} className="border-b border-gray-50"><td className="px-2 py-1 font-mono">{s.serial}</td><td className="px-2 py-1">{branchName(s.branch_id)}</td><td className="px-2 py-1">{s.status}</td></tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
            {!editing?.manage_stock && !editing?.manage_series && (
              <p className="text-gray-500">Este producto no maneja stock ni series.</p>
            )}
          </div>
        )}

        </div>
        {/* En un alta, todas las pestañas muestran Guardar: un "Cerrar" a secas descartaría lo
            ya llenado en General. */}
        {activeTab === 'general' || activeTab === 'modificadores' || !editing ? (
        <div className="modal-footer-safe shrink-0 border-t border-gray-100 px-4 sm:px-6 md:px-7 pt-3 bg-white flex flex-row gap-2">
          <button type="button" onClick={closeProductModal} disabled={saving || uploadingImage} className="touch-target sm:min-h-0 flex-1 py-2.5 sm:py-2 border border-gray-200 rounded-xl text-sm text-gray-600 hover:bg-gray-50 font-medium disabled:opacity-50">Cancelar</button>
          <button type="button" onClick={handleSave} disabled={saving || uploadingImage} className="touch-target sm:min-h-0 flex-1 py-2.5 sm:py-2 bg-[rgb(var(--p600))] text-white rounded-xl text-sm font-medium disabled:opacity-50">
            {saving || uploadingImage ? 'Guardando...' : 'Guardar'}
          </button>
        </div>
        ) : (
        <div className="modal-footer-safe shrink-0 border-t border-gray-100 px-4 sm:px-6 md:px-7 pt-3 bg-white">
          <button type="button" onClick={closeProductModal} className="touch-target sm:min-h-0 w-full py-2.5 sm:py-2 border border-gray-200 rounded-xl text-sm text-gray-600 hover:bg-gray-50 font-medium">Cerrar</button>
        </div>
        )}
      </Modal>

      <ProductPresentationsModal
        open={showPresentationsModal}
        productName={form.name || editing?.name}
        presentations={presentations}
        onClose={() => setShowPresentationsModal(false)}
        onSave={handlePresentationsSaved}
        showInitialStock={Boolean(form.manage_stock)}
        stockByPresentation={stockByPresentation}
      />

      {/* Modal Grupos de extras */}
      <Modal
        open={showModifierGroups}
        onClose={() => { setShowModifierGroups(false); resetModifierGroupForm() }}
        contentClassName="max-w-lg max-h-[min(92dvh,720px)] flex flex-col"
        closeOnBackdropClick={false}
      >
        <h3 className="font-bold text-gray-800 flex items-center gap-2 shrink-0">
          <Layers size={18} /> Grupos de extras
        </h3>
        <p className="text-xs text-gray-500 shrink-0">
          Extras reutilizables entre productos (garantía, instalación…). Las presentaciones se configuran en cada producto.
        </p>
        <div className="border border-gray-100 rounded-xl p-3 space-y-3 bg-gray-50/50 shrink-0">
          <p className="text-xs font-semibold text-gray-600">{editingModifierGroup ? 'Editar grupo' : 'Nuevo grupo'}</p>
          <input
            className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm"
            placeholder="Nombre (ej. Servicios adicionales)"
            value={groupFormName}
            onChange={e => setGroupFormName(e.target.value)}
          />
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={groupFormRequired} onChange={e => setGroupFormRequired(e.target.checked)} className="rounded" />
            <span className="text-sm text-gray-700">Obligatorio en venta</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={groupFormMultiSelect} onChange={e => setGroupFormMultiSelect(e.target.checked)} className="rounded" />
            <span className="text-sm text-gray-700">Permitir varias opciones</span>
          </label>
          <ModifierOptionsEditor options={groupOptionDrafts} onChange={setGroupOptionDrafts} />
          <div className="flex gap-2">
            {editingModifierGroup && (
              <button type="button" onClick={resetModifierGroupForm} className="flex-1 py-2 border border-gray-200 rounded-xl text-sm text-gray-600 hover:bg-gray-50">
                Cancelar edición
              </button>
            )}
            <button type="button" onClick={handleSaveModifierGroup} disabled={savingGroup} className="flex-1 py-2 bg-[rgb(var(--p600))] text-white rounded-xl text-sm font-medium disabled:opacity-50">
              {savingGroup ? 'Guardando...' : editingModifierGroup ? 'Actualizar grupo' : 'Crear grupo'}
            </button>
          </div>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto">
          <p className="text-xs font-semibold text-gray-600 mb-2 sticky top-0 bg-white py-1">Grupos existentes ({modifierGroups.length})</p>
          {modifierGroups.length === 0 ? (
            <p className="text-sm text-gray-400">Aún no hay grupos. Crea uno arriba.</p>
          ) : (
            <ul className="space-y-1 text-sm">
              {modifierGroups.map(g => (
                <li key={g.id} className="flex items-center justify-between gap-2 py-2 border-b border-gray-50">
                  <div className="min-w-0">
                    <span className="font-medium text-gray-800">{g.name}</span>
                    <p className="text-xs text-gray-500 truncate">
                      {(g.options ?? []).map(o => o.name + (o.extra_price ? ` (+S/ ${formatNumber(o.extra_price)})` : '')).join(', ') || 'Sin opciones'}
                      {g.required ? ' · Obligatorio' : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button type="button" onClick={() => { setEditingModifierGroup(g); setGroupFormName(g.name); setGroupFormRequired(!!g.required); setGroupFormMultiSelect(!!g.multi_select); setGroupOptionDrafts(draftsFromApiOptions(g.options)) }} className="p-1.5 text-gray-500 hover:text-[rgb(var(--p600))] hover:bg-[rgb(var(--p50))] rounded-lg" aria-label="Editar">
                      <Pencil size={14} />
                    </button>
                    <button type="button" onClick={() => handleDeleteModifierGroup(g)} disabled={savingGroup} className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg" aria-label="Eliminar">
                      <Trash2 size={14} />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
        <button type="button" onClick={() => { setShowModifierGroups(false); resetModifierGroupForm() }} className="w-full py-2 border border-gray-200 rounded-xl text-sm text-gray-600 hover:bg-gray-50 shrink-0">Cerrar</button>
      </Modal>

      {/* Modal Ajuste de stock */}
      {adjustmentProduct && (
        <StockAdjustmentModal
          product={adjustmentProduct}
          defaultBranchId={activeBranchId}
          onClose={() => setAdjustmentProduct(null)}
          onSaved={() => {
            if (adjustmentProduct?.id) {
              const branchId = activeBranchId > 0 ? activeBranchId : undefined
              inventoryService.getStockSummary([adjustmentProduct.id], branchId).then(summary =>
                setStockByProductId(prev => ({ ...prev, ...summary }))
              )
            }
            setAdjustmentProduct(null)
          }}
        />
      )}

      <ProductImportModal
        open={importModalOpen}
        onClose={() => setImportModalOpen(false)}
        onImported={() => {
          setImportModalOpen(false)
          load()
        }}
      />

      <ProductBranchPricesPanel
        open={branchPricesOpen}
        productId={branchPricesTarget?.id ?? editing?.id ?? 0}
        productName={branchPricesTarget?.name ?? editing?.name}
        globalSalePrice={branchPricesTarget ? Number(branchPricesTarget.sale_price ?? 0) : form.sale_price}
        onChanged={() => void refreshFormPrice()}
        onClose={() => {
          setBranchPricesOpen(false)
          setBranchPricesTarget(null)
        }}
      />

      <ProductPriceUpdateModal
        open={priceUpdateModalOpen}
        onClose={() => setPriceUpdateModalOpen(false)}
        branchId={activeBranchId}
        branchName={activeBranch?.name}
        onUpdated={load}
      />

      {canDeleteProducts && (
        <BulkDeleteProductsPinModal
          open={bulkDeleteOpen}
          selectedCount={selectedCount}
          onClose={() => setBulkDeleteOpen(false)}
          onConfirm={async (reason) =>
            productsService.bulkDeleteCatalog([...selectedIds], reason)
          }
          onDone={handleBulkDeleteDone}
        />
      )}

      <Modal
        open={bulkBranchesOpen}
        onClose={() => { if (!bulkActionInProgress) setBulkBranchesOpen(false) }}
        contentClassName="max-w-md"
      >
        <div className="p-6 space-y-4">
          <h2 className="text-lg font-semibold text-gray-900">Asignar a sucursal</h2>
          <p className="text-sm text-gray-600">
            ¿Dónde se venden los {selectedCount} {pageMode === 'service' ? 'servicio(s)' : 'producto(s)'} seleccionado(s)?
          </p>
          <div className="space-y-1.5 text-sm text-gray-700">
            <label className="flex items-start gap-2 cursor-pointer">
              <input type="radio" className="mt-0.5" checked={bulkBranchMode === 'set'} onChange={() => setBulkBranchMode('set')} />
              <span>Solo en las sucursales marcadas <span className="text-gray-400">(reemplaza lo que tenían)</span></span>
            </label>
            <label className="flex items-start gap-2 cursor-pointer">
              <input type="radio" className="mt-0.5" checked={bulkBranchMode === 'add'} onChange={() => setBulkBranchMode('add')} />
              <span>Agregar las sucursales marcadas <span className="text-gray-400">(conserva las que ya tenían)</span></span>
            </label>
            <label className="flex items-start gap-2 cursor-pointer">
              <input type="radio" className="mt-0.5" checked={bulkBranchMode === 'all'} onChange={() => setBulkBranchMode('all')} />
              <span>En todas las sucursales</span>
            </label>
          </div>
          {bulkBranchMode !== 'all' && (
            <div className="flex flex-wrap gap-2">
              {branches.map((b) => (
                <label key={b.id} className="inline-flex items-center gap-1.5 px-2 py-1 border border-gray-200 rounded-lg text-xs cursor-pointer hover:bg-gray-50">
                  <input
                    type="checkbox"
                    className="rounded"
                    checked={bulkBranchIds.includes(b.id)}
                    onChange={(e) =>
                      setBulkBranchIds((prev) => (e.target.checked ? [...prev, b.id] : prev.filter((id) => id !== b.id)))
                    }
                  />
                  <span>{b.name}</span>
                </label>
              ))}
            </div>
          )}
          <div className="flex gap-3">
            <button
              type="button"
              disabled={bulkActionInProgress}
              onClick={() => setBulkBranchesOpen(false)}
              className="flex-1 px-4 py-2 border border-gray-200 text-gray-700 font-medium rounded-lg hover:bg-gray-50 disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={bulkActionInProgress}
              onClick={() => void handleBulkBranches()}
              className="flex-1 px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white font-medium rounded-lg disabled:opacity-50"
            >
              {bulkActionInProgress ? 'Guardando...' : 'Aplicar'}
            </button>
          </div>
        </div>
      </Modal>

      <Modal
        open={bulkToggleOpen}
        onClose={() => setBulkToggleOpen(false)}
        contentClassName="max-w-md"
      >
        <div className="p-6">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">Activar/Desactivar productos</h2>
        <div className="space-y-4">
          <p className="text-sm text-gray-600">
            ¿Qué deseas hacer con los {selectedCount} producto(s) seleccionado(s)?
          </p>
          <div className="flex gap-3">
            <button
              type="button"
              disabled={bulkActionInProgress}
              onClick={() => handleBulkToggle('activate')}
              className="flex-1 px-4 py-2.5 bg-green-600 hover:bg-green-700 text-white font-medium rounded-lg disabled:opacity-50 transition-colors"
            >
              {bulkActionInProgress ? 'Procesando...' : '✓ Activar'}
            </button>
            <button
              type="button"
              disabled={bulkActionInProgress}
              onClick={() => handleBulkToggle('deactivate')}
              className="flex-1 px-4 py-2.5 bg-red-600 hover:bg-red-700 text-white font-medium rounded-lg disabled:opacity-50 transition-colors"
            >
              {bulkActionInProgress ? 'Procesando...' : '✕ Desactivar'}
            </button>
          </div>
          <button
            type="button"
            disabled={bulkActionInProgress}
            onClick={() => setBulkToggleOpen(false)}
            className="w-full px-4 py-2 border border-gray-200 text-gray-700 font-medium rounded-lg hover:bg-gray-50 disabled:opacity-50"
          >
            Cancelar
          </button>
        </div>
        </div>
      </Modal>

      <Modal
        open={bulkRestaurantConfirm !== null}
        onClose={() => setBulkRestaurantConfirm(null)}
        contentClassName="max-w-md"
      >
        <div className="p-6">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">Clasificación de restaurante</h2>
          <div className="space-y-4">
            <p className="text-sm text-gray-600">
              ¿Cómo deseas clasificar los {selectedCount} producto(s) seleccionado(s)?
            </p>
            <div className="flex gap-3">
              <button
                type="button"
                disabled={bulkActionInProgress}
                onClick={() => handleBulkUpdate({ is_restaurant: true })}
                className="flex-1 px-4 py-2.5 bg-amber-600 hover:bg-amber-700 text-white font-medium rounded-lg disabled:opacity-50 transition-colors"
              >
                {bulkActionInProgress ? 'Procesando...' : '✓ Restaurante'}
              </button>
              <button
                type="button"
                disabled={bulkActionInProgress}
                onClick={() => handleBulkUpdate({ is_restaurant: false })}
                className="flex-1 px-4 py-2.5 bg-gray-600 hover:bg-gray-700 text-white font-medium rounded-lg disabled:opacity-50 transition-colors"
              >
                {bulkActionInProgress ? 'Procesando...' : '✕ No restaurante'}
              </button>
            </div>
            <button
              type="button"
              disabled={bulkActionInProgress}
              onClick={() => setBulkRestaurantConfirm(null)}
              className="w-full px-4 py-2 border border-gray-200 text-gray-700 font-medium rounded-lg hover:bg-gray-50 disabled:opacity-50"
            >
              Cancelar
            </button>
          </div>
        </div>
      </Modal>

      <Modal
        open={bulkDigitalConfirm !== null}
        onClose={() => setBulkDigitalConfirm(null)}
        contentClassName="max-w-md"
      >
        <div className="p-6">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">Catálogo digital</h2>
          <div className="space-y-4">
            <p className="text-sm text-gray-600">
              ¿Deseas mostrar los {selectedCount} producto(s) en la tienda virtual?
            </p>
            <div className="flex gap-3">
              <button
                type="button"
                disabled={bulkActionInProgress}
                onClick={() => handleBulkUpdate({ show_in_digital_catalog: true })}
                className="flex-1 px-4 py-2.5 bg-purple-600 hover:bg-purple-700 text-white font-medium rounded-lg disabled:opacity-50 transition-colors"
              >
                {bulkActionInProgress ? 'Procesando...' : '✓ Mostrar'}
              </button>
              <button
                type="button"
                disabled={bulkActionInProgress}
                onClick={() => handleBulkUpdate({ show_in_digital_catalog: false })}
                className="flex-1 px-4 py-2.5 bg-gray-600 hover:bg-gray-700 text-white font-medium rounded-lg disabled:opacity-50 transition-colors"
              >
                {bulkActionInProgress ? 'Procesando...' : '✕ Ocultar'}
              </button>
            </div>
            <button
              type="button"
              disabled={bulkActionInProgress}
              onClick={() => setBulkDigitalConfirm(null)}
              className="w-full px-4 py-2 border border-gray-200 text-gray-700 font-medium rounded-lg hover:bg-gray-50 disabled:opacity-50"
            >
              Cancelar
            </button>
          </div>
        </div>
      </Modal>

      {pageMode === 'product' && (
        <Modal
          open={bulkStockConfirm !== null}
          onClose={() => setBulkStockConfirm(null)}
          contentClassName="max-w-md"
        >
          <div className="p-6">
            <h2 className="text-lg font-semibold text-gray-900 mb-4">Control de stock</h2>
            <div className="space-y-4">
              <p className="text-sm text-gray-600">
                ¿Deseas controlar el stock de los {formatCount(selectedCount)} producto(s)?
              </p>
              <div className="flex gap-3">
                <button
                  type="button"
                  disabled={bulkActionInProgress}
                  onClick={() => handleBulkUpdate({ manage_stock: true })}
                  className="flex-1 px-4 py-2.5 bg-green-600 hover:bg-green-700 text-white font-medium rounded-lg disabled:opacity-50 transition-colors"
                >
                  {bulkActionInProgress ? 'Procesando...' : '✓ Controlar'}
                </button>
                <button
                  type="button"
                  disabled={bulkActionInProgress}
                  onClick={() => handleBulkUpdate({ manage_stock: false })}
                  className="flex-1 px-4 py-2.5 bg-gray-600 hover:bg-gray-700 text-white font-medium rounded-lg disabled:opacity-50 transition-colors"
                >
                  {bulkActionInProgress ? 'Procesando...' : '✕ No controlar'}
                </button>
              </div>
              <button
                type="button"
                disabled={bulkActionInProgress}
                onClick={() => setBulkStockConfirm(null)}
                className="w-full px-4 py-2 border border-gray-200 text-gray-700 font-medium rounded-lg hover:bg-gray-50 disabled:opacity-50"
              >
                Cancelar
              </button>
            </div>
          </div>
        </Modal>
      )}

      <ConfirmDialog
        open={confirmRegisterForBranchPrices}
        onClose={() => {
          if (!saving) setConfirmRegisterForBranchPrices(false)
        }}
        onConfirm={async () => {
          const ok = await ensureProductCreated()
          setConfirmRegisterForBranchPrices(false)
          if (ok) setBranchPricesOpen(true)
        }}
        title="Registrar el producto"
        message="Los precios por sucursal se configuran sobre un producto ya registrado. ¿Registrarlo ahora con los datos cargados? Podrás seguir editándolo."
        confirmLabel="Registrar y continuar"
        loading={saving}
      />

      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => {
          if (!deletingProduct) setDeleteTarget(null)
        }}
        onConfirm={handleConfirmDeleteProduct}
        title={pageMode === 'service' ? 'Eliminar servicio' : 'Eliminar producto'}
        message={
          deleteTarget ? (
            <p>
              ¿Eliminar <strong>{deleteTarget.name}</strong>? Esta acción no se puede deshacer.
            </p>
          ) : null
        }
        confirmLabel="Eliminar"
        cancelLabel="Cancelar"
        variant="danger"
        loading={deletingProduct}
      />

      <ProductLabelsModal open={labelsModalOpen} onClose={() => setLabelsModalOpen(false)} />
      <InitialSerialsModal
        open={serialsModalOpen}
        productName={form.name ?? ''}
        quantity={form.initial_stock ?? 0}
        serials={form.initial_serials ?? []}
        onClose={() => setSerialsModalOpen(false)}
        onSave={(list) => {
          setForm((f) => ({ ...f, initial_serials: list }))
          setSerialsModalOpen(false)
        }}
      />

      <BarcodeScannerModal
        open={codeBarcodeScan.cameraScannerOpen}
        onClose={codeBarcodeScan.closeScanner}
        onScan={codeBarcodeScan.handleCameraScan}
        title="Código de barras"
        subtitle="Apunta al código del producto"
        footerHint="El código reemplazará el valor del campo al detectarlo"
      />

      {caps.images && (
        <input
          ref={listImageInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          onChange={handleListImageUpload}
        />
      )}
    </div>
  )
}
