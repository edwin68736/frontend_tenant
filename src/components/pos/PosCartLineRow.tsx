import { useEffect, useRef, useState } from 'react'
import { Package, AlertTriangle } from 'lucide-react'
import { clsx } from 'clsx'
import { formatUnitPriceInput, roundSunat } from '@/utils/money'
import { getProductImageUrl } from '@/services/products.service'
import type { PosCartLine } from '@/utils/posCart'
import {
  cartLineHasMissingPrice,
  cartLineLabel,
  cartLineUnitPrice,
  isCatalogCartLine,
  isManualCartLine,
  normalizeSaleUnitQuantity,
} from '@/utils/posCart'
import { formatModifierLines } from '@/utils/productModifiers'
import {
  normalizeQuantityForUnit,
  normalizeSunatUnit,
  productUnitFormDisplayName,
  unitAllowsDecimals,
} from '@/constants/sunatUnits'
import { useRoundedQuantityBadge } from '@/components/ui/UnitQuantityInput'
import { formatQty } from '@/utils/formatNumber'

type Props = {
  line: PosCartLine
  subtotalLabel: string
  onQtyChange: (delta: number) => void
  /** Fija la cantidad absoluta (productos medibles: teclear 0.750 kg). */
  onQtySet?: (qty: number) => void
  onUnitPriceChange: (value: string) => void
  /**
   * false = el usuario no tiene el permiso sales.override_price (incidente 2026-09-17): el precio
   * queda de solo lectura en el POS, aunque el backend igual lo re-valida contra el catálogo por
   * su cuenta (esto es solo la protección de UI, no la única). Default true para no romper otros
   * usos de este componente que no pasen el prop explícitamente.
   */
  canEditPrice?: boolean
  /** Aviso de stock de la línea (no alcanza). */
  stockNote?: string
}

// Hasta 6 decimales: el precio de una unidad de venta (gramo, mililitro) puede ser S/ 0.0045.
function cartPriceInputText(n: number): string {
  const v = roundSunat(n)
  return Number.isInteger(v) ? String(v) : formatUnitPriceInput(v)
}

/** Equivalente en unidad base (250 g con factor 0.001 → "0.25"): lo que se descuenta del stock. */
function baseQuantityLabel(quantity: number, factor: number): string {
  return formatQty(quantity * factor)
}

function CartUnitPriceInput({
  unitPrice,
  onCommit,
  invalid,
  disabled,
}: {
  unitPrice: number
  onCommit: (value: string) => void
  invalid?: boolean
  disabled?: boolean
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const savedRef = useRef(unitPrice)

  useEffect(() => {
    if (!editing) savedRef.current = unitPrice
  }, [unitPrice, editing])

  const commit = () => {
    const trimmed = draft.trim().replace(',', '.')
    if (trimmed === '') {
      setEditing(false)
      return
    }
    const parsed = Number.parseFloat(trimmed)
    if (Number.isNaN(parsed) || parsed < 0) {
      setEditing(false)
      return
    }
    if (roundSunat(parsed) !== roundSunat(savedRef.current)) {
      onCommit(String(parsed))
    }
    setEditing(false)
  }

  return (
    <input
      type="text"
      inputMode="decimal"
      readOnly={disabled}
      value={editing ? draft : cartPriceInputText(unitPrice)}
      onFocus={() => {
        if (disabled) return
        savedRef.current = unitPrice
        setDraft('')
        setEditing(true)
      }}
      onBlur={commit}
      onChange={(e) => {
        if (disabled) return
        setDraft(e.target.value)
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault()
          e.currentTarget.blur()
        }
        if (e.key === 'Escape') {
          e.preventDefault()
          setDraft('')
          setEditing(false)
          e.currentTarget.blur()
        }
      }}
      className={clsx(
        'h-8 w-[4.75rem] box-border rounded-lg border px-1.5 text-xs font-semibold tabular-nums text-right focus:outline-none focus:ring-1',
        disabled && 'cursor-default bg-stone-50 opacity-70',
        invalid
          ? 'border-red-400 bg-red-50 text-red-700 focus:border-red-500 focus:ring-red-400'
          : 'border-stone-200 text-primary-700 focus:border-primary-500 focus:ring-primary-400',
      )}
      aria-label={disabled ? 'Precio unitario de venta (bloqueado, requiere permiso)' : 'Precio unitario de venta'}
      title={disabled ? 'No tienes permiso para cambiar el precio' : undefined}
      aria-invalid={invalid || undefined}
      aria-readonly={disabled || undefined}
    />
  )
}

