import { splitRasterBands } from './escposBands'

/** Velocidad de envío por Bluetooth. «auto» = lenta en impresoras integradas conocidas (p. ej. iMin), normal en el resto. */
export type BtSpeed = 'auto' | 'normal' | 'slow' | 'veryslow'
/** estándar = el corte que arma la app; completo = GS V 0; ninguno = sin corte (se rasga a mano). */
export type BtCutMode = 'standard' | 'full' | 'none'

type Profile = { bytesPerSecond: number; beforeCutDelayMs: number }

export const BT_SPEED_PROFILES: Record<Exclude<BtSpeed, 'auto'>, Profile> = {
  normal: { bytesPerSecond: 8000, beforeCutDelayMs: 900 },
  slow: { bytesPerSecond: 3000, beforeCutDelayMs: 1500 },
  veryslow: { bytesPerSecond: 1500, beforeCutDelayMs: 2500 },
}

/** Nombres con que Android ve las ticketeras integradas (iMin: «BluetoothPrinter»; Sunmi/otras: «InnerPrinter»). */
const INTEGRATED_NAME = /^\s*(bluetoothprinter|innerprinter|inner printer)\s*$|imin/i

export function resolveBtSpeed(cfg: { btSpeed?: BtSpeed; bluetoothName?: string }): Exclude<BtSpeed, 'auto'> {
  const s = cfg.btSpeed ?? 'auto'
  if (s !== 'auto') return s
  return INTEGRATED_NAME.test(cfg.bluetoothName ?? '') ? 'slow' : 'normal'
}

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

export type BluetoothJob = { data: Uint8Array; bytesPerSecond: number; beforeCutDelayMs: number }

/** Trabajo listo para el plugin: imágenes en franjas, corte según el ajuste y ritmo según la velocidad. */
export function prepareBluetoothJob(
  cfg: { btSpeed?: BtSpeed; btCutMode?: BtCutMode; bluetoothName?: string },
  data: Uint8Array,
): BluetoothJob {
  const profile = BT_SPEED_PROFILES[resolveBtSpeed(cfg)]
  return { data: applyBtCutMode(splitRasterBands(data), cfg.btCutMode), ...profile }
}
