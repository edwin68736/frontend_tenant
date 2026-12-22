import { describe, expect, it } from 'vitest'
import type { PrintData } from '@/types/printData'
import { generateReceiptPdf } from '@/utils/receiptPdf'
import { buildSaleDocumentEscPos } from '@/services/printers.service'

const guia = {
  doc_type: 'GUÍA DE REMISIÓN ELECTRÓNICA REMITENTE',
  sunat_code: '09',
  series: 'T001',
  number: 'T001-00000012',
  issue_date: '22/12/2026',
  currency: 'PEN',
  company: { ruc: '20000000001', business_name: 'EMPRESA DE PRUEBA SAC' },
  client: { doc_type: '6', doc_number: '20111111111', business_name: 'CLIENTE QUE NO DEBE SALIR' },
  items: [
    { quantity: 3, unit_price: 99, total: 297, description: 'CEMENTO SOL BOLSA 42.5KG', unit: 'NIU', code: 'CEM01' },
    { quantity: 10, unit_price: 5, total: 50, description: 'FIERRO CORRUGADO', unit: 'KGM' },
  ],
  subtotal: 100,
  tax_amount: 0,
  total: 347,
  payments: [],
  qr_data: 'https://example.test/qr',
  sunat_hash: 'ABCDEF123456',
  branch: {},
  despatch: {
    destinatario: { doc_type: '6', doc_number: '20222222222', name: 'DESTINATARIO SAC', address: 'AV. LIMA 123' },
    motivo_traslado: 'Venta',
    modalidad: 'Transporte privado',
    fecha_traslado: '23/12/2026',
    peso_total: 120.5,
    und_peso: 'KGM',
    num_bultos: 4,
    partida: { ubigueo: '150101', address: 'ALMACEN CENTRAL' },
    llegada: { ubigueo: '150122', address: 'OBRA MIRAFLORES' },
    vehiculo: { placa: 'ABC-123' },
    choferes: [{ doc_type: '1', doc_number: '44556677', name: 'JUAN PEREZ', licencia: 'Q123' }],
    related_doc_label: 'Factura',
    related_doc_number: 'F001-45',
  },
} as unknown as PrintData

const text = (doc: Awaited<ReturnType<typeof generateReceiptPdf>>) =>
  new TextDecoder('latin1').decode(doc.output('arraybuffer'))

describe('guía de remisión en formato ticket (PDF)', () => {
  for (const paper of [58, 80] as const) {
    it(`${paper} mm: lleva destinatario, envío, transporte e ítems; sin cliente ni precios`, async () => {
      const doc = await generateReceiptPdf(guia, 'ticket', { paperWidthMm: paper })
      expect(doc.getNumberOfPages()).toBe(1)
      const t = text(doc)
      for (const must of ['DESTINATARIO SAC', 'OBRA MIRAFLORES', 'ALMACEN CENTRAL', 'ABC-123', 'JUAN PEREZ', 'CEMENTO SOL', 'F001-45']) {
        expect(t).toContain(must)
      }
      expect(t).not.toContain('CLIENTE QUE NO DEBE SALIR')
      expect(t).not.toContain('P.UNIT')
      expect(t).not.toContain('Tipo Moneda')
    })
  }
})

describe('guía de remisión por ticketera (ESC/POS)', () => {
  it('imprime los datos de traslado y no los de una venta', async () => {
    const bytes = await buildSaleDocumentEscPos(guia, 80)
    const t = new TextDecoder('latin1').decode(bytes)
    for (const must of ['DESTINATARIO', 'OBRA MIRAFLORES', 'ABC-123', 'JUAN PEREZ', 'CEMENTO SOL', 'ABCDEF123456', 'guia de remision']) {
      expect(t).toContain(must)
    }
    expect(t).not.toContain('CLIENTE QUE NO DEBE SALIR')
    expect(t).not.toContain('TOTAL')
    expect(t).not.toContain('Terminos')
  })
})
