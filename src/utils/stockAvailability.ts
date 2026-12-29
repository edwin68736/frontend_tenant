/**
 * Regla única «no vender lo que no hay» de las pantallas de venta. Funciones puras sobre la respuesta de
 * GET /api/sales/availability y POST /api/sales/availability/check; la autoridad final sigue siendo el servidor.
 *
 * `available` viene en unidad base: con unidades de venta se divide entre el factor. Lo que no se conoce (producto sin
 * consultar, endpoint caído, sin tope) nunca bloquea.
 */
import { normalizeSunatUnit, unitAllowsDecimals } from '@/constants/sunatUnits'
import { presentationIdFromSelection } from '@/utils/productModifiers'
import { catalogLineComboJson, isManualCartLine, type CatalogCartLine, type PosCartLine } from '@/utils/posCart'
import { formatQty } from '@/utils/formatNumber'

export type PresentationAvailability = {
  presentation_id: number
  limited: boolean
  sellable: boolean
  available: number | null
}

export type ProductAvailability = {
  product_id: number
  limited: boolean
  sellable: boolean
  available: number | null
  committed?: number
  held_by?: string[]
  source?: 'stock' | 'recipe' | 'serial' | 'combo' | ''
  presentations?: PresentationAvailability[]
}

export type AvailabilityMap = ReadonlyMap<number, ProductAvailability>

/** Lo que una línea (del carrito o del documento) saca del almacén. */
export type StockLine = {
  productId: number | null
  presentationId?: number
  /** Cantidad comercial. */
  quantity: number
  /** Factor de la unidad de venta (1 sin unidad de venta). 0 = se desconoce: la línea no se limita aquí. */
  factor?: number
  /** Combos: componentes elegidos, con la cantidad por UN combo. */
  components?: { productId: number; quantity: number }[]
}

export type CheckItem = {
  product_id: number
  presentation_id: number
  sale_unit_id: number
  quantity: number
  combo_json: string
}

export type StockShortage = {
  product_id: number
  presentation_id?: number
  name?: string
  presentation?: string
  /** Solo en /availability/check; al crear la venta los faltantes llegan sin frase. */
  message?: string
  available?: number
  required?: number
  /** Posiciones de las líneas enviadas que consumen ese saldo. */
  lines?: number[]
}

const EPSILON = 0.0005

const floor3 = (n: number) => Math.floor(n * 1000 + 0.001) / 1000

export const formatStockQty = (n: number) => formatQty(n, 3)

export function isSoldOut(availability: ProductAvailability | undefined): boolean {
  return availability?.sellable === false
}

/** Ids que hay que consultar para controlar estas líneas (en combos, además, sus componentes). */
export function stockProductIds(lines: StockLine[]): number[] {
  const ids = new Set<number>()
  for (const line of lines) {
    if (line.productId) ids.add(line.productId)
    for (const c of line.components ?? []) ids.add(c.productId)
  }
  return [...ids]
}

/** Cantidad en unidad base que ya consumen las líneas. Sin presentationId suma todas las del producto. */
function usedQuantity(lines: StockLine[], productId: number, presentationId: number | undefined, skipIndex?: number): number {
  let used = 0
  lines.forEach((line, index) => {
    if (index === skipIndex) return
    if (line.components?.length) {
      if (presentationId) return
      for (const c of line.components) if (c.productId === productId) used += c.quantity * line.quantity
      return
    }
    if (line.productId !== productId) return
    if (presentationId && line.presentationId !== presentationId) return
    used += line.quantity * (line.factor ?? 1)
  })
  return used
}

/** Lo que queda por vender (unidad base) de un producto o presentación, descontando las líneas. null = sin tope. */
export function remainingStock(
  map: AvailabilityMap,
  lines: StockLine[],
  productId: number,
  presentationId?: number,
  skipIndex?: number,
): number | null {
  const product = map.get(productId)
  if (!product) return null
  const byPresentation = Boolean(presentationId && product.presentations?.length)
  const entry = byPresentation ? product.presentations!.find((p) => p.presentation_id === presentationId) : product
  if (!entry || !entry.limited) return null
  if (entry.available == null) return entry.sellable ? null : 0
  const used = usedQuantity(lines, productId, byPresentation ? presentationId : undefined, skipIndex)
  return Math.max(0, entry.available - used)
}

