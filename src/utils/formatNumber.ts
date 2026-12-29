/**
 * Única función de formato numérico de Tukifac: coma para los miles y punto para los decimales
 * (1,234,567.89). Todo lo que se MUESTRA (pantallas, gráficos, PDF, tickets) pasa por aquí.
 *
 * No usar para lo que se vuelve a leer como número (payloads a la API o SUNAT, valor de inputs,
 * QR, celdas de Excel/CSV): ahí va el número tal cual, o `grouping: false`.
 *
 * No depende de `toLocaleString`/`Intl`: el resultado es el mismo en cualquier navegador,
 * WebView de Android o Tauri.
 */
export interface NumberFormatOptions {
  /** Decimales mínimos (por defecto 2). */
  decimals?: number
  /** Decimales máximos; los ceros sobrantes por encima de `decimals` se quitan. */
  maxDecimals?: number
  /** `false` para el valor de un input: sin separador de miles. */
  grouping?: boolean
}

export function formatNumber(value: unknown, options: NumberFormatOptions = {}): string {
  const { decimals = 2, grouping = true } = options
  const max = Math.max(decimals, options.maxDecimals ?? decimals)
  const n = Number(value)
  const fixed = (Number.isFinite(n) ? n : 0).toFixed(max)

  let [int, frac = ''] = fixed.replace('-', '').split('.')
  while (frac.length > decimals && frac.endsWith('0')) frac = frac.slice(0, -1)
  if (grouping) int = int.replace(/\B(?=(\d{3})+(?!\d))/g, ',')

  // Sin "-0.00" cuando un negativo se redondea a cero.
  const sign = fixed.startsWith('-') && /[1-9]/.test(fixed) ? '-' : ''
  return `${sign}${int}${frac ? `.${frac}` : ''}`
}

/** Cantidades y stock: sin decimales de relleno (5, 0.25, 1,250.5). */
export function formatQty(value: unknown, maxDecimals = 6): string {
  return formatNumber(value, { decimals: 0, maxDecimals })
}

/** Conteos (registros, documentos, productos): entero con separador de miles. */
export function formatCount(value: unknown): string {
  return formatNumber(value, { decimals: 0 })
}
