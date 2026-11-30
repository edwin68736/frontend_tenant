import api from './api'
import type { CheckItem, ProductAvailability, StockShortage } from '@/utils/stockAvailability'

/** Tope del servidor por consulta. */
const MAX_IDS = 200

export const stockAvailabilityService = {
  /** Disponibilidad de los productos en la sucursal (en lotes). */
  get: async (branchId: number, productIds: number[]): Promise<ProductAvailability[]> => {
    const chunks: number[][] = []
    for (let i = 0; i < productIds.length; i += MAX_IDS) chunks.push(productIds.slice(i, i + MAX_IDS))
    const pages = await Promise.all(
      chunks.map((ids) =>
        api
          .get<{ data: ProductAvailability[] }>('/api/sales/availability', {
            params: { branch_id: branchId, product_ids: ids.join(',') },
          })
          .then((r) => r.data?.data ?? []),
      ),
    )
    return pages.flat()
  },

  /** Faltantes de un carrito completo. Si la consulta falla no bloquea: devuelve vacío y decide el servidor al guardar. */
  check: async (branchId: number, items: CheckItem[]): Promise<StockShortage[]> => {
    if (!branchId || !items.some((i) => i.product_id > 0)) return []
    try {
      const r = await api.post<{ data: { ok: boolean; shortages?: StockShortage[] } }>('/api/sales/availability/check', {
        branch_id: branchId,
        items,
      })
      return r.data?.data?.shortages ?? []
    } catch {
      return []
    }
  },
}
