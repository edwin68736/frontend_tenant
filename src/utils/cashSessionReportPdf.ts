import { jsPDF } from 'jspdf'
import type { CashSessionReport, IncomeDetailRow } from '@/services/cashbank.service'
import { formatPaymentMethodLabel, isDetractionPaymentMethod } from '@/utils/paymentMethodLabel'
import { DETRACCION_PAYMENT_METHOD_NAME } from '@/utils/fiscalDetraction'
import { downloadJsPdf } from '@/utils/downloadBlob'
import { formatNumber, formatCount } from '@/utils/formatNumber'

const PAGE_W = 210
const MARGIN = 12
const INNER_W = PAGE_W - MARGIN * 2
const PAGE_BOTTOM = 272
const FOOTER_Y = 287

// expenseTypeLabel etiqueta legible para expense_detail.type — mismo mapeo que
// CashReportsPage.tsx (pantalla), para que el PDF muestre "Pago a proveedor" y no el código
// crudo "pago_proveedor". Un tipo desconocido muestra el texto crudo (nunca una etiqueta
// incorrecta como "Egreso manual").
function expenseTypeLabel(type: string): string {
  switch (type) {
    case 'compra':
      return 'Compra'
    case 'gasto':
      return 'Gasto'
    case 'egreso_manual':
      return 'Egreso manual'
    case 'pago_proveedor':
      return 'Pago a proveedor'
    default:
      return type || 'Egreso'
  }
}

const C_HEADER = [30, 41, 59] as const
const C_HEADER_TEXT = [255, 255, 255] as const
const C_MUTED = [100, 116, 139] as const
const C_TEXT = [15, 23, 42] as const
const C_BORDER = [226, 232, 240] as const
const C_ROW_ALT = [248, 250, 252] as const
const C_ACCENT = [22, 101, 52] as const

function money(n: number): string {
  return `S/ ${formatNumber(n)}`
}

function fmtDate(d: string | undefined): string {
  if (!d) return '—'
  try {
    return new Date(d).toLocaleString()
  } catch {
    return d
  }
}

export const SESSION_NOTES_CLOSING_MARKER = '\n\n[Notas de cierre]\n'

export function parseSessionNotesBlock(raw?: string | null): { opening: string; closing: string } {
  const t = (raw ?? '').trim()
  if (!t) return { opening: '', closing: '' }
  const i = t.indexOf(SESSION_NOTES_CLOSING_MARKER)
  if (i === -1) return { opening: t, closing: '' }
  return {
    opening: t.slice(0, i).trim(),
    closing: t.slice(i + SESSION_NOTES_CLOSING_MARKER.length).trim(),
  }
}

function ensureSpace(doc: jsPDF, y: { v: number }, h: number) {
  if (y.v + h > PAGE_BOTTOM) {
    doc.addPage()
    y.v = MARGIN
  }
}

function drawFooterOnAllPages(doc: jsPDF) {
  const n = doc.getNumberOfPages()
  for (let i = 1; i <= n; i++) {
    doc.setPage(i)
    doc.setDrawColor(...C_BORDER)
    doc.setLineWidth(0.3)
    doc.line(MARGIN, FOOTER_Y - 4, PAGE_W - MARGIN, FOOTER_Y - 4)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(7.5)
    doc.setTextColor(...C_MUTED)
    doc.text(`Tukifac · Página ${i} de ${n}`, PAGE_W / 2, FOOTER_Y, { align: 'center' })
    doc.setTextColor(0, 0, 0)
  }
}

function drawSectionTitle(doc: jsPDF, y: { v: number }, title: string) {
  ensureSpace(doc, y, 10)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(10.5)
  doc.setTextColor(...C_TEXT)
  doc.text(title, MARGIN, y.v)
  y.v += 2
  doc.setDrawColor(...C_ACCENT)
  doc.setLineWidth(0.6)
  doc.line(MARGIN, y.v, MARGIN + 42, y.v)
  doc.setDrawColor(...C_BORDER)
  y.v += 5
}