/** Componentes de un combo sumados por producto (un mismo producto puede estar en dos grupos). */
function componentTotals(components: { productId: number; quantity: number }[]): Map<number, number> {
  const totals = new Map<number, number>()
  for (const c of components) totals.set(c.productId, (totals.get(c.productId) ?? 0) + c.quantity)
  return totals
}

/**
 * Máximo (cantidad comercial) que puede tener `target` sin pasarse, considerando las demás líneas. `skipIndex` es la
 * posición de `target` cuando ya está en `lines`. null = sin tope.
 */
export function maxQuantity(map: AvailabilityMap, lines: StockLine[], target: StockLine, skipIndex?: number): number | null {
  if (!target.productId) return null
  if (target.components?.length) {
    let max: number | null = null
    for (const [productId, perCombo] of componentTotals(target.components)) {
      const remaining = remainingStock(map, lines, productId, undefined, skipIndex)
      if (remaining == null || perCombo <= 0) continue
      const combos = floor3(remaining / perCombo)
      max = max == null ? combos : Math.min(max, combos)
    }
    return max
  }
  const factor = target.factor ?? 1
  if (factor <= 0) return null
  const remaining = remainingStock(map, lines, target.productId, target.presentationId, skipIndex)
  return remaining == null ? null : floor3(remaining / factor)
}

/** Primer componente de un combo para el que no alcanza (1 combo más). */
export function shortComboComponent(map: AvailabilityMap, lines: StockLine[], target: StockLine): number | null {
  for (const [productId, perCombo] of componentTotals(target.components ?? [])) {
    const remaining = remainingStock(map, lines, productId)
    if (remaining != null && perCombo * target.quantity > remaining + EPSILON) return productId
  }
  return null
}

/** Recorta la cantidad pedida al máximo; 0 si no entra nada. */
export function fitQuantity(requested: number, max: number | null, allowDecimals: boolean): number {
  if (max == null || requested <= max + EPSILON) return requested
  const fitted = allowDecimals ? floor3(max) : Math.floor(max + EPSILON)
  return fitted > 0 ? fitted : 0
}

/** Cambio de cantidad en una línea existente: bajar siempre se puede; subir, solo hasta el máximo. */
export function limitQuantityChange(current: number, requested: number, max: number | null, allowDecimals: boolean): number {
  if (requested <= current) return requested
  return Math.max(current, fitQuantity(requested, max, allowDecimals))
}

/** Qué se puede agregar de una línea nueva: la cantidad (0 = nada) y el máximo que la limitó. */
export function planAdd(map: AvailabilityMap, lines: StockLine[], line: StockLine, allowDecimals: boolean) {
  const max = maxQuantity(map, lines, line)
  return { quantity: fitQuantity(line.quantity, max, allowDecimals), max: shownMax(max, allowDecimals) }
}

/** Máximo tal como se informa: sin fracciones si la unidad no las admite («1.333 cajas» no se puede vender). */
export function shownMax(max: number | null, allowDecimals: boolean): number | null {
  return max == null || allowDecimals ? max : Math.floor(max + EPSILON)
}

/** Líneas que ya se pasan: posición → máximo que podrían tener. */
export function exceededLines(map: AvailabilityMap, lines: StockLine[]): Record<number, number> {
  const out: Record<number, number> = {}
  lines.forEach((line, index) => {
    const max = maxQuantity(map, lines, line, index)
    if (max != null && line.quantity > max + EPSILON) out[index] = max
  })
  return out
}

// ── Textos. Sin permiso de ver stock no se muestran cifras. ─────────────────────

export const soldOutMessage = (name: string) => `«${name}» sin stock`

export function stockLimitMessage(name: string, max: number | null, canViewStock: boolean): string {
  // max 0 = el carrito ya tiene todo lo que hay: «disponible: 0» confundía.
  if (max === 0) return `Ya está en el carrito todo el stock disponible de «${name}»`
  const base = `No alcanza el stock de «${name}»`
  return canViewStock && max != null ? `${base} (disponible: ${formatStockQty(max)})` : base
}

export function lineStockMessage(max: number, canViewStock: boolean): string {
  return canViewStock ? `No alcanza el stock (disponible: ${formatStockQty(max)})` : 'No alcanza el stock'
}

