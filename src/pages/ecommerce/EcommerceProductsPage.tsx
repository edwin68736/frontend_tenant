import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Search, Tag, X } from 'lucide-react'
import RequireModule from '@/components/ui/RequireModule'
import { Modal } from '@/components/ui/Modal'
import { getProductImageUrl } from '@/services/products.service'
import { ecommerceService, type DiscountMode, type EcommerceAdminProduct } from '@/services/ecommerce.service'
import { formatMoney } from '@/utils/format'
import { formatCount } from '@/utils/formatNumber'

const PER_PAGE = 50

function discountLabel(p: EcommerceAdminProduct): string {
  if (!p.discount_mode || !p.discount_value) return ''
  return p.discount_mode === 'percent' ? `-${p.discount_value}%` : `-${formatMoney(p.discount_value)}`
}

/** Campo del número de orden en la tienda: guarda al salir del campo o con Enter. */
function StoreOrderInput({ product, onSaved }: { product: EcommerceAdminProduct; onSaved: (id: number, order: number | null) => void }) {
  const initial = product.store_order == null ? '' : String(product.store_order)
  const [val, setVal] = useState(initial)
  const [saving, setSaving] = useState(false)
  const [cleared, setCleared] = useState(false) // true si el usuario borró el campo a propósito
  useEffect(() => setVal(initial), [initial])

  const commit = async () => {
    const raw = val.trim()
    // Al enfocar el campo se vacía para escribir de nuevo: si lo dejan vacío sin tocarlo,
    // se restaura el valor anterior (no se borra el número por accidente).
    if (raw === '' && !cleared) {
      setVal(initial)
      return
    }
    setCleared(false)
    if (raw === initial) return
    const n = raw === '' ? null : Number(raw)
    if (n !== null && (!Number.isInteger(n) || n < 1 || n > 99999)) {
      toast.error('El orden debe ser un número entero entre 1 y 99999')
      setVal(initial)
      return
    }
    setSaving(true)
    try {
      await ecommerceService.setProductOrder(product.id, n)
      onSaved(product.id, n)
    } catch (e: any) {
      toast.error(e?.response?.data?.error ?? 'No se pudo guardar el orden')
      setVal(initial)
    } finally {
      setSaving(false)
    }
  }

  return (
    <input
      inputMode="numeric"
      aria-label={`Orden en la tienda de ${product.name}`}
      className={`w-16 border border-gray-200 rounded-lg px-2 py-1 text-sm text-center tabular-nums ${saving ? 'opacity-50' : ''}`}
      placeholder="—"
      value={val}
      disabled={saving}
      onFocus={(e) => { setVal(''); setCleared(false); e.target.select() }}
      onChange={(e) => { setVal(e.target.value.replace(/[^0-9]/g, '')); setCleared(true) }}
      onBlur={() => void commit()}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
        // Escape: cancela y deja el valor anterior. Suprimir/Retroceso con el campo vacío: quitar el número.
        if (e.key === 'Escape') { setVal(initial); setCleared(false); (e.target as HTMLInputElement).blur() }
        if (e.key === 'Backspace' || e.key === 'Delete') setCleared(true)
      }}
    />
  )
}

function basePrice(p: EcommerceAdminProduct): number {
  return p.sale_price > 0 ? p.sale_price : (p.min_presentation_price ?? 0)
}

/** Precio final de la vista previa del modal (misma regla que el servidor; el servidor manda). */
function previewPrice(mode: DiscountMode, value: number, price: number): number {
  if (!(value > 0) || !(price > 0)) return price
  const f = mode === 'percent' ? price * (1 - value / 100) : price - value
  return Math.min(price, Math.max(0.01, Math.round(f * 100) / 100))
}

