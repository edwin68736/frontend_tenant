import { useEffect, useRef, useState } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import { FileDown, FileSpreadsheet, Search } from 'lucide-react'
import { toast } from 'sonner'
import { productsService, type ProductReportRow, type ProductReportTotals } from '@/services/products.service'
import { companyService } from '@/services/company.service'
import { exportTableToPdf } from '@/utils/exportPdf'
import { exportTableToExcel } from '@/utils/exportExcel'
import type { ExportColumn } from '@/utils/exportPdf'
import { formatNumber, formatQty, formatCount } from '@/utils/formatNumber'

const PER_PAGE_OPTIONS = [10, 25, 50, 100] as const

function formatStockByBranch(row: ProductReportRow): string {
  if (!row.manage_stock) return '—'
  const branches = row.stock_by_branch ?? []
  if (!branches.length) return String(row.stock_total ?? 0)
  return branches.map(b => `${b.branch_name}: ${formatQty(b.quantity)}`).join('; ')
}

function formatSerials(row: ProductReportRow): string {
  if (!row.manage_series) return '—'
  const n = row.serial_count ?? 0
  const list = row.serials ?? []
  const preview = list.join(', ')
  if (n > list.length) {
    return `${preview}${preview ? ' ' : ''}(+${formatCount(n - list.length)} más)`
  }
  return preview || '0'
}

const money = (n: number) => `S/ ${formatNumber(n)}`

/** Ganancia por unidad = precio de venta − costo unitario (tal como están registrados en el producto). */
const unitProfit = (r: ProductReportRow) => Number(r.sale_price) - Number(r.purchase_price)
/** Los totales solo tienen sentido si el producto lleva inventario; stock negativo no suma valor. */
const stockQty = (r: ProductReportRow) => Math.max(0, Number(r.stock_total ?? 0))
const totalCost = (r: ProductReportRow) => Number(r.purchase_price) * stockQty(r)
const totalProfit = (r: ProductReportRow) => unitProfit(r) * stockQty(r)
const isBelowMin = (r: ProductReportRow) => r.manage_stock && Number(r.min_stock) > 0 && Number(r.stock_total ?? 0) < Number(r.min_stock)

const COLS: ExportColumn<ProductReportRow>[] = [
  { key: 'code', label: 'Código' },
  { key: 'name', label: 'Nombre' },
  { key: 'category_name', label: 'Categoría', format: (v: unknown) => String(v || '—') },
  { key: 'unit', label: 'Unidad' },
  { key: 'sale_price', label: 'Precio venta', format: (v: unknown) => money(Number(v)), excelNumber: true },
  { key: 'purchase_price', label: 'Costo unitario', format: (v: unknown) => money(Number(v)), excelNumber: true },
  { key: 'profit_unit', label: 'Ganancia/unidad', format: (_v: unknown, r) => money(unitProfit(r as ProductReportRow)), excelValue: (_v: unknown, r) => unitProfit(r as ProductReportRow) },
  { key: 'manage_stock', label: 'Control stock', format: (v: unknown) => (v ? 'Sí' : 'No') },
  { key: 'stock_total', label: 'Stock total', format: (v: unknown, r) => (r.manage_stock ? formatQty(v ?? 0) : '—'), excelValue: (v: unknown, r) => (r.manage_stock ? Number(v ?? 0) : '—') },
  { key: 'min_stock', label: 'Stock mínimo', format: (v: unknown, r) => (r.manage_stock ? formatQty(v ?? 0) : '—'), excelValue: (v: unknown, r) => (r.manage_stock ? Number(v ?? 0) : '—') },
  { key: 'cost_total', label: 'Costo total', format: (_v: unknown, r) => ((r as ProductReportRow).manage_stock ? money(totalCost(r as ProductReportRow)) : '—'), excelValue: (_v: unknown, r) => ((r as ProductReportRow).manage_stock ? totalCost(r as ProductReportRow) : '—') },
  { key: 'profit_total', label: 'Ganancia total', format: (_v: unknown, r) => ((r as ProductReportRow).manage_stock ? money(totalProfit(r as ProductReportRow)) : '—'), excelValue: (_v: unknown, r) => ((r as ProductReportRow).manage_stock ? totalProfit(r as ProductReportRow) : '—') },
  {
    key: 'stock_by_branch',
    label: 'Stock por sucursal',
    format: (_v: unknown, r) => formatStockByBranch(r as ProductReportRow),
  },
  {
    key: 'serials',
    label: 'Series',
    format: (_v: unknown, r) => formatSerials(r as ProductReportRow),
  },
  { key: 'active', label: 'Activo', format: (v: unknown) => (v ? 'Sí' : 'No') },
]

