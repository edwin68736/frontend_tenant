import { describe, expect, it, vi } from 'vitest'

const sent = vi.hoisted(() => vi.fn(async (..._args: unknown[]) => 'ok'))
vi.mock('./printers/transport', () => ({
  sendEscPosPayload: sent,
  isNativePrintAvailable: () => true,
  connectionForTauriTest: () => 'network',
}))

import { printRawEscPos } from './printers.service'

describe('printRawEscPos', () => {
  it('conserva el tipo de impresión y el corte elegidos en la impresora', async () => {
    await printRawEscPos({
      connection: 'bluetooth',
      bluetoothMac: '00:11:22:33:44:55',
      btPrintMode: 'slow',
      btCutMode: 'none',
      data: new Uint8Array([0x1b, 0x40]),
    })
    expect(sent.mock.calls[0]![0]).toMatchObject({ btPrintMode: 'slow', btCutMode: 'none' })
  })
})