export default function EcommerceProductsPage() {
  const [rows, setRows] = useState<EcommerceAdminProduct[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [q, setQ] = useState('')
  const [loading, setLoading] = useState(true)
  const [selected, setSelected] = useState<Map<number, EcommerceAdminProduct>>(new Map())
  const [modalOpen, setModalOpen] = useState(false)
  const [mode, setMode] = useState<DiscountMode>('percent')
  const [value, setValue] = useState('')
  const [saving, setSaving] = useState(false)
  const valueRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (modalOpen) window.setTimeout(() => valueRef.current?.focus(), 50)
  }, [modalOpen])

  useEffect(() => {
    const t = window.setTimeout(() => { setQ(search.trim()); setPage(1) }, 300)
    return () => window.clearTimeout(t)
  }, [search])

  const load = useCallback(() => {
    setLoading(true)
    ecommerceService
      .listAdminProducts({ q: q || undefined, page, per_page: PER_PAGE })
      .then(({ data, total }) => { setRows(data ?? []); setTotal(total ?? 0) })
      .catch(() => toast.error('Error cargando los productos de la tienda'))
      .finally(() => setLoading(false))
  }, [q, page])

  useEffect(load, [load])

  const pageAllSelected = rows.length > 0 && rows.every((r) => selected.has(r.id))
  const toggleAll = () =>
    setSelected((prev) => {
      const next = new Map(prev)
      if (pageAllSelected) rows.forEach((r) => next.delete(r.id))
      else rows.forEach((r) => next.set(r.id, r))
      return next
    })
  const toggleOne = (r: EcommerceAdminProduct) =>
    setSelected((prev) => {
      const next = new Map(prev)
      if (next.has(r.id)) next.delete(r.id)
      else next.set(r.id, r)
      return next
    })

  const selectedList = useMemo(() => [...selected.values()], [selected])
  const numValue = Number(value.replace(',', '.'))
  const valueError = useMemo(() => {
    if (!value.trim()) return ''
    if (!(numValue > 0)) return 'Ingresa un valor mayor a 0'
    if (mode === 'percent' && numValue >= 100) return 'El porcentaje debe ser menor a 100'
    return ''
  }, [value, numValue, mode])
  const amountBlocked = mode === 'amount' ? selectedList.filter((p) => p.has_options || numValue >= basePrice(p)) : []

  const openModal = () => { setMode('percent'); setValue(''); setModalOpen(true) }

  const apply = async () => {
    if (!(numValue > 0) || valueError) return
    setSaving(true)
    try {
      const res = await ecommerceService.setProductDiscounts(selectedList.map((p) => p.id), mode, numValue)
      toast.success(`Descuento aplicado a ${res.applied} producto${res.applied === 1 ? '' : 's'}`)
      if (res.skipped.length > 0) {
        toast.warning(`${res.skipped.length} omitido${res.skipped.length === 1 ? '' : 's'}: ${res.skipped.slice(0, 3).join(' · ')}${res.skipped.length > 3 ? '…' : ''}`, { duration: 10000 })
      }
      setModalOpen(false)
      setSelected(new Map())
      load()
    } catch (e: any) {
      toast.error(e?.response?.data?.error ?? 'No se pudo aplicar el descuento')
    } finally {
      setSaving(false)
    }
  }

  const clear = async () => {
    if (selectedList.length === 0) return
    setSaving(true)
    try {
      const { cleared } = await ecommerceService.clearProductDiscounts(selectedList.map((p) => p.id))
      toast.success(cleared > 0 ? `Descuento quitado de ${cleared} producto${cleared === 1 ? '' : 's'}` : 'Los productos seleccionados no tenían descuento')
      setSelected(new Map())
      load()
    } catch (e: any) {
      toast.error(e?.response?.data?.error ?? 'No se pudo quitar el descuento')
    } finally {
      setSaving(false)
    }
  }

  const lastPage = Math.max(1, Math.ceil(total / PER_PAGE))

  return (
    <RequireModule moduleKey="ecommerce">
      <div className="space-y-4">
        <div>
          <h2 className="text-lg font-bold text-gray-800">Tienda virtual · productos</h2>
          <p className="text-sm text-gray-500">
            Productos activos en la tienda virtual. El descuento y el orden que pongas aquí solo se ven en la tienda; no cambian el producto.
          </p>
        </div>

        <div className="relative max-w-md">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            className="w-full border border-gray-200 rounded-xl pl-9 pr-3 py-2 text-sm"
            placeholder="Buscar por nombre o código..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        {selected.size > 0 && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-blue-100 bg-blue-50 px-4 py-3">
            <span className="text-sm font-semibold text-blue-900">
              {selected.size} producto{selected.size === 1 ? '' : 's'} seleccionado{selected.size === 1 ? '' : 's'}
            </span>
            <button type="button" onClick={openModal} disabled={saving} className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[rgb(var(--p600))] text-white disabled:opacity-50">
              <Tag size={14} /> Aplicar descuento
            </button>
            <button type="button" onClick={clear} disabled={saving} className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-gray-300 bg-white text-gray-700 disabled:opacity-50">
              <X size={14} /> Quitar descuento
            </button>
            <button type="button" onClick={() => setSelected(new Map())} className="ml-auto text-xs text-gray-500 hover:underline">Limpiar selección</button>
          </div>
        )}

        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-[11px] uppercase tracking-wide text-gray-500 border-b border-gray-100">
                <th className="px-4 py-3 w-10">
                  <input type="checkbox" checked={pageAllSelected} onChange={toggleAll} aria-label="Seleccionar todos" className="h-4 w-4 accent-[rgb(var(--p600))]" />
                </th>
                <th className="px-2 py-3">Producto</th>
                <th className="px-2 py-3">Categoría</th>
                <th className="px-2 py-3 text-right">Precio normal</th>
                <th className="px-2 py-3 text-center">Descuento</th>
                <th className="px-2 py-3 text-right">Precio en tienda</th>
                <th className="px-4 py-3 text-center" title="Posición en la tienda virtual. Los productos con número salen primero, de menor a mayor.">Orden</th>
              </tr>
            </thead>
            <tbody className="cascade-rows">
              {loading && (
                <tr><td colSpan={7} className="px-4 py-8 text-center text-gray-400">Cargando…</td></tr>
              )}
              {!loading && rows.length === 0 && (
                <tr><td colSpan={7} className="px-4 py-8 text-center text-gray-400">No hay productos activos en la tienda virtual{q ? ' con esa búsqueda' : ''}.</td></tr>
              )}
              {!loading && rows.map((r) => {
                const disc = discountLabel(r)
                const fromLabel = r.sale_price > 0 ? '' : 'Desde '
                return (
                  <tr key={r.id} className="border-b border-gray-50 hover:bg-gray-50/60">
                    <td className="px-4 py-2.5">
                      <input type="checkbox" checked={selected.has(r.id)} onChange={() => toggleOne(r)} aria-label={`Seleccionar ${r.name}`} className="h-4 w-4 accent-[rgb(var(--p600))]" />
                    </td>
                    <td className="px-2 py-2.5">
                      <div className="flex items-center gap-3 min-w-0">
                        {r.image_url ? (
                          <img src={getProductImageUrl(r.image_url)} alt="" className="w-10 h-10 rounded-lg object-cover border border-gray-100 shrink-0" />
                        ) : (
                          <div className="w-10 h-10 rounded-lg bg-gray-100 shrink-0" />
                        )}
                        <div className="min-w-0">
                          <p className="font-medium text-gray-800 truncate">{r.name}</p>
                          {r.code && <p className="text-xs font-mono text-gray-400">{r.code}</p>}
                        </div>
                      </div>
                    </td>
                    <td className="px-2 py-2.5 text-gray-600">{r.category_name || '—'}</td>
                    <td className="px-2 py-2.5 text-right tabular-nums text-gray-700">{fromLabel}{formatMoney(basePrice(r))}</td>
                    <td className="px-2 py-2.5 text-center">
                      {disc ? <span className="inline-block rounded-full bg-red-50 border border-red-200 text-red-700 text-xs font-semibold px-2 py-0.5">{disc}</span> : <span className="text-gray-300">—</span>}
                    </td>
                    <td className="px-2 py-2.5 text-right tabular-nums font-semibold text-gray-900">{fromLabel}{formatMoney(r.final_price)}</td>
                    <td className="px-4 py-2.5 text-center">
                      <StoreOrderInput product={r} onSaved={(id, order) => setRows((prev) => prev.map((x) => (x.id === id ? { ...x, store_order: order } : x)))} />
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        {total > PER_PAGE && (
          <div className="flex items-center justify-between text-sm text-gray-600">
            <span>{formatCount(total)} productos</span>
            <div className="flex items-center gap-2">
              <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="px-3 py-1.5 rounded-lg border border-gray-200 disabled:opacity-40">Anterior</button>
              <span>Página {page} de {lastPage}</span>
              <button type="button" disabled={page >= lastPage} onClick={() => setPage((p) => p + 1)} className="px-3 py-1.5 rounded-lg border border-gray-200 disabled:opacity-40">Siguiente</button>
            </div>
          </div>
        )}
      </div>

      <Modal open={modalOpen} onClose={() => !saving && setModalOpen(false)} contentClassName="max-w-md" closeOnBackdropClick={false}>
        <div className="flex items-center justify-between">
          <h3 className="font-bold text-gray-800 text-lg">Aplicar descuento</h3>
          <button type="button" onClick={() => setModalOpen(false)} className="p-1.5 hover:bg-gray-100 rounded-lg" aria-label="Cerrar"><X size={18} /></button>
        </div>
        <p className="text-sm text-gray-500">
          Se aplicará a {selectedList.length} producto{selectedList.length === 1 ? '' : 's'}. Solo se ve en la tienda virtual.
        </p>

        <div className="inline-flex rounded-xl border border-gray-200 overflow-hidden text-sm">
          {([['percent', 'Porcentaje (%)'], ['amount', 'Monto fijo (S/)']] as const).map(([m, label]) => (
            <button key={m} type="button" onClick={() => setMode(m)} className={`px-4 py-2 ${mode === m ? 'bg-[rgb(var(--p600))] text-white font-medium' : 'bg-white text-gray-600'}`}>{label}</button>
          ))}
        </div>

        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1">{mode === 'percent' ? 'Porcentaje de descuento' : 'Monto a descontar (S/)'}</label>
          <input
            ref={valueRef}
            inputMode="decimal"
            className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm"
            placeholder={mode === 'percent' ? 'Ej: 15' : 'Ej: 5.00'}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') void apply() }}
          />
          {valueError && <p className="text-xs text-red-600 mt-1">{valueError}</p>}
          {amountBlocked.length > 0 && (
            <p className="text-xs text-amber-700 mt-1">
              {amountBlocked.length} producto{amountBlocked.length === 1 ? '' : 's'} se omitirá{amountBlocked.length === 1 ? '' : 'n'} (tiene presentaciones/unidades de venta o el monto no es menor a su precio). Usa porcentaje para ellos.
            </p>
          )}
        </div>

        {numValue > 0 && !valueError && (
          <div className="rounded-xl bg-gray-50 border border-gray-100 p-3 space-y-1.5">
            <p className="text-[11px] uppercase tracking-wide text-gray-500">Vista previa</p>
            {selectedList.slice(0, 3).map((p) => (
              <div key={p.id} className="flex items-center justify-between gap-3 text-sm">
                <span className="truncate text-gray-700">{p.name}</span>
                <span className="shrink-0 tabular-nums">
                  <s className="text-gray-400 mr-2">{formatMoney(basePrice(p))}</s>
                  <b className="text-gray-900">{formatMoney(previewPrice(mode, numValue, basePrice(p)))}</b>
                </span>
              </div>
            ))}
            {selectedList.length > 3 && <p className="text-xs text-gray-400">y {selectedList.length - 3} más…</p>}
          </div>
        )}

        <div className="flex gap-2 sm:justify-end pt-1">
          <button type="button" onClick={() => setModalOpen(false)} disabled={saving} className="flex-1 sm:flex-none sm:min-w-[7rem] py-2.5 px-4 border border-gray-200 rounded-xl text-sm text-gray-600 hover:bg-gray-50">Cancelar</button>
          <button type="button" onClick={() => void apply()} disabled={saving || !(numValue > 0) || Boolean(valueError)} className="flex-1 sm:flex-none sm:min-w-[7rem] py-2.5 px-4 rounded-xl bg-[rgb(var(--p600))] text-white text-sm font-medium disabled:opacity-50">
            {saving ? 'Aplicando...' : 'Aplicar'}
          </button>
        </div>
      </Modal>
    </RequireModule>
  )
}