function drawDataTable(
  doc: jsPDF,
  y: { v: number },
  headers: string[],
  rows: string[][],
  colWidths: number[],
) {
  const x0 = MARGIN
  const totalW = colWidths.reduce((a, b) => a + b, 0)
  const headerH = 7
  const rowH = 6.2

  ensureSpace(doc, y, headerH + 2)
  doc.setFillColor(241, 245, 249)
  doc.rect(x0, y.v - 4.5, totalW, headerH, 'F')
  doc.setDrawColor(...C_BORDER)
  doc.setLineWidth(0.2)
  doc.rect(x0, y.v - 4.5, totalW, headerH)

  let x = x0
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(7.2)
  doc.setTextColor(51, 65, 85)
  headers.forEach((h, i) => {
    doc.text(h, x + 1.8, y.v + 0.5)
    if (i < headers.length - 1) {
      doc.line(x + colWidths[i], y.v - 4.5, x + colWidths[i], y.v + headerH - 4.5)
    }
    x += colWidths[i]
  })
  y.v += headerH

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(7)
  for (let r = 0; r < rows.length; r++) {
    ensureSpace(doc, y, rowH + 1)
    if (r % 2 === 1) {
      doc.setFillColor(...C_ROW_ALT)
      doc.rect(x0, y.v - 4.2, totalW, rowH, 'F')
    }
    x = x0
    rows[r].forEach((cell, i) => {
      const w = colWidths[i] - 3
      const isLast = i === headers.length - 1
      doc.setTextColor(...C_TEXT)
      const lines = doc.splitTextToSize(String(cell ?? ''), w)
      const line = lines.length > 1 ? `${lines[0]}…` : lines[0] || '—'
      if (isLast) {
        doc.text(line, x + colWidths[i] - 1.5, y.v, { align: 'right', maxWidth: w })
      } else {
        doc.text(line, x + 1.5, y.v)
      }
      if (i < headers.length - 1) {
        doc.setDrawColor(236, 240, 245)
        doc.line(x + colWidths[i], y.v - 4.2, x + colWidths[i], y.v + rowH - 4.2)
      }
      x += colWidths[i]
    })
    doc.setDrawColor(...C_BORDER)
    doc.line(x0, y.v + rowH - 4.2, x0 + totalW, y.v + rowH - 4.2)
    y.v += rowH
  }
  y.v += 4
}

function drawKeyValueGrid(doc: jsPDF, y: { v: number }, pairs: { k: string; v: string }[]) {
  const colW = INNER_W / 2 - 2
  const lineH = 5.5
  for (let i = 0; i < pairs.length; i += 2) {
    ensureSpace(doc, y, lineH + 1)
    const left = pairs[i]
    const right = pairs[i + 1]
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8)
    doc.setTextColor(...C_MUTED)
    doc.text(left.k, MARGIN, y.v)
    if (right) doc.text(right.k, MARGIN + INNER_W / 2 + 2, y.v)
    doc.setFont('helvetica', 'bold')
    doc.setTextColor(...C_TEXT)
    doc.setFontSize(8.5)
    const vLines = doc.splitTextToSize(left.v, colW)
    doc.text(vLines[0] ?? '—', MARGIN, y.v + 4)
    if (right) {
      const v2 = doc.splitTextToSize(right.v, colW)
      doc.text(v2[0] ?? '—', MARGIN + INNER_W / 2 + 2, y.v + 4)
    }
    y.v += lineH + 5
  }
}

