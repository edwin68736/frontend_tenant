import { describe, expect, it } from 'vitest'
import type { PrintData } from '@/types/printData'
import { generateReceiptPdf } from '@/utils/receiptPdf'

const data = {
  doc_type: 'BOLETA',
  sunat_code: '03',
  series: 'B001',
  number: 'VISTA',
  issue_date: '03/12/2026',
  currency: 'PEN',
  company: { ruc: '20000000001', business_name: 'EMPRESA DE PRUEBA' },
  client: { doc_type: '0', doc_number: '99999999', business_name: 'Clientes Varios' },
  items: Array.from({ length: 40 }, (_, i) => ({
    quantity: 1,
    unit_price: 10,
    total: 10,
    description: `Producto ${i + 1}`,
    unit: 'NIU',
  })),
  subtotal: 338.98,
  tax_amount: 61.02,
  total: 400,
  payments: [],
  qr_data: '',
  branch: {},
} as unknown as PrintData

async function watermarkCount(format: 'ticket' | 'a4', preview: boolean) {
  const doc = await generateReceiptPdf(data, format, { paperWidthMm: 80, preview })
  // El PDF se genera sin compresión: cada marca aparece como una cadena (Previsualizacion).
  const count = new TextDecoder('latin1').decode(doc.output('arraybuffer')).split('(Previsualizacion)').length - 1
  return { count, pages: doc.getNumberOfPages() }
}

describe('marca de agua de previsualización', () => {
  it('ticket: se repite a lo largo del ticket', async () => {
    expect((await watermarkCount('ticket', true)).count).toBeGreaterThan(1)
  })
  it('ticket emitido (sin preview): no lleva marca', async () => {
    expect((await watermarkCount('ticket', false)).count).toBe(0)
  })
  it('A4: una marca por página (sin cambios); emitido sin marca', async () => {
    const r = await watermarkCount('a4', true)
    expect(r.count).toBe(r.pages)
    expect((await watermarkCount('a4', false)).count).toBe(0)
  })
})
