import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const get = vi.hoisted(() => vi.fn())
vi.mock('@/services/stockAvailability.service', () => ({ stockAvailabilityService: { get } }))

import { useStockAvailability } from '@/hooks/useStockAvailability'

afterEach(() => {
  cleanup()
  get.mockReset()
})

const row = (id: number, available: number) => ({ product_id: id, limited: true, sellable: available > 0, available })

describe('useStockAvailability', () => {
  it('consulta en la sucursal de la venta y vuelve a consultar al refrescar', async () => {
    get.mockResolvedValueOnce([row(1, 5)]).mockResolvedValueOnce([row(1, 4)])
    const { result } = renderHook(() => useStockAvailability(3))
    await act(() => result.current.load([1, 1]))
    expect(get).toHaveBeenCalledWith(3, [1])
    expect(result.current.map.get(1)?.available).toBe(5)
    await act(() => result.current.ensure([1]))
    expect(get).toHaveBeenCalledTimes(1)
    await act(() => result.current.refresh())
    expect(result.current.map.get(1)?.available).toBe(4)
  })

  it('si la consulta falla no queda ningún tope', async () => {
    get.mockResolvedValueOnce([row(1, 0)]).mockRejectedValueOnce(new Error('sin red'))
    const { result } = renderHook(() => useStockAvailability(3))
    await act(() => result.current.load([1]))
    await act(() => result.current.refresh())
    expect(result.current.map.get(1)).toBeUndefined()
  })

  it('al cambiar de sucursal descarta lo anterior y consulta la nueva', async () => {
    get.mockImplementation((branch: number) => Promise.resolve([row(1, branch)]))
    const { result, rerender } = renderHook(({ branch }) => useStockAvailability(branch), { initialProps: { branch: 0 } })
    await act(() => result.current.load([1]))
    expect(get).not.toHaveBeenCalled()
    await act(async () => rerender({ branch: 7 }))
    expect(result.current.map.get(1)?.available).toBe(7)
  })
})
