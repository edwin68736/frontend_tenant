import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const platform = { android: false, tauri: false }
const anchor = vi.fn()
const writeDocuments = vi.fn()
const invoke = vi.fn()

vi.mock('@/lib/platform/detect', () => ({
  isCapacitorAndroid: () => platform.android,
  isTauriDesktop: () => platform.tauri,
}))
vi.mock('@/utils/downloadBlob', () => ({
  downloadViaAnchor: (...a: unknown[]) => anchor(...a),
  writeBlobToAndroidDocuments: (...a: unknown[]) => writeDocuments(...a),
}))
vi.mock('@/utils/receiptShare', () => ({ blobToBase64: async () => 'QUJD' }))
vi.mock('@tauri-apps/api/core', () => ({ invoke: (...a: unknown[]) => invoke(...a) }))

import { savePdfAskingWhere } from '@/utils/saveFile'

const blob = new Blob(['x'], { type: 'application/pdf' })
const make = vi.fn(async () => blob)
const w = window as unknown as { showSaveFilePicker?: unknown }

beforeEach(() => {
  Object.assign(platform, { android: false, tauri: false })
  delete w.showSaveFilePicker
  anchor.mockReset()
  writeDocuments.mockReset()
  invoke.mockReset()
  make.mockClear()
})
afterEach(() => {
  delete w.showSaveFilePicker
})

describe('savePdfAskingWhere en el navegador', () => {
  it('pregunta dónde guardar ANTES de generar el PDF y escribe ahí', async () => {
    const order: string[] = []
    const write = vi.fn(async () => {})
    const close = vi.fn(async () => {})
    w.showSaveFilePicker = async (o: { suggestedName: string }) => {
      order.push(`picker:${o.suggestedName}`)
      return { name: 'elegido.pdf', createWritable: async () => ({ write, close }) }
    }
    const result = await savePdfAskingWhere('NV001-1.pdf', async () => {
      order.push('pdf')
      return blob
    })
    expect(order).toEqual(['picker:NV001-1.pdf', 'pdf'])
    expect(write).toHaveBeenCalledWith(blob)
    expect(close).toHaveBeenCalled()
    expect(result).toEqual({ kind: 'picker', fileName: 'elegido.pdf' })
    expect(anchor).not.toHaveBeenCalled()
  })

  it('si el usuario cancela no descarga nada ni genera el PDF', async () => {
    w.showSaveFilePicker = async () => {
      throw new DOMException('cancel', 'AbortError')
    }
    expect(await savePdfAskingWhere('a.pdf', make)).toEqual({ kind: 'cancelled' })
    expect(make).not.toHaveBeenCalled()
    expect(anchor).not.toHaveBeenCalled()
  })

  it('sin «Guardar como» (Firefox, Safari) descarga normal y lo dice', async () => {
    expect(await savePdfAskingWhere('a.pdf', make)).toEqual({ kind: 'downloads', fileName: 'a.pdf' })
    expect(anchor).toHaveBeenCalledWith(blob, 'a.pdf')
  })

  it('si el navegador bloquea el diálogo, descarga normal', async () => {
    w.showSaveFilePicker = async () => {
      throw new DOMException('no', 'SecurityError')
    }
    expect((await savePdfAskingWhere('a.pdf', make)).kind).toBe('downloads')
    expect(anchor).toHaveBeenCalledTimes(1)
  })
})

describe('savePdfAskingWhere en la app de Windows', () => {
  beforeEach(() => {
    platform.tauri = true
  })

  it('usa «Guardar como» nativo y devuelve la ruta', async () => {
    invoke.mockResolvedValue('C:\\Docs\\a.pdf')
    expect(await savePdfAskingWhere('a.pdf', make)).toEqual({ kind: 'desktop', fileName: 'a.pdf', path: 'C:\\Docs\\a.pdf' })
    expect(invoke).toHaveBeenCalledWith('save_file_as', { fileName: 'a.pdf', dataBase64: 'QUJD' })
    expect(anchor).not.toHaveBeenCalled()
  })

  it('cancelar no descarga a escondidas', async () => {
    invoke.mockResolvedValue(null)
    expect(await savePdfAskingWhere('a.pdf', make)).toEqual({ kind: 'cancelled' })
    expect(anchor).not.toHaveBeenCalled()
  })

  it('si el comando falla, cae a la descarga normal', async () => {
    invoke.mockRejectedValue(new Error('boom'))
    expect((await savePdfAskingWhere('a.pdf', make)).kind).toBe('downloads')
    expect(anchor).toHaveBeenCalledTimes(1)
  })
})

describe('savePdfAskingWhere en Android', () => {
  beforeEach(() => {
    platform.android = true
  })

  it('guarda en Documentos y devuelve la ubicación y el archivo para compartirlo', async () => {
    writeDocuments.mockResolvedValue('Documentos/Tukifac/a.pdf')
    expect(await savePdfAskingWhere('a.pdf', make)).toEqual({
      kind: 'android',
      fileName: 'a.pdf',
      blob,
      location: 'Documentos/Tukifac/a.pdf',
    })
  })

  it('si no puede escribir en Documentos, igual deja compartir', async () => {
    writeDocuments.mockRejectedValue(new Error('denied'))
    expect(await savePdfAskingWhere('a.pdf', make)).toEqual({ kind: 'android', fileName: 'a.pdf', blob, location: null })
  })
})