/**
 * Fila de totales del export (Excel y PDF): una celda por columna, con la etiqueta en su columna.
 * Costo total y ganancia total suman solo productos que llevan inventario (igual que cada fila);
 * el resto de columnas queda vacío porque sumar precios o stocks de unidades distintas no tiene sentido.
 */
function buildFooterRow(
  columns: ExportColumn<ProductReportRow>[],
  rows: ProductReportRow[],
  amount: (n: number) => string | number = money,
): (string | number)[] {
  const stocked = rows.filter((r) => r.manage_stock)
  const sumCost = stocked.reduce((acc, r) => acc + totalCost(r), 0)
  const sumProfit = stocked.reduce((acc, r) => acc + totalProfit(r), 0)
  return columns.map((c) => {
    switch (String(c.key)) {
      case 'code':
        return 'TOTALES'
      case 'name':
        return `${formatCount(rows.length)} producto(s)`
      case 'cost_total':
        return amount(sumCost)
      case 'profit_total':
        return amount(sumProfit)
      default:
        return ''
    }
  })
}

type Branch = { id: number; name: string }

export default function ProductsReportPage() {
  const { hasPermission } = useAuth()
  const canViewCost = hasPermission('products.view_cost')
  // Costo y ganancia se derivan del costo: sin el permiso de ver costos no se muestran ni se exportan.
  const COST_KEYS = ['purchase_price', 'profit_unit', 'cost_total', 'profit_total']
  const cols = canViewCost ? COLS : COLS.filter((c) => !COST_KEYS.includes(String(c.key)))
  const [branches, setBranches] = useState<Branch[]>([])
  const [data, setData] = useState<ProductReportRow[]>([])
  const [loading, setLoading] = useState(false)
  const [categoryId, setCategoryId] = useState<number | ''>('')
  const [branchId, setBranchId] = useState<number | ''>('')
  const [searchQ, setSearchQ] = useState('')
  const [stockLessThanRaw, setStockLessThanRaw] = useState('')
  const [page, setPage] = useState(1)
  const [perPage, setPerPage] = useState(25)
  const [total, setTotal] = useState(0)
  // Totales de TODO el filtro (no de la página visible): los mismos de la fila TOTALES del Excel/PDF.
  const [totals, setTotals] = useState<ProductReportTotals | null>(null)

  useEffect(() => {
    companyService.listBranches().then((b: Branch[]) => setBranches(b ?? [])).catch(() => {})
  }, [])

  const stockLessThanNum = (() => {
    const t = stockLessThanRaw.trim()
    if (t === '') return undefined
    const n = Number(t)
    if (!Number.isFinite(n) || n < 0) return undefined
    return n
  })()

  const load = async () => {
    setLoading(true)
    try {
      const { data: list, total: t } = await productsService.listReport({
        q: searchQ.trim() || undefined,
        category_id: categoryId || undefined,
        branch_id: branchId || undefined,
        active_only: true,
        page,
        per_page: perPage,
        stock_less_than: stockLessThanNum,
      })
      setData(list ?? [])
      setTotal(t ?? 0)
    } catch {
      toast.error('Error al cargar productos')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [categoryId, branchId, searchQ, stockLessThanRaw, page, perPage])

  // Los totales no dependen de la paginación: se piden solo cuando cambian los filtros (no al pasar de
  // página) y una respuesta atrasada no pisa a la más nueva.
  const totalsSeq = useRef(0)
  useEffect(() => {
    const seq = ++totalsSeq.current
    setTotals(null)
    productsService
      .listReport({
        q: searchQ.trim() || undefined,
        category_id: categoryId || undefined,
        branch_id: branchId || undefined,
        active_only: true,
        page: 1,
        per_page: 1,
        stock_less_than: stockLessThanNum,
        totals: true,
      })
      .then((r) => {
        if (seq === totalsSeq.current) setTotals(r.totals ?? null)
      })
      .catch(() => {
        if (seq === totalsSeq.current) setTotals(null)
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [categoryId, branchId, searchQ, stockLessThanRaw])

  const exportRows = async (): Promise<ProductReportRow[]> => {
    const { data: list } = await productsService.listReport({
      q: searchQ.trim() || undefined,
      category_id: categoryId || undefined,
      branch_id: branchId || undefined,
      active_only: true,
      page: 1,
      per_page: 10000,
      stock_less_than: stockLessThanNum,
    })
    return list ?? []
  }

  const exportPdf = async () => {
    try {
      const rows = await exportRows()
      if (!rows.length) {
        toast.error('No hay datos para exportar')
        return
      }
      exportTableToPdf<ProductReportRow>('Reporte de productos', cols, rows, 'reporte-productos.pdf', {
        footerRow: buildFooterRow(cols, rows),
      })
      toast.success('PDF descargado')
    } catch {
      toast.error('Error al exportar')
    }
  }

  const exportExcel = async () => {
    try {
      const rows = await exportRows()
      if (!rows.length) {
        toast.error('No hay datos para exportar')
        return
      }
      await exportTableToExcel<ProductReportRow>('Productos', cols, rows, 'reporte-productos.xlsx', buildFooterRow(cols, rows, (n) => Math.round(n * 100) / 100))
      toast.success('Excel descargado')
    } catch {
      toast.error('Error al exportar')
    }
  }

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl shadow-sm p-4 border border-gray-100">
        <div className="flex flex-wrap gap-3 items-end">
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Categoría</label>
            <CategorySelect
              value={categoryId}
              onChange={v => {
                setCategoryId(v)
                setPage(1)
              }}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Sucursal</label>
            <select
              className="w-full min-w-[180px] border border-gray-200 rounded-xl px-3 py-2 text-sm"
              value={branchId}
              onChange={e => {
                setBranchId(e.target.value ? Number(e.target.value) : '')
                setPage(1)
              }}
            >
              <option value="">Todas</option>
              {branches.map(b => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Stock menor a</label>
            <input
              type="number"
              min={0}
              step={0.001}
              placeholder="Ej. 10"
              className="w-full min-w-[120px] border border-gray-200 rounded-xl px-3 py-2 text-sm"
              value={stockLessThanRaw}
              onChange={e => {
                setStockLessThanRaw(e.target.value)
                setPage(1)
              }}
            />
          </div>
          <p className="text-xs text-gray-500 pb-2 max-w-md">
            {branchId
              ? 'Solo productos con inventario: el umbral compara el stock en la sucursal seleccionada.'
              : 'Solo productos que manejan inventario; sin sucursal, compara el stock total en todas las sucursales.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2 mt-3">
          <div className="relative min-w-[260px] flex-1 max-w-md">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              className="w-full border border-gray-200 rounded-xl pl-8 pr-3 py-2 text-sm"
              placeholder="Buscar por nombre, código o descripción..."
              value={searchQ}
              onChange={e => {
                setSearchQ(e.target.value)
                setPage(1)
              }}
            />
          </div>
          <button
            type="button"
            onClick={() => void exportPdf()}
            disabled={total === 0}
            className="flex items-center gap-2 px-4 py-2 bg-red-600 text-white rounded-xl text-sm font-medium hover:opacity-90 disabled:opacity-50"
          >
            <FileDown size={14} /> Exportar PDF
          </button>
          <button
            type="button"
            onClick={() => void exportExcel()}
            disabled={total === 0}
            className="flex items-center gap-2 px-4 py-2 bg-green-600 text-white rounded-xl text-sm font-medium hover:opacity-90 disabled:opacity-50"
          >
            <FileSpreadsheet size={14} /> Exportar Excel
          </button>
        </div>
      </div>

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
                  <th className="text-left px-4 py-2 text-xs font-semibold text-gray-500">Código</th>
                  <th className="text-left px-4 py-2 text-xs font-semibold text-gray-500">Nombre</th>
                  <th className="text-left px-4 py-2 text-xs font-semibold text-gray-500">Categoría</th>
                  <th className="text-left px-4 py-2 text-xs font-semibold text-gray-500">Unidad</th>
                  <th className="text-left px-4 py-2 text-xs font-semibold text-gray-500">P. venta</th>
                  {canViewCost && <th className="text-left px-4 py-2 text-xs font-semibold text-gray-500">Costo unit.</th>}
                  {canViewCost && <th className="text-left px-4 py-2 text-xs font-semibold text-gray-500">Ganancia/unid.</th>}
                  <th className="text-left px-4 py-2 text-xs font-semibold text-gray-500">
                    {branchId ? 'Stock (sucursal)' : 'Stock total'}
                  </th>
                  <th className="text-left px-4 py-2 text-xs font-semibold text-gray-500">Stock mín.</th>
                  {canViewCost && <th className="text-left px-4 py-2 text-xs font-semibold text-gray-500">Costo total</th>}
                  {canViewCost && <th className="text-left px-4 py-2 text-xs font-semibold text-gray-500">Ganancia total</th>}
                  <th className="text-left px-4 py-2 text-xs font-semibold text-gray-500">Por sucursal</th>
                  <th className="text-left px-4 py-2 text-xs font-semibold text-gray-500">Series</th>
                  <th className="text-left px-4 py-2 text-xs font-semibold text-gray-500">Activo</th>
                </tr>
              </thead>
              <tbody className="cascade-rows">
                {data.length ? (
                  data.map((row, i) => (
                    <tr key={row.id ?? i} className="border-b border-gray-50 align-top">
                      <td className="px-4 py-2 whitespace-nowrap">{row.code}</td>
                      <td className="px-4 py-2">{row.name}</td>
                      <td className="px-4 py-2 text-gray-600">{row.category_name || '—'}</td>
                      <td className="px-4 py-2">{row.unit}</td>
                      <td className="px-4 py-2 whitespace-nowrap">S/ {formatNumber(row.sale_price)}</td>
                      {canViewCost && <td className="px-4 py-2 whitespace-nowrap">{money(Number(row.purchase_price))}</td>}
                      {canViewCost && (
                        <td className={`px-4 py-2 whitespace-nowrap ${unitProfit(row) < 0 ? 'text-red-600' : ''}`}>
                          {money(unitProfit(row))}
                        </td>
                      )}
                      <td className={`px-4 py-2 whitespace-nowrap ${isBelowMin(row) ? 'text-red-600 font-semibold' : ''}`}>
                        {row.manage_stock ? formatQty(row.stock_total ?? 0) : '—'}
                      </td>
                      <td className="px-4 py-2 whitespace-nowrap">{row.manage_stock ? formatQty(row.min_stock ?? 0) : '—'}</td>
                      {canViewCost && (
                        <td className="px-4 py-2 whitespace-nowrap">{row.manage_stock ? money(totalCost(row)) : '—'}</td>
                      )}
                      {canViewCost && (
                        <td className={`px-4 py-2 whitespace-nowrap ${totalProfit(row) < 0 ? 'text-red-600' : ''}`}>
                          {row.manage_stock ? money(totalProfit(row)) : '—'}
                        </td>
                      )}
                      <td className="px-4 py-2 text-xs text-gray-700 max-w-[220px]">
                        {row.manage_stock ? (
                          (row.stock_by_branch ?? []).length ? (
                            <ul className="list-disc pl-4 space-y-0.5">
                              {(row.stock_by_branch ?? []).map(b => (
                                <li key={`${row.id}-${b.branch_id}`}>
                                  {b.branch_name}: <span className="font-medium">{formatQty(b.quantity)}</span>
                                </li>
                              ))}
                            </ul>
                          ) : (
                            <span className="text-gray-400">Sin movimientos</span>
                          )
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="px-4 py-2 text-xs max-w-[200px]">
                        {row.manage_series ? (
                          <span title={(row.serials ?? []).join(', ')}>
                            {(row.serials ?? []).length ? (
                              <>
                                {(row.serials ?? []).join(', ')}
                                {(row.serial_count ?? 0) > (row.serials ?? []).length && (
                                  <span className="text-gray-500">
                                    {' '}
                                    (+{formatCount((row.serial_count ?? 0) - (row.serials ?? []).length)} más)
                                  </span>
                                )}
                              </>
                            ) : (
                              <span className="text-gray-400">0 series</span>
                            )}
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="px-4 py-2">{row.active ? 'Sí' : 'No'}</td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={15}className="px-4 py-8 text-center text-gray-400">
                      Sin productos para los filtros seleccionados
                    </td>
                  </tr>
                )}
              </tbody>
              {data.length > 0 && (
                <tfoot className="sticky bottom-0 bg-gray-50 border-t-2 border-gray-200 font-semibold text-gray-800">
                  <tr>
                    <td className="px-4 py-2 whitespace-nowrap">TOTALES</td>
                    <td className="px-4 py-2 whitespace-nowrap">{totals ? `${totals.products} producto(s)` : '…'}</td>
                    <td />
                    <td />
                    <td />
                    {canViewCost && <td />}
                    {canViewCost && <td />}
                    <td />
                    <td />
                    {canViewCost && (
                      <td className="px-4 py-2 whitespace-nowrap">{totals ? money(totals.cost_total ?? 0) : '…'}</td>
                    )}
                    {canViewCost && (
                      <td className={`px-4 py-2 whitespace-nowrap ${(totals?.profit_total ?? 0) < 0 ? 'text-red-600' : ''}`}>
                        {totals ? money(totals.profit_total ?? 0) : '…'}
                      </td>
                    )}
                    <td />
                    <td />
                    <td />
                  </tr>
                </tfoot>
              )}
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
                onChange={e => {
                  setPerPage(Number(e.target.value))
                  setPage(1)
                }}
              >
                {PER_PAGE_OPTIONS.map(n => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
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

function CategorySelect({ value, onChange }: { value: number | ''; onChange: (v: number | '') => void }) {
  const [categories, setCategories] = useState<{ id: number; name: string }[]>([])
  useEffect(() => {
    productsService.listCategories().then(c => setCategories(c ?? []))
  }, [])
  return (
    <select
      className="w-full min-w-[180px] border border-gray-200 rounded-xl px-3 py-2 text-sm"
      value={value}
      onChange={e => {
        onChange(e.target.value ? Number(e.target.value) : '')
      }}
    >
      <option value="">Todas</option>
      {categories.map(c => (
        <option key={c.id} value={c.id}>
          {c.name}
        </option>
      ))}
    </select>
  )
}