export function shortageText(shortage: StockShortage, canViewStock: boolean): string {
  if (canViewStock && shortage.message) return shortage.message
  const presentation = shortage.presentation ? ` (${shortage.presentation})` : ''
  const name = `«${shortage.name || 'producto'}»${presentation}`
  if (canViewStock && shortage.available != null) {
    return `${name}: no alcanza el stock (disponible: ${formatStockQty(shortage.available)})`
  }
  return `${name}: No alcanza`
}

/** Marca de cada línea afectada (las posiciones del servidor son las de las líneas enviadas). */
export function shortageMarks(shortages: StockShortage[], canViewStock: boolean): Record<number, string> {
  const marks: Record<number, string> = {}
  for (const shortage of shortages) {
    for (const index of shortage.lines ?? []) {
      const text = shortageText(shortage, canViewStock)
      marks[index] = marks[index] ? `${marks[index]} · ${text}` : text
    }
  }
  return marks
}

/** Rechazo del servidor por stock (al crear o convertir); null si el error es otra cosa. */
export function stockErrorInfo(err: unknown, canViewStock: boolean): { message: string; shortages: StockShortage[] } | null {
  const data = (err as { response?: { data?: { error?: string; code?: string; shortages?: StockShortage[] } } })?.response?.data
  if (!data || (data.code !== 'INSUFFICIENT_STOCK' && !/stock insuficiente/i.test(data.error ?? ''))) return null
  const shortages = data.shortages ?? []
  if (canViewStock && data.error) return { message: data.error, shortages }
  const message = shortages.length
    ? shortages.map((s) => shortageText(s, canViewStock)).join('; ')
    : 'No alcanza el stock'
  return { message, shortages }
}

// ── Líneas de cada pantalla ────────────────────────────────────────────────────

export function posStockLine(line: PosCartLine): StockLine {
  if (isManualCartLine(line)) return { productId: null, quantity: line.quantity }
  return {
    productId: line.product.id,
    presentationId: presentationIdFromSelection(line.modifiers),
    quantity: line.quantity,
    factor: line.sale_unit?.conversion_factor ?? 1,
    components: line.combo?.components.map((c) => ({ productId: c.product_id, quantity: c.quantity })),
  }
}

export function posCheckItem(line: PosCartLine): CheckItem {
  if (isManualCartLine(line)) {
    return { product_id: 0, presentation_id: 0, sale_unit_id: 0, quantity: line.quantity, combo_json: '' }
  }
  return {
    product_id: line.product.id,
    presentation_id: presentationIdFromSelection(line.modifiers) ?? 0,
    sale_unit_id: line.sale_unit?.id ?? 0,
    quantity: line.quantity,
    combo_json: catalogLineComboJson(line),
  }
}

export function catalogLineAllowsDecimals(line: CatalogCartLine): boolean {
  if (line.sale_unit) return line.sale_unit.allow_fraction
  if (line.combo) return false
  return unitAllowsDecimals(normalizeSunatUnit(line.product.unit ?? '', line.product.type ?? 'product'))
}

/** Línea del formulario de venta, nota de venta o cotización. */
export function formStockLine(item: {
  product_id: number | null
  presentation_id?: number
  sale_unit_id?: number
  /** Factor de la unidad de venta; si falta, la línea no se limita aquí (lo revisa el servidor). */
  sale_unit_factor?: number
  quantity: number
  combo_components?: StockLine['components']
}): StockLine {
  return {
    productId: item.product_id,
    presentationId: item.presentation_id,
    quantity: item.quantity,
    factor: item.sale_unit_id ? (item.sale_unit_factor ?? 0) : 1,
    components: item.combo_components,
  }
}

/** Línea de un documento (venta, cotización, pedido): lo que necesita /availability/check. */
export type DocumentStockItem = {
  product_id?: number | null
  presentation_id?: number | null
  sale_unit_id?: number | null
  quantity: number
  combo_json?: string | null
}

export function documentCheckItem(item: DocumentStockItem): CheckItem {
  return {
    product_id: item.product_id ?? 0,
    presentation_id: item.presentation_id ?? 0,
    sale_unit_id: item.sale_unit_id ?? 0,
    quantity: item.quantity,
    combo_json: item.combo_json ?? '',
  }
}

/** Identifica el contenido que se revisó: si cambia, las marcas del servidor dejan de valer. */
export function stockSignature(items: CheckItem[]): string {
  return items.map((i) => [i.product_id, i.presentation_id, i.sale_unit_id, i.quantity, i.combo_json].join(':')).join('|')
}