function drawSummaryBoxes(
  doc: jsPDF,
  y: { v: number },
  items: { label: string; value: string; tone?: 'default' | 'green' | 'red' | 'strong' }[],
) {
  const gap = 3
  const n = items.length
  const boxW = (INNER_W - gap * (n - 1)) / n
  const boxH = 20
  ensureSpace(doc, y, boxH + 4)
  let bx = MARGIN
  for (const it of items) {
    doc.setDrawColor(...C_BORDER)
    doc.setFillColor(249, 250, 251)
    doc.roundedRect(bx, y.v, boxW, boxH, 1.2, 1.2, 'FD')
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(7.5)
    doc.setTextColor(...C_MUTED)
    doc.text(it.label, bx + 2.5, y.v + 6)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(it.tone === 'strong' ? 11 : 10)
    if (it.tone === 'green') doc.setTextColor(21, 128, 61)
    else if (it.tone === 'red') doc.setTextColor(185, 28, 28)
    else doc.setTextColor(...C_TEXT)
    doc.text(it.value, bx + 2.5, y.v + 15)
    doc.setTextColor(0, 0, 0)
    bx += boxW + gap
  }
  y.v += boxH + 6
}

function mapIncomeRows(rows: IncomeDetailRow[]): string[][] {
  return (rows ?? []).map(r => [
    fmtDate(r.date),
    r.doc_number || '—',
    r.reference || '—',
    formatPaymentMethodLabel(r.payment_method),
    money(r.amount),
  ])
}