/**
 * Cantidad tecleable del POS, para TODAS las unidades: tocar el número permite escribir la
 * cantidad directa (20 unidades sin presionar + veinte veces; 0.750 kg en pesables). La
 * validación de enteros/decimales la decide el caller (por unidad SUNAT, o por
 * SaleUnit.allow_fraction cuando la línea tiene una unidad de venta — Fase 7E).
 */
function CartQtyEditableInput({
  quantity,
  allowDecimals,
  normalize,
  onCommit,
}: {
  quantity: number
  allowDecimals: boolean
  normalize: (qty: number) => number
  onCommit: (qty: number) => void
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const { flashRounded, badge } = useRoundedQuantityBadge()

  const commit = () => {
    const trimmed = draft.trim().replace(',', '.')
    setEditing(false)
    if (trimmed === '') return
    const parsed = Number.parseFloat(trimmed)
    if (!Number.isFinite(parsed) || parsed <= 0) return
    const normalized = normalize(parsed)
    if (!allowDecimals && !Number.isInteger(parsed)) {
      flashRounded(inputRef.current, normalized)
    }
    onCommit(normalized)
  }

  return (
    <>
      <input
        ref={inputRef}
        type="text"
        inputMode={allowDecimals ? 'decimal' : 'numeric'}
        value={editing ? draft : String(quantity)}
        onFocus={() => {
          setDraft('')
          setEditing(true)
        }}
        onBlur={commit}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            e.currentTarget.blur()
          }
          if (e.key === 'Escape') {
            e.preventDefault()
            setDraft('')
            setEditing(false)
            e.currentTarget.blur()
          }
        }}
        className="h-7 w-12 box-border rounded-lg border border-stone-200 px-1 text-center text-xs font-bold tabular-nums focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-400"
        aria-label={allowDecimals ? 'Cantidad (admite decimales)' : 'Cantidad (solo enteros)'}
      />
      {badge}
    </>
  )
}

