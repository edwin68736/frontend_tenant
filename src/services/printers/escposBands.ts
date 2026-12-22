/**
 * Parte cada imagen raster ESC/POS (GS v 0) en franjas de pocas filas. Las ticketeras Bluetooth integradas tienen un
 * búfer de entrada chico: una imagen grande (logo, QR) en un solo comando se pierde, sale cortada o hace que el corte
 * final se ejecute antes de terminar de imprimir. En franjas contiguas se imprime igual, pero el búfer nunca se desborda.
 * Todo lo que no sea una imagen raster válida pasa intacto.
 */
export const RASTER_BAND_ROWS = 48

export function splitRasterBands(data: Uint8Array, bandRows: number = RASTER_BAND_ROWS): Uint8Array {
  const n = data.length
  const out: number[] = []
  let changed = false
  let i = 0
  while (i < n) {
    const isHeader =
      i + 8 <= n &&
      data[i] === 0x1d &&
      data[i + 1] === 0x76 &&
      data[i + 2] === 0x30 &&
      (data[i + 3] === 0 || data[i + 3] === 1 || data[i + 3] === 2 || data[i + 3] === 3 || (data[i + 3]! >= 48 && data[i + 3]! <= 51))
    if (isHeader) {
      const m = data[i + 3]!
      const widthBytes = data[i + 4]! | (data[i + 5]! << 8)
      const rows = data[i + 6]! | (data[i + 7]! << 8)
      const payload = widthBytes * rows
      if (widthBytes > 0 && rows > 0 && i + 8 + payload <= n) {
        const start = i + 8
        if (rows <= bandRows) {
          for (let k = i; k < start + payload; k++) out.push(data[k]!)
        } else {
          changed = true
          for (let row = 0; row < rows; row += bandRows) {
            const r = Math.min(bandRows, rows - row)
            out.push(0x1d, 0x76, 0x30, m, widthBytes & 0xff, (widthBytes >> 8) & 0xff, r & 0xff, (r >> 8) & 0xff)
            const from = start + row * widthBytes
            const to = from + r * widthBytes
            for (let k = from; k < to; k++) out.push(data[k]!)
          }
        }
        i = start + payload
        continue
      }
    }
    out.push(data[i]!)
    i++
  }
  return changed ? Uint8Array.from(out) : data
}
