import { describe, expect, it } from 'vitest'
import { RASTER_BAND_ROWS, splitRasterBands } from './escposBands'

function raster(widthBytes: number, rows: number, fill = 0xaa): number[] {
  return [0x1d, 0x76, 0x30, 0, widthBytes & 0xff, widthBytes >> 8, rows & 0xff, rows >> 8, ...new Array(widthBytes * rows).fill(fill)]
}

describe('splitRasterBands', () => {
  it('sin imágenes devuelve el mismo arreglo', () => {
    const d = Uint8Array.from([0x1b, 0x40, 65, 66, 10, 0x1d, 0x56, 0x41, 0x10])
    expect(splitRasterBands(d)).toBe(d)
  })

  it('imagen chica queda igual', () => {
    const d = Uint8Array.from([0x1b, 0x40, ...raster(8, RASTER_BAND_ROWS), 10])
    expect(splitRasterBands(d)).toBe(d)
  })

  it('imagen grande se parte en franjas con cabeceras válidas y los mismos datos, y el resto no cambia', () => {
    const rows = 130
    const d = Uint8Array.from([0x1b, 0x40, ...raster(10, rows), 65, 10, 0x1d, 0x56, 0x41, 0x10])
    const o = splitRasterBands(d, 48)
    // 130 filas = 48 + 48 + 34
    let i = 2
    expect(Array.from(o.slice(0, 2))).toEqual([0x1b, 0x40])
    const got: number[] = []
    for (const r of [48, 48, 34]) {
      expect(Array.from(o.slice(i, i + 8))).toEqual([0x1d, 0x76, 0x30, 0, 10, 0, r, 0])
      i += 8
      got.push(r)
      expect(o.slice(i, i + 10 * r).every((b) => b === 0xaa)).toBe(true)
      i += 10 * r
    }
    expect(got.reduce((a, b) => a + b)).toBe(rows)
    expect(Array.from(o.slice(i))).toEqual([65, 10, 0x1d, 0x56, 0x41, 0x10])
  })

  it('una cabecera falsa o truncada no se toca', () => {
    const d = Uint8Array.from([0x1d, 0x76, 0x30, 0, 10, 0, 200, 0, 1, 2, 3])
    expect(splitRasterBands(d, 48)).toBe(d)
  })
})
