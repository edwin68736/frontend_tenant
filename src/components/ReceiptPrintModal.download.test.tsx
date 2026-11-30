import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const save = vi.fn()
const shareFile = vi.fn()
const toastError = vi.fn()
const toBlob = vi.fn(async (_d: unknown, format: string) => new Blob([format]))

vi.mock('@/services/printers.service', () => ({
  isNativePrintAvailable: () => false,
  isAutoPrintEnabled: () => false,
  getConfiguredPrinter: () => null,
  openCashDrawer: vi.fn(),
  printDocumentAuto: vi.fn(),
}))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ hasPermission: () => false }) }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: (m: string) => toastError(m) } }))
vi.mock('@/components/ui/PortalModal', () => ({ PortalModal: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }))
vi.mock('@/components/PdfBlobViewer', () => ({ PdfBlobViewer: () => null }))
vi.mock('@/components/ReceiptEmailModal', () => ({ ReceiptEmailModal: () => null }))
vi.mock('@/utils/receiptPdf', () => ({
  printDataToPdfBlob: (d: unknown, f: string) => toBlob(d, f),
  receiptPdfFileName: () => 'NV001-00000001.pdf',
  printReceiptPdf: vi.fn(),
}))
vi.mock('@/utils/receiptShare', () => ({ shareReceiptPdf: vi.fn(), shareBlobFile: (...a: unknown[]) => shareFile(...a) }))
vi.mock('@/utils/receiptPng', () => ({ shareReceiptPngViaWhatsApp: vi.fn() }))
vi.mock('@/utils/receiptTicketPrint', () => ({ printTicketPreferDirect: vi.fn() }))
vi.mock('@/utils/saveFile', () => ({ savePdfAskingWhere: (...a: unknown[]) => save(...a) }))

import { ReceiptPrintModal } from '@/components/ReceiptPrintModal'

const data = { number: 'NV001-1', total: 10, currency: 'PEN', payments: [] } as never
const show = () => render(<ReceiptPrintModal open onClose={() => {}} printData={data} saleId={1} />)
const click = (name: string) => fireEvent.click(screen.getByRole(name.startsWith('Descargar PDF') ? 'menuitem' : 'button', { name }))

beforeEach(() => {
  URL.createObjectURL = () => 'blob:x'
  URL.revokeObjectURL = () => {}
  save.mockReset()
  shareFile.mockReset()
  toastError.mockReset()
  toBlob.mockClear()
})
afterEach(cleanup)

describe('«Descargar» en el recibo de venta', () => {
  it('hay un solo botón y el formato se elige después', () => {
    show()
    expect(screen.queryByRole('menuitem', { name: 'Descargar PDF Ticket' })).toBeNull()
    click('Descargar')
    expect(screen.getByRole('menuitem', { name: 'Descargar PDF Ticket' })).toBeTruthy()
    expect(screen.getByRole('menuitem', { name: 'Descargar PDF A4' })).toBeTruthy()
    expect(save).not.toHaveBeenCalled()
  })

  it('el menú se cierra al tocar fuera o con Escape', () => {
    show()
    click('Descargar')
    fireEvent.pointerDown(document.body)
    expect(screen.queryByRole('menu')).toBeNull()
    click('Descargar')
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it.each([
    ['Ticket', 'ticket'],
    ['A4', 'a4'],
  ])('%s genera el PDF de ese formato y dice dónde quedó', async (label, format) => {
    save.mockImplementation(async (_name: string, make: () => Promise<Blob>) => {
      await make()
      return { kind: 'desktop', fileName: 'NV001-00000001.pdf', path: 'C:\\Docs\\NV001-00000001.pdf' }
    })
    show()
    await waitFor(() => expect(toBlob).toHaveBeenCalled())
    toBlob.mockClear()
    click('Descargar')
    click(`Descargar PDF ${label}`)
    expect(await screen.findByText('Guardado en C:\\Docs\\NV001-00000001.pdf')).toBeTruthy()
    expect(save.mock.calls[0][0]).toBe('NV001-00000001.pdf')
    expect(toBlob.mock.calls.some((c) => c[1] === format)).toBe(true)
    expect(screen.getByRole('button', { name: 'Mostrar en carpeta' })).toBeTruthy()
  })

  it('si el usuario cancela no muestra aviso', async () => {
    save.mockResolvedValue({ kind: 'cancelled' })
    show()
    click('Descargar')
    click('Descargar PDF A4')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Descargar' })).toHaveProperty('disabled', false))
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('en Android ofrece compartir, y cerrar el selector no es un error', async () => {
    const blob = new Blob(['x'])
    save.mockResolvedValue({ kind: 'android', fileName: 'a.pdf', location: 'Documentos/Tukifac/a.pdf', blob })
    shareFile.mockRejectedValue(new Error('Share canceled'))
    show()
    click('Descargar')
    click('Descargar PDF Ticket')
    expect(await screen.findByText('Guardado en Documentos/Tukifac/a.pdf')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Compartir' }))
    await waitFor(() => expect(shareFile).toHaveBeenCalledWith(blob, 'a.pdf', expect.objectContaining({ mimeType: 'application/pdf' })))
    expect(toastError).not.toHaveBeenCalled()
  })
})
