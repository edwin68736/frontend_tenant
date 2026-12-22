import { describe, expect, it } from 'vitest'
import { applyBtCutMode, prepareBluetoothJob, resolveBtSpeed } from './btProfile'

const TEXT = [0x1b, 0x40, 65, 10]
const CUT_A = [0x1d, 0x56, 0x41, 0x10]

describe('perfil Bluetooth', () => {
  it('auto: lenta en iMin/InnerPrinter, normal en el resto; lo elegido manda', () => {
    expect(resolveBtSpeed({ bluetoothName: 'BluetoothPrinter' })).toBe('slow')
    expect(resolveBtSpeed({ bluetoothName: 'InnerPrinter' })).toBe('slow')
    expect(resolveBtSpeed({ bluetoothName: 'iMin D1' })).toBe('slow')
    expect(resolveBtSpeed({ bluetoothName: 'MTP-II' })).toBe('normal')
    expect(resolveBtSpeed({ btSpeed: 'normal', bluetoothName: 'BluetoothPrinter' })).toBe('normal')
    expect(resolveBtSpeed({ btSpeed: 'veryslow', bluetoothName: 'X' })).toBe('veryslow')
  })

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

  it('el trabajo trae ritmo y espera antes del corte según la velocidad', () => {
    const d = Uint8Array.from([...TEXT, ...CUT_A])
    const slow = prepareBluetoothJob({ bluetoothName: 'BluetoothPrinter' }, d)
    const normal = prepareBluetoothJob({ bluetoothName: 'Otra' }, d)
    expect(slow.bytesPerSecond).toBeLessThan(normal.bytesPerSecond)
    expect(slow.beforeCutDelayMs).toBeGreaterThan(normal.beforeCutDelayMs)
    expect(Array.from(slow.data)).toEqual(Array.from(d))
  })
})
