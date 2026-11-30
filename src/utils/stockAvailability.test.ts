import { describe, expect, it } from 'vitest'
import {
  exceededLines,
  fitQuantity,
  formStockLine,
  isSoldOut,
  limitQuantityChange,
  maxQuantity,
  planAdd,
  remainingStock,
  shortageMarks,
  shortageText,
  shortComboComponent,
  stockErrorInfo,
  stockLimitMessage,
  type ProductAvailability,
  type StockLine,
} from '@/utils/stockAvailability'

const simple = (id: number, available: number): ProductAvailability => ({
  product_id: id,
  limited: true,
  sellable: available > 0,
  available,
})

const map = new Map<number, ProductAvailability>([
  [1, simple(1, 10)],
  [2, { product_id: 2, limited: false, sellable: true, available: null }],
  [
    3,
    {
      product_id: 3,
      limited: true,
      sellable: true,
      available: 5,
      presentations: [
        { presentation_id: 31, limited: true, sellable: true, available: 5 },
        { presentation_id: 32, limited: true, sellable: false, available: 0 },
      ],
    },
  ],
  [4, simple(4, 0.25)],
  [5, simple(5, 3)],
])

const line = (productId: number, quantity: number, extra: Partial<StockLine> = {}): StockLine => ({
  productId,
  quantity,
  ...extra,
})

describe('disponibilidad de venta', () => {
  it('descuenta lo que ya está en el carrito', () => {
    expect(maxQuantity(map, [line(1, 7)], line(1, 1))).toBe(3)
    expect(planAdd(map, [line(1, 10)], line(1, 1), false)).toEqual({ quantity: 0, max: 0 })
  })

  it('no limita lo que no tiene tope, no se consultó o es línea manual', () => {
    expect(maxQuantity(map, [], line(2, 100))).toBeNull()
    expect(maxQuantity(map, [], line(99, 100))).toBeNull()
    expect(maxQuantity(map, [], { productId: null, quantity: 100 })).toBeNull()
  })

  it('convierte las unidades de venta a la unidad base', () => {
    const lines = [line(1, 4)] // 4 sueltas
    expect(maxQuantity(map, lines, line(1, 1, { factor: 3 }))).toBe(2)
    expect(maxQuantity(map, [line(1, 1, { factor: 6 })], line(1, 1))).toBe(4)
    // 0.25 kg vendidos por gramos
    expect(maxQuantity(map, [], line(4, 1, { factor: 0.001 }))).toBe(250)
  })

  it('con factor desconocido no limita', () => {
    expect(maxQuantity(map, [], formStockLine({ product_id: 1, sale_unit_id: 9, quantity: 50 }))).toBeNull()
  })

  it('cada presentación tiene su saldo', () => {
    const lines = [line(3, 2, { presentationId: 31 })]
    expect(maxQuantity(map, lines, line(3, 1, { presentationId: 31 }))).toBe(3)
    expect(maxQuantity(map, lines, line(3, 1, { presentationId: 32 }))).toBe(0)
    expect(remainingStock(map, lines, 3)).toBe(3)
  })

  it('los componentes de un combo consumen el mismo stock que la línea suelta', () => {
    const combo = line(7, 1, { components: [{ productId: 5, quantity: 2 }] })
    expect(planAdd(map, [], combo, false).quantity).toBe(1)
    expect(maxQuantity(map, [combo], line(5, 1))).toBe(1)
    expect(shortComboComponent(map, [combo], combo)).toBe(5)
    expect(maxQuantity(map, [line(5, 2)], combo)).toBe(0.5)
    expect(planAdd(map, [line(5, 2)], combo, false).quantity).toBe(0)
  })

  it('al medir la línea existente no la cuenta dos veces y marca las que se pasan', () => {
    const lines = [line(1, 6), line(1, 6)]
    expect(maxQuantity(map, lines, lines[0], 0)).toBe(4)
    expect(exceededLines(map, lines)).toEqual({ 0: 4, 1: 4 })
    expect(exceededLines(map, [line(1, 10)])).toEqual({})
  })

  it('bajar la cantidad siempre se puede; subir, solo hasta el máximo', () => {
    expect(limitQuantityChange(8, 6, 3, false)).toBe(6)
    expect(limitQuantityChange(2, 9, 3, false)).toBe(3)
    expect(limitQuantityChange(8, 9, 3, false)).toBe(8)
    expect(limitQuantityChange(1, 9, null, false)).toBe(9)
  })

  it('recorta según admita decimales', () => {
    expect(fitQuantity(1, 0.25, true)).toBe(0.25)
    expect(fitQuantity(1, 0.25, false)).toBe(0)
    expect(fitQuantity(3, 2.5, false)).toBe(2)
  })

  it('agotado solo cuando el servidor dice que no se puede vender', () => {
    expect(isSoldOut(map.get(1))).toBe(false)
    expect(isSoldOut(undefined)).toBe(false)
    expect(isSoldOut(simple(9, 0))).toBe(true)
  })

  it('sin permiso de ver stock no muestra cifras', () => {
    const shortage = { product_id: 1, name: 'Arroz', message: '«Arroz»: pides 3, disponible 2', available: 2, lines: [0] }
    expect(shortageText(shortage, true)).toBe(shortage.message)
    expect(shortageText(shortage, false)).toBe('«Arroz»: No alcanza')
    expect(stockLimitMessage('Arroz', 2, false)).toBe('No alcanza el stock de «Arroz»')
    expect(stockLimitMessage('Arroz', 2, true)).toContain('2')
  })

  it('lee el rechazo del servidor y marca las líneas según las posiciones enviadas', () => {
    const err = {
      response: {
        data: {
          error: 'stock insuficiente para «Arroz»: pides 3, disponible 2',
          code: 'INSUFFICIENT_STOCK',
          shortages: [{ product_id: 1, name: 'Arroz', available: 2, lines: [0] }],
        },
      },
    }
    expect(stockErrorInfo(err, true)?.message).toBe(err.response.data.error)
    expect(stockErrorInfo(err, false)?.message).toBe('«Arroz»: No alcanza')
    expect(Object.keys(shortageMarks(err.response.data.shortages, false))).toEqual(['0'])
    expect(stockErrorInfo({ response: { data: { error: 'serie no encontrada' } } }, true)).toBeNull()
  })
})
