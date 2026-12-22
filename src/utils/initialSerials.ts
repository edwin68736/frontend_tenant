/** Máximo de series que se pueden cargar de una vez al crear el producto (más unidades: usar una compra). */
export const MAX_INITIAL_SERIALS = 200

/** Ajusta la lista de series a `quantity` casillas: conserva lo ya escrito, agrega vacías o recorta. */
export function resizeSerials(serials: readonly string[] | undefined, quantity: number | undefined): string[] {
  const n = Math.max(0, Math.min(MAX_INITIAL_SERIALS, Math.floor(Number(quantity) || 0)))
  const out = (serials ?? []).slice(0, n)
  while (out.length < n) out.push('')
  return out
}

export type SerialsCheck = {
  ok: boolean
  /** Casillas con algo escrito. */
  filled: number
  /** Posiciones (0-based) de series repetidas (sin distinguir mayúsculas). */
  duplicates: Set<number>
  message: string
}

/** Valida que haya una serie por unidad, ninguna vacía ni repetida. */
export function checkSerials(serials: readonly string[], quantity: number): SerialsCheck {
  const clean = serials.map((s) => s.trim())
  const filled = clean.filter(Boolean).length
  const seen = new Map<string, number>()
  const duplicates = new Set<number>()
  clean.forEach((s, i) => {
    if (!s) return
    const key = s.toUpperCase()
    if (seen.has(key)) {
      duplicates.add(i)
      duplicates.add(seen.get(key) as number)
    } else {
      seen.set(key, i)
    }
  })
  if (quantity <= 0) return { ok: true, filled, duplicates, message: '' }
  if (filled < quantity) {
    return { ok: false, filled, duplicates, message: `Faltan ${quantity - filled} serie(s): debe haber una por unidad` }
  }
  if (duplicates.size > 0) {
    return { ok: false, filled, duplicates, message: 'Hay series repetidas' }
  }
  return { ok: true, filled, duplicates, message: '' }
}

/** Reparte un texto pegado (una serie por línea, o separadas por coma/;/tab) en las casillas a partir de `start`. */
export function distributePasted(current: readonly string[], start: number, pasted: string): string[] {
  const parts = pasted
    .split(/[\r\n,;\t]+/)
    .map((s) => s.trim())
    .filter(Boolean)
  const out = [...current]
  parts.forEach((p, i) => {
    if (start + i < out.length) out[start + i] = p
  })
  return out
}