export function generateCashSessionReportPdf(report: CashSessionReport, opts?: { companyName?: string }): jsPDF {
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' })
  const y = { v: MARGIN }

  doc.setFillColor(...C_HEADER)
  doc.rect(0, 0, PAGE_W, 30, 'F')
  doc.setTextColor(...C_HEADER_TEXT)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(15)
  doc.text('REPORTE DE CAJA — RESUMEN DE SESIÓN', MARGIN, 14)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9.5)
  doc.text(opts?.companyName?.trim() || 'Resumen de sesión', MARGIN, 21)
  doc.setFontSize(8)
  doc.setTextColor(203, 213, 225)
  doc.text(`Generado: ${new Date().toLocaleString()}`, MARGIN, 27)
  doc.setTextColor(0, 0, 0)
  y.v = 36

  const s = report.session
  const spotTotal = report.detraction?.total_spot ?? report.totals.total_detraccion_spot ?? 0
  const directSalesTotal = report.totals.total_sales_direct ?? report.totals.total_sales ?? 0
  const commercialTotal = report.totals.total_sales_commercial ?? directSalesTotal + spotTotal
  // "cobro_cxc" (cobro de una venta a crédito registrada en OTRA sesión) es tan "cobrado
  // directo" como una "venta" al contado — mismo criterio que ya usa CashReportsPage.tsx y
  // CashSessionDetailPage.tsx en pantalla. Antes solo se incluía "venta": una sesión con cobros
  // CxC mostraba menos filas y un total distinto aquí que en pantalla.
  const directIncomeRows = (report.income_detail ?? []).filter(
    row => (row.type === 'venta' || row.type === 'cobro_cxc') && !isDetractionPaymentMethod(row.payment_method),
  )

  drawSectionTitle(doc, y, 'Datos de la sesión')
  drawKeyValueGrid(doc, y, [
    { k: 'Sucursal', v: s.branch_name || '—' },
    { k: 'Nº sesión', v: String(s.id) },
    { k: 'Responsable apertura', v: s.opened_by_user_name || '—' },
    { k: 'Estado', v: s.status === 'open' ? 'Abierta' : 'Cerrada' },
    { k: 'Apertura', v: fmtDate(s.opened_at) },
    { k: 'Cierre', v: s.closed_at ? fmtDate(s.closed_at) : '—' },
    { k: 'Monto inicial', v: money(s.opening_balance) },
  ])

  const { opening, closing } = parseSessionNotesBlock(s.notes)
  if (opening || closing) {
    drawSectionTitle(doc, y, 'Notas')
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8.5)
    doc.setTextColor(...C_TEXT)
    if (opening) {
      ensureSpace(doc, y, 12)
      doc.setFont('helvetica', 'bold')
      doc.setFontSize(8)
      doc.setTextColor(...C_MUTED)
      doc.text('Apertura', MARGIN, y.v)
      y.v += 4
      doc.setFont('helvetica', 'normal')
      doc.setTextColor(...C_TEXT)
      for (const ln of doc.splitTextToSize(opening, INNER_W)) {
        ensureSpace(doc, y, 5)
        doc.text(ln, MARGIN, y.v)
        y.v += 4.5
      }
      y.v += 2
    }
    if (closing) {
      ensureSpace(doc, y, 12)
      doc.setFont('helvetica', 'bold')
      doc.setFontSize(8)
      doc.setTextColor(...C_MUTED)
      doc.text('Cierre', MARGIN, y.v)
      y.v += 4
      doc.setFont('helvetica', 'normal')
      doc.setTextColor(...C_TEXT)
      for (const ln of doc.splitTextToSize(closing, INNER_W)) {
        ensureSpace(doc, y, 5)
        doc.text(ln, MARGIN, y.v)
        y.v += 4.5
      }
      y.v += 2
    }
  }

  // Con documentos en dólares, ingresos/egresos/saldo van EN SOLES (cada US$ al TC de su documento) y se detalla por moneda.
  const fx = report.currency?.has_foreign ? report.currency : null
  drawSectionTitle(doc, y, 'Totales generales')
  drawSummaryBoxes(doc, y, [
    { label: 'Cobrado directo', value: money(directSalesTotal), tone: 'green' },
    { label: DETRACCION_PAYMENT_METHOD_NAME, value: money(spotTotal) },
    { label: 'Total comercial', value: money(commercialTotal), tone: 'strong' },
    { label: fx ? 'Ingresos caja (S/)' : 'Total ingresos caja', value: money(fx ? fx.cash_income_pen : report.totals.total_income), tone: 'green' },
    { label: fx ? 'Egresos (S/)' : 'Total egresos', value: money(fx ? fx.cash_expense_pen : report.totals.total_expense), tone: 'red' },
    { label: fx ? 'Saldo final (S/)' : 'Saldo final', value: money(fx ? fx.physical_balance_pen : report.totals.final_balance), tone: 'strong' },
  ])

  if (fx) {
    drawSectionTitle(doc, y, 'Documentos en dólares — resumen en soles')
    ensureSpace(doc, y, 10)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(7.5)
    doc.setTextColor(...C_MUTED)
    doc.text('Cada documento en dólares entra a los saldos con su equivalente en soles al tipo de cambio con el que se registró.', MARGIN, y.v)
    y.v += 5
    const sym = (c: string) => (c === 'USD' ? 'US$' : 'S/')
    const amt = (n: number, c: string) => `${sym(c)} ${formatNumber(n)}`
    const rows = (fx.by_currency ?? []).map((r) => [
      r.currency,
      amt(r.sum_income, r.currency),
      amt(r.sum_expense, r.currency),
      amt(r.net_movement, r.currency),
      money(r.net_pen),
    ])
    rows.push(['TOTAL NETO EN SOLES', '', '', '', money(fx.total_income_pen - fx.total_expense_pen)])
    drawDataTable(doc, y, ['Moneda', 'Ingresos', 'Egresos', 'Neto (original)', 'Equivalente S/'], rows, [46, 34, 34, 36, 36])
    ensureSpace(doc, y, 8)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(8)
    doc.setTextColor(...C_TEXT)
    doc.text(`Efectivo esperado para el arqueo (en soles): ${money(fx.physical_balance_pen)}`, MARGIN, y.v)
    y.v += 5
    if (fx.rate_estimated_count > 0 || fx.rate_missing_count > 0) {
      doc.setFont('helvetica', 'normal')
      doc.setFontSize(7.2)
      doc.setTextColor(...C_MUTED)
      const note = [
        fx.rate_estimated_count > 0 ? `${formatCount(fx.rate_estimated_count)} movimiento(s) con TC del día de emisión (el documento no guardó TC).` : '',
        fx.rate_missing_count > 0 ? `${formatCount(fx.rate_missing_count)} sin ningún TC: no incluidos en los totales en soles.` : '',
      ].filter(Boolean).join(' ')
      for (const ln of doc.splitTextToSize(note, INNER_W)) {
        ensureSpace(doc, y, 5)
        doc.text(ln, MARGIN, y.v)
        y.v += 4
      }
    }
    y.v += 4
  }

  if (spotTotal > 0) {
    drawSectionTitle(doc, y, `${DETRACCION_PAYMENT_METHOD_NAME} — trazabilidad`)
    ensureSpace(doc, y, 8)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(7.5)
    doc.setTextColor(...C_MUTED)
    doc.text('Montos de detracción registrados en ventas 1001. No entran al arqueo de caja.', MARGIN, y.v)
    y.v += 5
    const detRows = (report.detraction?.sales ?? []).map(r => [
      fmtDate(r.date),
      r.doc_number || '—',
      money(r.amount),
    ])
    if (detRows.length === 0) {
      doc.text('Sin registros de detracción.', MARGIN, y.v)
      y.v += 8
    } else {
      drawDataTable(doc, y, ['Fecha', 'Factura', 'Monto'], detRows, [58, 78, 38])
    }
  }

  const creditGeneratedTotal = report.credit_generated?.total ?? 0
  if (creditGeneratedTotal > 0) {
    drawSectionTitle(doc, y, 'Crédito generado (CxC)')
    ensureSpace(doc, y, 8)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(7.5)
    doc.setTextColor(...C_MUTED)
    doc.text('Ventas a crédito registradas en esta sesión, sin cobrar. No entran al arqueo de caja.', MARGIN, y.v)
    y.v += 5
    const creditRows = (report.credit_generated?.sales ?? []).map(r => [
      fmtDate(r.date),
      r.doc_number || '—',
      money(r.amount),
    ])
    if (creditRows.length === 0) {
      doc.text('Sin ventas a crédito registradas.', MARGIN, y.v)
      y.v += 8
    } else {
      drawDataTable(doc, y, ['Fecha', 'Comprobante', 'Monto'], creditRows, [58, 78, 38])
    }
  }

  const payableGeneratedTotal = report.payable_generated?.total ?? 0
  if (payableGeneratedTotal > 0) {
    drawSectionTitle(doc, y, 'Cuenta por pagar generada (CxP)')
    ensureSpace(doc, y, 8)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(7.5)
    doc.setTextColor(...C_MUTED)
    doc.text('Compras a crédito registradas en esta sesión, sin pagar al proveedor. No entran al arqueo de caja.', MARGIN, y.v)
    y.v += 5
    const payableRows = (report.payable_generated?.purchases ?? []).map(r => [
      fmtDate(r.date),
      r.doc_number || '—',
      money(r.amount),
    ])
    if (payableRows.length === 0) {
      doc.text('Sin compras a crédito registradas.', MARGIN, y.v)
      y.v += 8
    } else {
      drawDataTable(doc, y, ['Fecha', 'Comprobante', 'Monto'], payableRows, [58, 78, 38])
    }
  }

  // report.cash_physical ya trae ingresos/egresos/saldo físico calculados por el backend
  // (GetSessionReport) — el mismo número que usa el cierre/arqueo real y que ya muestra
  // CashSessionDetailPage.tsx en pantalla. Antes este bloque los recalculaba aquí mismo a partir
  // de directIncomeRows/expense_detail/manual_income, y ese recálculo nunca sumaba el saldo de
  // apertura (physical_balance = opening_balance + total_income - total_expense): el PDF mostraba
  // un "Saldo efectivo" distinto al de la pantalla en cualquier sesión con apertura != 0 (p. ej.
  // sesión #10: PDF mostraba S/65.00 — solo ingresos-egresos — mientras pantalla/backend
  // mostraban S/115.00, con S/50 de apertura). cashReportExcel.ts nunca tuvo este bug: ya usaba
  // cash.physical_balance directo.
  const ingEfe = report.cash_physical?.total_income ?? 0
  const egreEfe = report.cash_physical?.total_expense ?? 0
  const saldoEfe = report.cash_physical?.physical_balance ?? ingEfe - egreEfe
  const ingEfeShown = report.currency?.has_foreign ? report.currency.cash_income_pen : ingEfe
  const egreEfeShown = report.currency?.has_foreign ? report.currency.cash_expense_pen : egreEfe
  const saldoEfeShown = report.currency?.has_foreign ? report.currency.physical_balance_pen : saldoEfe

  drawSectionTitle(doc, y, 'Efectivo en caja (para arqueo)')
  ensureSpace(doc, y, 8)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(7.5)
  doc.setTextColor(...C_MUTED)
  doc.text('Solo pagos directos en efectivo; excluye SPOT, Yape, Plin y bancos.', MARGIN, y.v)
  y.v += 5
  drawSummaryBoxes(doc, y, [
    { label: 'Ingresos efectivo', value: money(ingEfeShown), tone: 'green' },
    { label: 'Egresos efectivo', value: money(egreEfeShown), tone: 'red' },
    { label: report.currency?.has_foreign ? 'Saldo efectivo (S/)' : 'Saldo efectivo', value: money(saldoEfeShown), tone: 'strong' },
  ])

  drawSectionTitle(doc, y, 'Totales por método de pago')
  const methodSections = [
    { title: 'Ventas', rows: report.totals_by_method.sales ?? [] },
    { title: 'Compras', rows: report.totals_by_method.purchases ?? [] },
    { title: 'Movimientos de caja', rows: report.totals_by_method.movements ?? [] },
  ]
  for (const sec of methodSections) {
    ensureSpace(doc, y, 8)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(8)
    // C_TEXT (oscuro), no C_MUTED: un subtítulo en negrita con el gris apagado de las etiquetas
    // pequeñas ("Cobrado directo", etc.) se leía casi invisible — ese gris está pensado para ir
    // junto a un valor oscuro más grande, no solo.
    doc.setTextColor(...C_TEXT)
    doc.text(sec.title, MARGIN, y.v)
    y.v += 4
    if (sec.rows.length === 0) {
      doc.setFont('helvetica', 'normal')
      doc.setTextColor(...C_MUTED)
      doc.text('Sin datos', MARGIN, y.v)
      doc.setTextColor(...C_TEXT)
      y.v += 6
    } else {
      drawDataTable(
        doc,
        y,
        ['Método', 'Monto'],
        sec.rows.map(x => [formatPaymentMethodLabel(x.method), money(x.total)]),
        [120, 54],
      )
    }
  }

  const cash = report.cash_physical
  const electronic = report.electronic
  const incomeCols = [38, 28, 58, 28, 26]
  const incomeHeaders = ['Fecha / hora', 'Documento', 'Referencia', 'Método', 'Monto']

  drawSectionTitle(doc, y, 'Detalle de ingresos (cobro directo)')
  const directRows = mapIncomeRows(directIncomeRows)
  if (directRows.length === 0) {
    ensureSpace(doc, y, 6)
    doc.setFontSize(8.5)
    doc.setTextColor(...C_MUTED)
    doc.text('Sin ingresos de cobro directo.', MARGIN, y.v)
    y.v += 8
  } else {
    drawDataTable(doc, y, incomeHeaders, directRows, incomeCols)
  }

  drawSectionTitle(doc, y, 'Ventas en efectivo (caja física)')
  const cashSalesRows = mapIncomeRows(cash?.cash_sales ?? [])
  if (cashSalesRows.length === 0) {
    ensureSpace(doc, y, 6)
    doc.setTextColor(...C_MUTED)
    doc.text('Sin ventas en efectivo en esta sesión.', MARGIN, y.v)
    y.v += 8
  } else {
    drawDataTable(doc, y, incomeHeaders, cashSalesRows, incomeCols)
  }

  drawSectionTitle(doc, y, 'Ventas por medios electrónicos')
  const electronicSalesRows = mapIncomeRows(electronic?.sales ?? [])
  if (electronicSalesRows.length === 0) {
    ensureSpace(doc, y, 6)
    doc.setTextColor(...C_MUTED)
    doc.text('Sin ventas por Yape, Plin, tarjeta u otros medios.', MARGIN, y.v)
    y.v += 8
  } else {
    drawDataTable(doc, y, incomeHeaders, electronicSalesRows, incomeCols)
  }

  const manualIncome = cash?.manual_income ?? []
  if (manualIncome.length > 0) {
    drawSectionTitle(doc, y, 'Ingresos manuales (caja)')
    drawDataTable(doc, y, incomeHeaders, mapIncomeRows(manualIncome), incomeCols)
  }

  drawSectionTitle(doc, y, 'Detalle de egresos')
  const expenseCols = [34, 22, 26, 58, 22, 24]
  const expenseHeaders = ['Fecha / hora', 'Tipo', 'Documento', 'Referencia', 'Método', 'Monto']
  const expenseSource = cash?.expenses ?? report.expense_detail ?? []
  const expenseRows = expenseSource.map(r => [
    fmtDate(r.date),
    expenseTypeLabel(r.type),
    r.doc_number || '—',
    r.reference || '—',
    formatPaymentMethodLabel(r.payment_method),
    money(r.amount),
  ])
  if (expenseRows.length === 0) {
    ensureSpace(doc, y, 6)
    doc.setTextColor(...C_MUTED)
    doc.text('Sin egresos en esta sesión.', MARGIN, y.v)
    y.v += 8
  } else {
    drawDataTable(doc, y, expenseHeaders, expenseRows, expenseCols)
  }

  if ((report.cancelled_sales_detail ?? []).length > 0) {
    drawSectionTitle(doc, y, 'Ventas anuladas')
    const voidCols = [32, 36, 24, 24, 70]
    const voidHeaders = ['Fecha / hora', 'Comprobante', 'Método', 'Monto', 'Referencia']
    const voidRows = (report.cancelled_sales_detail ?? []).map(r => [
      fmtDate(r.date),
      r.doc_number || '—',
      formatPaymentMethodLabel(r.payment_method),
      money(r.amount),
      r.reference || '—',
    ])
    drawDataTable(doc, y, voidHeaders, voidRows, voidCols)
  }

  drawFooterOnAllPages(doc)
  return doc
}

function sanitizeFilenamePart(raw: string, maxLen = 48): string {
  const s = raw
    .trim()
    .replace(/[/\\?%*:|"<>]/g, '-')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^\.+|\.+$/g, '')
    .slice(0, maxLen)
  return s || 'caja'
}

export function buildCashSessionReportPdfFilename(report: CashSessionReport): string {
  const now = new Date()
  const y = now.getFullYear()
  const mo = String(now.getMonth() + 1).padStart(2, '0')
  const da = String(now.getDate()).padStart(2, '0')
  const h = String(now.getHours()).padStart(2, '0')
  const mi = String(now.getMinutes()).padStart(2, '0')
  const se = String(now.getSeconds()).padStart(2, '0')
  const nombreCaja = sanitizeFilenamePart(report.session.branch_name || `Sesion-${report.session.id}`)
  return `reporte-caja-resumen_${nombreCaja}_${y}-${mo}-${da}_${h}-${mi}-${se}.pdf`
}

export async function downloadCashSessionReportPdf(report: CashSessionReport, opts?: { companyName?: string }): Promise<void> {
  const doc = generateCashSessionReportPdf(report, opts)
  await downloadJsPdf(doc, buildCashSessionReportPdfFilename(report))
}
