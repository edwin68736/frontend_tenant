import { useEffect, useRef, useState } from 'react'
import { List, Loader2, Plus, Search, X } from 'lucide-react'
import { toast } from 'sonner'
import { Modal } from '@/components/ui/Modal'
import { MoneyAmountInput } from '@/components/pos/MoneyAmountInput'
import { UnitQuantityInput } from '@/components/ui/UnitQuantityInput'
import { productsService, type Product } from '@/services/products.service'
import { calcSaleCheckout } from '@/utils/saleEngine'
import type { CheckoutDiscountMode } from '@/utils/checkoutDiscount'
import { formatSaleMoney, saleCurrencySymbol } from '@/utils/formatMoney'

/** Datos de la línea que el formulario deja definir antes de agregarla al detalle. */
export type AddProductValues = {
  quantity: number
  /** En la moneda del documento. */
  unit_price: number
  /** El usuario escribió el precio: ya no se deriva del precio de catálogo. */
  priceEdited: boolean
  igv_affectation_type: string
  price_includes_igv: boolean
  line_discount_mode: CheckoutDiscountMode
  line_discount_value: number
  item_note: string
}

/** Producto elegido, ya configurado (presentación, unidad, serie…) y con el precio en la moneda del documento. */
export type AddProductSelection = {
  /** Cambia en cada elección para reiniciar los campos. */
  key: number
  name: string
  detail?: string
  unit: string
  allowDecimals?: boolean
  /** Con series la línea es una sola pieza. */
  fixedQuantity: boolean
  unit_price: number
  igv_affectation_type: string
  price_includes_igv: boolean
  item_note?: string
  /** Permite volver a elegir presentación / unidad / serie / opciones del combo. */
  configurable: boolean
}

type Props = {
  open: boolean
  /** Otro diálogo está encima (lista, configurar, nuevo producto): se oculta sin perder lo escrito. */
  hidden: boolean
  selection: AddProductSelection | null
  branchId?: number | null
  currency: string
  taxRate: number
  taxConfig: Parameters<typeof calcSaleCheckout>[0]['taxConfig']
  canEditPrice: boolean
  /** Precio de catálogo (soles) mostrado en la moneda del documento. */
  formatCatalogPrice: (penPrice: number) => string
  isExport: boolean
  affectationOptions: ReadonlyArray<{ code: string; label: string }>
  isGravado: (code: string) => boolean
  noteMaxLength: number
  onPickProduct: (p: Product) => void
  onReconfigure: () => void
  onClearSelection: () => void
  onShowList: () => void
  onNewProduct: () => void
  /** Devuelve false si no se pudo agregar (sin stock): el formulario conserva lo escrito. */
  onAdd: (values: AddProductValues) => Promise<boolean>
  onClose: () => void
}

const FIELD = 'w-full border border-gray-200 rounded-xl px-3 py-2 text-sm'
const LABEL = 'block text-xs font-medium text-gray-600 mb-1'

