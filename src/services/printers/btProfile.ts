
/** normal = el ticket completo de una vez (rápido). slow = para impresoras integradas que cortan antes de imprimir. */
export type BtPrintMode = 'normal' | 'slow'
/** estándar = el corte que arma la app; completo = GS V 0; ninguno = sin corte (se rasga a mano). */
export type BtCutMode = 'standard' | 'full' | 'none'

/** Corte final de un trabajo ESC/POS: GS V A|B n (4 bytes) o GS V m (3 bytes). Devuelve su longitud (0 = no hay). */
function trailingCutLength(d: Uint8Array): number {
  const n = d.length
  if (n >= 4 && d[n - 4] === 0x1d && d[n - 3] === 0x56 && (d[n - 2] === 0x41 || d[n - 2] === 0x42)) return 4
  if (n >= 3 && d[n - 3] === 0x1d && d[n - 2] === 0x56) return 3
  return 0
}

export function applyBtCutMode(data: Uint8Array, mode: BtCutMode | undefined): Uint8Array {
  if (!mode || mode === 'standard') return data
  const cut = trailingCutLength(data)
  if (cut === 0) return data
  const body = data.subarray(0, data.length - cut)
  if (mode === 'none') return body
  const out = new Uint8Array(body.length + 3)
  out.set(body)
  out.set([0x1d, 0x56, 0x00], body.length) // corte completo
  return out
}

export type BluetoothJob = { data: Uint8Array; slow: boolean }

/**
 * Trabajo listo para el plugin. En los dos modos salen los mismos bytes (salvo el corte elegido); en modo lento el
 * plugin manda el corte aparte, tras una espera.
 */
export function prepareBluetoothJob(
  cfg: { btPrintMode?: BtPrintMode; btCutMode?: BtCutMode },
  data: Uint8Array,
): BluetoothJob {
  const slow = cfg.btPrintMode === 'slow'
  const out = applyBtCutMode(data, cfg.btCutMode)
  return { data: out, slow }
}
