import { jsPDF } from 'jspdf'
import { describe, expect, it } from 'vitest'
import { getTipoDocIdentidadShortLabel } from '@/constants/sunat'
import type { PrintData } from '@/types/printData'
import { generateReceiptPdf } from '@/utils/receiptPdf'

const receipt = (design: string, docType: string) =>
  ({
    doc_type: 'BOLETA',
    sunat_code: '03',
    series: 'B001',
    number: '953',
    issue_date: '2026-12-29',
    currency: 'PEN',
    company: { ruc: '20000000001', business_name: 'EMPRESA DE PRUEBA', pdf_a4_design: design },
    client: { doc_type: docType, doc_number: '1234568', business_name: 'Optimus Prime' },
    items: [{ quantity: 1, unit_price: 180, total: 180, description: 'Paneton', unit: 'BX' }],
    subtotal: 162.9,
    tax_amount: 17.1,
    total: 180,
    payments: [],
    qr_data: '',
    branch: {},
  }) as unknown as PrintData

/** Genera el PDF real y devuelve cada texto escrito, con su posición y ancho en mm. */
async function writtenTexts(data: PrintData) {
  const out: { text: string; x: number; y: number; w: number }[] = []
  const api = jsPDF.API as unknown as { events: unknown[] }
  const hook = [
    'initialized',
    function (this: jsPDF) {
      const original = this.text.bind(this)
      this.text = ((text: string | string[], x: number, y: number, ...rest: never[]) => {
        if (typeof text === 'string') out.push({ text, x, y, w: this.getTextWidth(text) })
        return original(text, x, y, ...rest)
      }) as jsPDF['text']
    },
  ]
  api.events.push(hook)
  try {
    await generateReceiptPdf(data, 'a4')
  } finally {
    api.events.splice(api.events.indexOf(hook), 1)
  }
  return out
}

describe('etiqueta del documento del cliente', () => {
  it('carnet de extranjería se abrevia C.E., también con códigos y textos antiguos', () => {
    for (const code of ['4', '11', 'CE', 'CARNET DE EXTRANJERIA', 'Carnet de extranjería']) {
      expect(getTipoDocIdentidadShortLabel(code)).toBe('C.E.')
    }
  })

  // '0' sin documento, 'A' cédula diplomática, el último es un tipo desconocido y largo.
  for (const docType of ['0', '1', '4', '6', '7', 'A', 'DOCUMENTO DE IDENTIDAD EXTRANJERO']) {
    it(`diseño moderno: la etiqueta no se encima con el valor (tipo ${docType})`, async () => {
      const texts = await writtenTexts(receipt('modern', docType))
      const label = getTipoDocIdentidadShortLabel(docType).toUpperCase()
      const l = texts.find((t) => t.text === label)!
      const colon = texts.find((t) => t.text === ':' && t.y === l.y && t.x > l.x)!
      expect(l.x + l.w).toBeLessThanOrEqual(colon.x)
    })
  }
})
