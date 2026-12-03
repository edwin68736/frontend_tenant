import { describe, expect, it } from 'vitest'
import type { PrintData } from '@/types/printData'
import { generateReceiptPdf } from '@/utils/receiptPdf'
import { buildSaleDocumentEscPos } from '@/services/printers.service'
import { ticketTermsText } from '@/utils/receiptTicketTerms'

const TERMS = 'Garantia de 7 dias. No se aceptan devoluciones.'

function make(opts: { onTicket?: boolean; saleTerms?: boolean }): PrintData {
  return {
    doc_type: 'BOLETA',
    sunat_code: '03',
    series: 'B001',
    number: 'B001-1',
    issue_date: '03/12/2026',
    currency: 'PEN',
    company: { ruc: '20000000001', business_name: 'EMPRESA DE PRUEBA', show_terms_on_ticket: opts.onTicket },
    client: { doc_type: '0', doc_number: '99999999', business_name: 'Clientes Varios' },
    items: [{ quantity: 1, unit_price: 10, total: 10, description: 'Producto', unit: 'NIU' }],
    subtotal: 8.47,
    tax_amount: 1.53,
    total: 10,
    payments: [],
    qr_data: '',
    branch: {},
    fiscal: opts.saleTerms === false ? undefined : { show_terms_conditions: true, terms_text: TERMS },
  } as unknown as PrintData
}

async function pdfText(data: PrintData, format: 'ticket' | 'a4') {
  const doc = await generateReceiptPdf(data, format, { paperWidthMm: 80 })
  return new TextDecoder('latin1').decode(doc.output('arraybuffer'))
}
const escText = async (d: PrintData) => new TextDecoder('latin1').decode(await buildSaleDocumentEscPos(d, 80))

describe('términos y condiciones en el ticket', () => {
  it('ticketTermsText: exige el ajuste del tenant Y la casilla de la venta', () => {
    expect(ticketTermsText(make({}))).toBeNull()
    expect(ticketTermsText(make({ onTicket: true, saleTerms: false }))).toBeNull()
    expect(ticketTermsText(make({ onTicket: true }))).toBe(TERMS)
  })

  it('ticket PDF: sin ajuste no imprime los términos; con ajuste sí', async () => {
    expect(await pdfText(make({}), 'ticket')).not.toContain('Garantia de 7 dias')
    expect(await pdfText(make({ onTicket: true }), 'ticket')).toContain('Garantia de 7 dias')
  })

  it('A4: no depende del ajuste del ticket', async () => {
    expect(await pdfText(make({}), 'a4')).toContain('Garantia de 7 dias')
  })

  it('ESC/POS: sin ajuste no imprime los términos; con ajuste sí', async () => {
    expect(await escText(make({}))).not.toContain('Garantia de 7 dias')
    expect(await escText(make({ onTicket: true }))).toContain('Garantia de 7 dias')
  })
})
