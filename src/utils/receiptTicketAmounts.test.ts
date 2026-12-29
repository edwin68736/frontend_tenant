import { describe, expect, it } from 'vitest'
import type { PrintData } from '@/types/printData'
import { generateReceiptPdf } from '@/utils/receiptPdf'
import { buildSaleDocumentEscPos } from '@/services/printers.service'

function make(rows: [quantity: number, price: number][]): PrintData {
  const items = rows.map(([quantity, price]) => ({
    quantity,
    unit_price: price,
    total: quantity * price,
    description: 'Producto de prueba',
    unit: 'NIU',
  }))
  const total = items.reduce((s, i) => s + i.total, 0)
  return {
    doc_type: 'BOLETA',
    sunat_code: '03',
    series: 'B001',
    number: 'B001-1',
    issue_date: '03/12/2026',
    currency: 'PEN',
    company: { ruc: '20000000001', business_name: 'EMPRESA DE PRUEBA' },
    client: { doc_type: '0', doc_number: '99999999', business_name: 'Clientes Varios' },
    items,
    subtotal: total / 1.18,
    tax_amount: total - total / 1.18,
    total,
    payments: [],
    qr_data: '',
    branch: {},
  } as unknown as PrintData
}

/** Cadenas tal como quedan dibujadas: un importe partido en dos líneas ya no aparece entero. */
async function pdfStrings(data: PrintData, paperWidthMm: 58 | 80) {
  const doc = await generateReceiptPdf(data, 'ticket', { paperWidthMm })
  const raw = new TextDecoder('latin1').decode(doc.output('arraybuffer'))
  return [...raw.matchAll(/\(((?:\\.|[^\\)])*)\) Tj/g)].map((m) => m[1])
}

const escLines = async (data: PrintData, paperWidthMm: 58 | 80) =>
  new TextDecoder('latin1')
    .decode(await buildSaleDocumentEscPos(data, paperWidthMm))
    .replace(/[^\x20-\x7e\n]/g, '')
    .split('\n')

describe.each([58, 80] as const)('importes con miles en el ticket de %i mm', (paper) => {
  const data = make([
    [1, 1250],
    [10, 1250],
    [1250, 9876.5],
  ])
  const totals = ['1,250.00', '12,500.00', '12,345,625.00']

  it('PDF: cada total del detalle sale entero', async () => {
    const strings = await pdfStrings(data, paper)
    for (const t of totals) expect(strings.some((s) => s.endsWith(t))).toBe(true)
    expect(strings).toContain('1,250 NIU')
  })

  it('ESC/POS: ninguna fila recorta el importe', async () => {
    const lines = await escLines(data, paper)
    for (const t of totals) expect(lines.some((l) => l.endsWith(`S/${t}`))).toBe(true)
  })
})

describe('importes menores a mil', () => {
  it('ESC/POS: siguen en la misma fila que la descripción', async () => {
    const lines = await escLines(make([[2, 25]]), 80)
    expect(lines.some((l) => /^2\s+Producto de prueba\s+S\/25\.00\s+S\/50\.00$/.test(l))).toBe(true)
  })
})