export function PosCartLineRow({
  line,
  subtotalLabel,
  onQtyChange,
  onQtySet,
  onUnitPriceChange,
  canEditPrice = true,
  stockNote,
}: Props) {
  const manual = isManualCartLine(line)
  const catalog = isCatalogCartLine(line)
  // Unidad efectiva de la línea: los manuales del POS no llevan unidad → discreta (enteros).
  const lineUnit = catalog
    ? normalizeSunatUnit(line.product.unit ?? '', line.product.type ?? 'product')
    : normalizeSunatUnit(line.unit, line.unit?.trim().toUpperCase() === 'ZZ' ? 'service' : 'product')
  // SaleUnit (Fase 7E): si la línea tiene una unidad de venta, allow_fraction decide si la
  // cantidad COMERCIAL admite decimales — ya NO la unidad base del producto. Sin SaleUnit,
  // comportamiento idéntico al de siempre (unitAllowsDecimals sobre la unidad del producto).
  const saleUnit = catalog ? line.sale_unit : undefined
  const qtyAllowsDecimals = saleUnit ? saleUnit.allow_fraction : unitAllowsDecimals(lineUnit)
  const normalizeQty = saleUnit
    ? (q: number) => normalizeSaleUnitQuantity(q, saleUnit.allow_fraction)
    : (q: number) => normalizeQuantityForUnit(q, lineUnit)
  // Cantidad tecleable para TODAS las unidades (escribir 20 directo en vez de 20 taps al +);
  // la validación entero/decimal la hace el propio input según la unidad o la SaleUnit.
  const editableQty = Boolean(onQtySet)
  const thumbUrl = catalog ? getProductImageUrl(line.product.image_url) : null
  const modifierLines = catalog && line.modifiers.length > 0 ? formatModifierLines(line.modifiers) : []
  const itemNote = catalog ? (line.notes ?? '').trim() : ''
  const missingPrice = cartLineHasMissingPrice(line)
  const baseUnitName = catalog ? productUnitFormDisplayName(line.product.unit ?? '') : ''

  return (
    <li
      className={clsx(
        'px-3 py-2.5 border-b last:border-0 space-y-1.5',
        missingPrice || stockNote ? 'border-red-100 bg-red-50/60 rounded-lg' : 'border-gray-50',
      )}
    >
      <div className="flex gap-2.5 items-start">
        <div
          className="w-11 h-11 rounded-lg border border-stone-200 bg-stone-100 overflow-hidden shrink-0 flex items-center justify-center"
          aria-hidden
        >
          {thumbUrl ? (
            <img src={thumbUrl} alt="" className="w-full h-full object-cover" loading="lazy" decoding="async" />
          ) : manual ? (
            <span className="text-[10px] font-bold text-amber-700 uppercase">Man.</span>
          ) : (
            <Package className="w-5 h-5 text-stone-400" />
          )}
        </div>
        <div className="flex-1 min-w-0 flex justify-between items-start gap-2">
          <div className="flex-1 min-w-0">
            <span className="text-gray-800 truncate text-xs font-semibold leading-tight block">
              {manual && <span className="text-amber-700 text-[10px] font-semibold uppercase mr-1">Manual</span>}
              {cartLineLabel(line)}
            </span>
            {manual && (
              <span className="text-[10px] font-medium text-amber-700">{line.code}</span>
            )}
            {saleUnit && (
              <span className="block text-[10px] text-[rgb(var(--p700))] font-semibold leading-snug">
                {saleUnit.name}
              </span>
            )}
            {modifierLines.map((mLine) => (
              <span key={mLine} className="block text-[10px] text-[rgb(var(--p700))] leading-snug">
                {mLine}
              </span>
            ))}
            {itemNote ? (
              <span className="block text-[10px] text-gray-500 italic leading-snug">Nota: {itemNote}</span>
            ) : null}
            {missingPrice && (
              <span className="flex items-center gap-1 text-[10px] font-semibold text-red-600 mt-0.5">
                <AlertTriangle size={11} /> Sin precio de venta configurado
              </span>
            )}
            {stockNote && (
              <span className="flex items-start gap-1 text-[10px] font-semibold text-red-600 mt-0.5">
                <AlertTriangle size={11} className="mt-px shrink-0" /> {stockNote}
              </span>
            )}
            {catalog && line.serials?.length ? (
              <span className="block text-[10px] text-gray-500 font-mono">Serie: {line.serials.join(', ')}</span>
            ) : null}
            <div className="text-[11px] text-stone-400 mt-0.5">
              x{formatQty(line.quantity)}
              {saleUnit?.unit ? ` ${saleUnit.unit}` : ''} · {subtotalLabel}
            </div>
            {saleUnit && saleUnit.conversion_factor !== 1 && (
              <div className="text-[10px] text-stone-500 leading-snug">
                = {baseQuantityLabel(line.quantity, saleUnit.conversion_factor)} {baseUnitName}
              </div>
            )}
          </div>
          <div className="flex flex-col items-end gap-1 shrink-0 self-start">
            <CartUnitPriceInput
              unitPrice={cartLineUnitPrice(line)}
              onCommit={onUnitPriceChange}
              invalid={missingPrice}
              disabled={!canEditPrice}
            />
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onQtyChange(-1)}
                className="w-7 h-7 rounded-lg bg-stone-900 text-white flex items-center justify-center hover:bg-black transition-colors"
                aria-label="Quitar uno"
              >
                <span className="text-sm font-bold leading-none">−</span>
              </button>
              {editableQty ? (
                <CartQtyEditableInput
                  quantity={line.quantity}
                  allowDecimals={qtyAllowsDecimals}
                  normalize={normalizeQty}
                  onCommit={(qty) => onQtySet!(qty)}
                />
              ) : (
                <span className="w-5 text-center text-xs font-bold tabular-nums">{formatQty(line.quantity)}</span>
              )}
              <button
                type="button"
                onClick={() => onQtyChange(1)}
                className="w-7 h-7 rounded-lg bg-green-800 text-white flex items-center justify-center hover:bg-green-900 transition-colors"
                aria-label="Agregar uno"
              >
                <span className="text-sm font-bold leading-none">+</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </li>
  )
}
