import { useCallback, useEffect, useRef, useState } from 'react'
import { stockAvailabilityService } from '@/services/stockAvailability.service'
import type { AvailabilityMap, ProductAvailability } from '@/utils/stockAvailability'

/**
 * Disponibilidad de los productos que una pantalla de venta va viendo, en la sucursal donde se venderá.
 * Lo que no se pudo consultar no está en el mapa y por tanto no bloquea.
 */
export function useStockAvailability(branchId: number | null | undefined) {
  const cacheRef = useRef(new Map<number, ProductAvailability>())
  const trackedRef = useRef(new Set<number>())
  /** Última consulta pedida por producto: una respuesta vieja no pisa a una más nueva. */
  const latestRef = useRef(new Map<number, number>())
  const sequenceRef = useRef(0)
  const branchRef = useRef(branchId || 0)
  const [, setVersion] = useState(0)

  /** Consulta (de nuevo) estos productos. */
  const load = useCallback(async (productIds: number[]): Promise<AvailabilityMap> => {
    const ids = [...new Set(productIds.filter((id) => id > 0))]
    ids.forEach((id) => trackedRef.current.add(id))
    const branch = branchRef.current
    if (!branch || ids.length === 0) return cacheRef.current
    const sequence = ++sequenceRef.current
    ids.forEach((id) => latestRef.current.set(id, sequence))
    let rows: ProductAvailability[] = []
    try {
      rows = await stockAvailabilityService.get(branch, ids)
    } catch {
      rows = []
    }
    if (branch !== branchRef.current) return cacheRef.current
    const byId = new Map(rows.map((r) => [r.product_id, r]))
    for (const id of ids) {
      if (latestRef.current.get(id) !== sequence) continue
      const row = byId.get(id)
      if (row) cacheRef.current.set(id, row)
      else cacheRef.current.delete(id)
    }
    setVersion((v) => v + 1)
    return cacheRef.current
  }, [])

  const has = useCallback((productIds: number[]) => productIds.every((id) => cacheRef.current.has(id)), [])

  /** Consulta solo lo que todavía no se conoce. */
  const ensure = useCallback(
    (productIds: number[]): Promise<AvailabilityMap> => {
      const missing = productIds.filter((id) => !cacheRef.current.has(id))
      return missing.length ? load(missing) : Promise.resolve(cacheRef.current)
    },
    [load],
  )

  /** Ejecuta `run` con los productos ya consultados: en el acto si se conocen (no retrasa el clic). */
  const whenKnown = useCallback(
    <T,>(productIds: number[], run: () => T | Promise<T>): T | Promise<T> =>
      has(productIds) ? run() : ensure(productIds).then(run),
    [has, ensure],
  )

  /** Vuelve a consultar todo lo visto (tras vender o ante un rechazo del servidor). */
  const refresh = useCallback(() => load([...trackedRef.current]), [load])

  useEffect(() => {
    const next = branchId || 0
    if (next === branchRef.current) return
    branchRef.current = next
    cacheRef.current.clear()
    setVersion((v) => v + 1)
    void refresh()
  }, [branchId, refresh])

  return { map: cacheRef.current as AvailabilityMap, load, ensure, has, whenKnown, refresh }
}