export function AddProductForm({
  open,
  hidden,
  selection,
  branchId,
  currency,
  taxRate,
  taxConfig,
  canEditPrice,
  formatCatalogPrice,
  isExport,
  affectationOptions,
  isGravado,
  noteMaxLength,
  onPickProduct,
  onReconfigure,
  onClearSelection,
  onShowList,
  onNewProduct,
  onAdd,
  onClose,
}: Props) {
  const [search, setSearch] = useState('')
  const [results, setResults] = useState<{ term: string; items: Product[] }>({ term: '', items: [] })
  const [loading, setLoading] = useState(false)
  const [active, setActive] = useState(0)
  const [values, setValues] = useState<AddProductValues | null>(null)
  const [adding, setAdding] = useState(false)
  const searchRef = useRef<HTMLInputElement>(null)
  const quantityRef = useRef<HTMLDivElement>(null)
  const visible = open && !hidden

  useEffect(() => {
    setValues(
      selection
        ? {
            quantity: 1,
            unit_price: selection.unit_price,
            priceEdited: false,
            igv_affectation_type: selection.igv_affectation_type,
            price_includes_igv: selection.price_includes_igv,
            line_discount_mode: 'amount',
            line_discount_value: 0,
            item_note: selection.item_note ?? '',
          }
        : null,
    )
    if (selection) setSearch('')
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo al elegir otro producto
  }, [selection?.key])

  // Cambiar la moneda o el TC con el formulario abierto no debe dejar un precio en la moneda anterior.
  useEffect(() => {
    if (!selection) return
    setValues((v) => (v && !v.priceEdited ? { ...v, unit_price: selection.unit_price } : v))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selection?.unit_price])

  // El foco sigue al paso en que está el usuario: buscar y, elegido el producto, la cantidad.
  useEffect(() => {
    if (!visible) return
    const t = window.setTimeout(() => {
      if (!selection) searchRef.current?.focus()
      else quantityRef.current?.querySelector('input')?.focus()
    }, 80)
    return () => window.clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- «selection» es un objeto nuevo en cada render
  }, [visible, selection?.key])

  const term = search.trim()
  useEffect(() => {
    if (!visible || !term) {
      setResults({ term: '', items: [] })
      setLoading(false)
      return
    }
    let cancelled = false
    setLoading(true)
    const t = window.setTimeout(() => {
      productsService
        .list(term, undefined, undefined, true, 1, 10, undefined, undefined, branchId ?? undefined)
        .then(({ data }) => {
          if (cancelled) return
          setResults({ term, items: data ?? [] })
          setActive(0)
        })
        .catch(() => !cancelled && toast.error('Error cargando productos'))
        .finally(() => !cancelled && setLoading(false))
    }, 250)
    return () => {
      cancelled = true
      window.clearTimeout(t)
    }
  }, [term, branchId, visible])

  const affectation = isExport ? '40' : (values?.igv_affectation_type ?? '10')
  const total = values
    ? calcSaleCheckout({
        lines: [
          {
            unitPrice: values.unit_price,
            quantity: values.quantity,
            igvAffectationType: affectation,
            priceIncludesIgv: values.price_includes_igv,
            lineDiscountMode: values.line_discount_mode,
            lineDiscountValue: values.line_discount_value,
          },
        ],
        globalDiscountMode: 'amount',
        globalDiscountValue: 0,
        taxRate,
        taxConfig,
      }).total
    : 0

  const submit = async () => {
    if (!values || adding) return
    if (!(values.quantity > 0)) return void toast.error('La cantidad debe ser mayor a 0')
    if (!(values.unit_price > 0)) return void toast.error('El precio unitario debe ser mayor a 0')
    setAdding(true)
    try {
      if (await onAdd(values)) onClearSelection()
    } finally {
      setAdding(false)
    }
  }
  const submitRef = useRef(submit)
  submitRef.current = submit

  const set = (patch: Partial<AddProductValues>) => setValues((v) => (v ? { ...v, ...patch } : v))

  const handleSearchKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive((i) => Math.min(i + 1, results.items.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((i) => Math.max(i - 1, 0))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      // Solo con resultados de lo que está escrito: nunca elegir uno de la búsqueda anterior.
      const p = results.term === term ? results.items[active] : undefined
      if (p) onPickProduct(p)
    }
  }

  return (
    <Modal open={visible} onClose={onClose} contentClassName="max-w-2xl" closeOnBackdropClick={false}>
      <div className="flex items-center justify-between">
        <h3 className="font-bold text-gray-800 text-lg">Agregar producto</h3>
        <button type="button" onClick={onClose} className="p-1.5 hover:bg-gray-100 rounded-lg" aria-label="Cerrar">
          <X size={18} />
        </button>
      </div>

      <div className="relative">
        <label className={LABEL}>Producto / Servicio</label>
        <div className="flex gap-2">
          <div className="relative flex-1 min-w-0">
            {selection ? (
              <div className="flex items-center gap-2 border border-gray-200 rounded-xl px-3 py-2 bg-gray-50">
                <span className="flex-1 min-w-0 text-sm font-medium text-gray-800 truncate" title={selection.name}>
                  {selection.name}
                </span>
                <button type="button" onClick={onClearSelection} className="text-gray-400 hover:text-gray-600" aria-label="Cambiar producto" title="Cambiar producto">
                  <X size={15} />
                </button>
              </div>
            ) : (
              <>
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  ref={searchRef}
                  type="text"
                  className={`${FIELD} pl-9 pr-9`}
                  placeholder="Buscar por nombre, código o código de barras..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  onKeyDown={handleSearchKey}
                  autoComplete="off"
                />
                {loading && <Loader2 size={14} className="absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-gray-400" />}
              </>
            )}
          </div>
          <button
            type="button"
            onClick={onShowList}
            className="inline-flex items-center gap-1.5 px-3 rounded-xl border border-gray-200 text-sm text-gray-600 hover:bg-gray-50 shrink-0"
          >
            <List size={14} /> <span className="hidden sm:inline">Ver lista</span>
          </button>
          <button
            type="button"
            onClick={onNewProduct}
            className="inline-flex items-center gap-1.5 px-3 rounded-xl border border-[rgb(var(--p300))] text-sm text-[rgb(var(--p600))] hover:bg-[rgb(var(--p50))] shrink-0"
          >
            <Plus size={14} /> <span className="hidden sm:inline">Nuevo</span>
          </button>
        </div>

        {!selection && term && results.term === term && (
          <ul className="absolute left-0 right-0 top-full z-30 mt-1 max-h-56 overflow-y-auto border border-gray-200 rounded-xl divide-y divide-gray-50 bg-white shadow-lg">
            {results.items.length === 0 && <li className="px-3 py-2 text-sm text-gray-400">No se encontraron productos.</li>}
            {results.items.map((p, i) => (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => onPickProduct(p)}
                  onMouseEnter={() => setActive(i)}
                  className={`w-full flex items-center justify-between gap-3 px-3 py-2 text-left text-sm ${i === active ? 'bg-[rgb(var(--p50))]' : ''}`}
                >
                  <span className="min-w-0 truncate">
                    <span className="font-medium text-gray-800">{p.name}</span>
                    {p.code ? <span className="ml-2 font-mono text-xs text-gray-400">{p.code}</span> : null}
                  </span>
                  <span className="shrink-0 tabular-nums text-gray-600">{formatCatalogPrice(Number(p.sale_price ?? 0))}</span>
                </button>
              </li>
            ))}
          </ul>
        )}

        {selection && (selection.detail || selection.configurable) && (
          <p className="mt-1 text-xs text-gray-500">
            {selection.detail}
            {selection.configurable && (
              <button type="button" onClick={onReconfigure} className="ml-2 text-[rgb(var(--p600))] font-medium hover:underline">
                Cambiar opciones
              </button>
            )}
          </p>
        )}
      </div>

      {selection && values && (
        <div
          className="space-y-3"
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || (e.target as HTMLElement).tagName === 'BUTTON') return
            e.preventDefault()
            // El campo de precio confirma su valor al salir del foco: primero salir, luego agregar.
            ;(e.target as HTMLElement).blur()
            window.setTimeout(() => void submitRef.current(), 0)
          }}
        >
          <div className="grid grid-cols-3 gap-3">
            <div ref={quantityRef}>
              <label className={LABEL}>
                Cantidad <span className="text-gray-400 font-normal">({selection.unit})</span>
              </label>
              <UnitQuantityInput
                key={selection.key}
                value={values.quantity}
                unit={selection.unit}
                onChange={(v) => set({ quantity: v })}
                allowDecimalsOverride={selection.allowDecimals}
                disabled={selection.fixedQuantity}
                className={FIELD}
              />
            </div>
            <div>
              <label className={LABEL}>Precio unit. ({saleCurrencySymbol(currency)})</label>
              <MoneyAmountInput
                className={`${FIELD} ${canEditPrice ? '' : 'cursor-default bg-stone-50 opacity-70'}`}
                value={values.unit_price}
                onChange={(v) => {
                  const next = Math.max(0, v)
                  setValues((s) => (s && next !== s.unit_price ? { ...s, unit_price: next, priceEdited: true } : s))
                }}
                fullPrecision
                emptyWhenZero
                readOnly={!canEditPrice}
                title={canEditPrice ? undefined : 'No tienes permiso para cambiar el precio'}
              />
            </div>
            <div>
              <label className={LABEL}>Total</label>
              <p className="rounded-xl bg-gray-50 border border-gray-100 px-3 py-2 text-sm font-semibold text-gray-900 tabular-nums">
                {formatSaleMoney(total, currency)}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <div className="sm:col-span-2">
              <label className={LABEL}>Afectación IGV</label>
              <select
                className={FIELD}
                value={affectation}
                disabled={isExport}
                onChange={(e) => {
                  const code = e.target.value
                  set({ igv_affectation_type: code, price_includes_igv: isGravado(code) ? values.price_includes_igv : false })
                }}
              >
                {affectationOptions.map((o) => (
                  <option key={o.code} value={o.code}>{o.label}</option>
                ))}
              </select>
            </div>
            {isGravado(affectation) && (
              <label className="inline-flex items-center gap-2 text-sm text-gray-700 pb-2">
                <input
                  type="checkbox"
                  checked={values.price_includes_igv}
                  onChange={(e) => set({ price_includes_igv: e.target.checked })}
                  className="h-4 w-4 accent-[rgb(var(--p600))]"
                />
                Precio incluye IGV
              </label>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className={LABEL}>Descuento</label>
              <div className="flex overflow-hidden rounded-xl border border-gray-200">
                <button
                  type="button"
                  className="w-10 shrink-0 border-r border-gray-200 bg-gray-500 text-xs font-bold text-white"
                  onClick={() => set({ line_discount_mode: values.line_discount_mode === 'percent' ? 'amount' : 'percent', line_discount_value: 0 })}
                  title="Cambiar entre monto y porcentaje"
                >
                  {values.line_discount_mode === 'percent' ? '%' : saleCurrencySymbol(currency)}
                </button>
                <input
                  type="number"
                  min={0}
                  max={values.line_discount_mode === 'percent' ? 100 : undefined}
                  step="any"
                  className="min-w-0 flex-1 px-3 py-2 text-sm focus:outline-none"
                  value={values.line_discount_value || ''}
                  placeholder="0"
                  onChange={(e) => {
                    const n = Math.max(0, Number(e.target.value) || 0)
                    set({ line_discount_value: values.line_discount_mode === 'percent' ? Math.min(100, n) : n })
                  }}
                />
              </div>
            </div>
            <div className="sm:col-span-2">
              <label className={LABEL}>Nota de la línea</label>
              <input
                className={FIELD}
                maxLength={noteMaxLength}
                value={values.item_note}
                onChange={(e) => set({ item_note: e.target.value })}
                placeholder="Opcional"
              />
            </div>
          </div>
        </div>
      )}

      {/* Sin producto elegido se ven los mismos campos, bloqueados: el modal ya no parece un paso extra
          y no cambia de tamaño al elegir. */}
      {!(selection && values) && (
        <fieldset disabled aria-hidden className="space-y-3 opacity-60 select-none">
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className={LABEL}>Cantidad</label>
              <input className={FIELD} placeholder="1" />
            </div>
            <div>
              <label className={LABEL}>Precio unit. ({saleCurrencySymbol(currency)})</label>
              <input className={FIELD} placeholder="0.00" />
            </div>
            <div>
              <label className={LABEL}>Total</label>
              <p className="rounded-xl bg-gray-50 border border-gray-100 px-3 py-2 text-sm font-semibold text-gray-900 tabular-nums">
                {formatSaleMoney(0, currency)}
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <div className="sm:col-span-2">
              <label className={LABEL}>Afectación IGV</label>
              <select className={FIELD} value={isExport ? '40' : '10'} onChange={() => {}}>
                {affectationOptions.map((o) => (
                  <option key={o.code} value={o.code}>{o.label}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className={LABEL}>Descuento</label>
              <div className="flex overflow-hidden rounded-xl border border-gray-200">
                <span className="w-10 shrink-0 border-r border-gray-200 bg-gray-500 text-xs font-bold text-white flex items-center justify-center">
                  {saleCurrencySymbol(currency)}
                </span>
                <input className="min-w-0 flex-1 px-3 py-2 text-sm focus:outline-none" placeholder="0" />
              </div>
            </div>
            <div className="sm:col-span-2">
              <label className={LABEL}>Nota de la línea</label>
              <input className={FIELD} placeholder="Opcional" />
            </div>
          </div>
        </fieldset>
      )}

      <div className="flex gap-2 sm:justify-end pt-1">
        <button type="button" onClick={onClose} className="flex-1 sm:flex-none sm:min-w-[9rem] py-2.5 px-4 border border-gray-200 rounded-xl text-sm text-gray-600 hover:bg-gray-50">
          Cerrar <span className="text-gray-400">[ESC]</span>
        </button>
        <button
          type="button"
          onClick={() => void submit()}
          disabled={!selection || adding}
          className="flex-1 sm:flex-none sm:min-w-[9rem] py-2.5 px-4 rounded-xl bg-[rgb(var(--p600))] text-white text-sm font-medium hover:opacity-90 disabled:opacity-50"
        >
          Agregar
        </button>
      </div>
    </Modal>
  )
}
