import { describe, expect, it } from 'vitest'
import { applyBtCutMode, prepareBluetoothJob } from './btProfile'

const TEXT = [0x1b, 0x40, 65, 10]
const CUT_A = [0x1d, 0x56, 0x41, 0x10]

describe('perfil Bluetooth', () => {
  it('corte estándar no toca nada; completo cambia a GS V 0; ninguno lo quita', () => {
    const d = Uint8Array.from([...TEXT, ...CUT_A])
    expect(applyBtCutMode(d, 'standard')).toBe(d)
    expect(Array.from(applyBtCutMode(d, 'full'))).toEqual([...TEXT, 0x1d, 0x56, 0x00])
    expect(Array.from(applyBtCutMode(d, 'none'))).toEqual(TEXT)
  })

  it('sin corte final no inventa uno', () => {
    const d = Uint8Array.from(TEXT)
    expect(applyBtCutMode(d, 'full')).toBe(d)
    expect(applyBtCutMode(d, 'none')).toBe(d)
  })

  it('por defecto envía los mismos bytes; el modo lento tampoco altera el ticket', () => {
    // Imagen de 576×240 puntos en un solo GS v 0.
    const image = new Uint8Array(8 + 72 * 240 + CUT_A.length)
    image.set([0x1d, 0x76, 0x30, 0, 72, 0, 240, 0])
    image.set(CUT_A, 8 + 72 * 240)

    const normal = prepareBluetoothJob({}, image)
    expect(normal.slow).toBe(false)
    expect(normal.data).toBe(image)

    const slow = prepareBluetoothJob({ btPrintMode: 'slow' }, image)
    expect(slow.slow).toBe(true)
    expect(slow.data).toBe(image)
  })
})
