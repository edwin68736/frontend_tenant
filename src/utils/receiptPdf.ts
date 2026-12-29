import { openPdfViewer } from '@/components/pdf/pdfViewerStore'
import { getCompanyLogoForPrint } from '@/lib/companyConfig/store'
import { jsPDF, GState } from 'jspdf'
import QRCode from 'qrcode'
import type { PrintData } from '@/types/printData'
import { TUKIFAC_APP_NAME } from '@/lib/appVersion'
import { downloadBlob } from '@/utils/downloadBlob'
import { paymentWalletVisible, renderPaymentWalletBlock } from '@/utils/receiptPaymentWallet'
import { isElectronicSunatCode, isGuiaSunatCode } from '@/constants/sunat'
import { renderTicketDespatch } from '@/utils/receiptTicketDespatch'
import {
  prepaymentDeductionDescription,
  receiptDocTypeTitle,
} from '@/utils/fiscalPrepayment'
import { buildReceiptTotalLines, formatReceiptTotalAmount, resolvePrintChangeAmount } from '@/utils/receiptTotals'
import {
  receiptItemDisplayDescription,
  receiptItemDisplayTotal,
  receiptItemDisplayUnit,
  receiptItemDisplayUnitPrice,
} from '@/utils/receiptBonificacion'
import { ticketColumnLayoutMm } from '@/utils/receiptTicketLayout'
import { getPrintClientAddress, getPrintIssuerAddress } from '@/utils/printIssuer'
import { trimCompanyAdditionalNotes } from '@/utils/receiptCompanyNotes'
import { getCreditNoteReference } from '@/utils/receiptCreditNoteRef'
import { ticketTermsText } from '@/utils/receiptTicketTerms'
import {
  configuredTicketPaperMm,
  normalizeTicketPaperWidth,
  ticketMarginMm,
  ticketPageWidthMm,
  ticketTopPaddingMm,
} from '@/utils/receiptTicketPaper'
import { bankAccountTextLines, renderTicketPaymentAndSunatQrRow } from '@/utils/receiptTicketFooter'
import { fitReceiptLogoMm, resolveReceiptLogoForPdf } from '@/utils/receiptLogoPdf'
import { rasterPxForMm } from '@/utils/receiptPdfRaster'
import { renderReceiptA4, resolveA4Design, DEFAULT_A4_DESIGN } from '@/utils/receiptA4'
import { getNotaVentaPrintLayout } from '@/services/printers/notaVentaPrintLayout'
import { normalizeLogoPrintSize, scaleLogoDimension } from '@/services/printers/logoPrintSize'
import { formatNumber, formatQty } from '@/utils/formatNumber'

const FONT_SIZE = 10
const FONT_SIZE_SM = 8
/** Nombre comercial en ticket: un poco más grande que razón social (14 pt: un punto más que antes). */
const FONT_SIZE_COMMERCIAL = 14
/** Cuerpo ticket: 10pt para impresión nítida desde visor PDF del navegador. */
const FONT_SIZE_TICKET_BODY = 10
const FONT_SIZE_TITLE = 13
const MARGIN = 15
/** Alto de página ticket (mm); rollo largo para ítems con descripción multilínea */
const TICKET_PAGE_HEIGHT = 520
const A4_WIDTH = 210
const A4_HEIGHT = 297

function formatDocNumber(data: PrintData): string {
  const n = String(data.number ?? '').trim()
  if (n.includes('-')) return n
  const s = String(data.series ?? '').trim()
  if (s && n) return `${s}-${n}`
  return n || s
}

function isNonElectronicDoc(code?: string): boolean {
  const c = String(code ?? '').trim()
  return c === '00' || c === 'QT'
}

async function qrDataUrlForPrint(sizeMm: number, payload: string): Promise<string> {
  return QRCode.toDataURL(payload, {
    width: rasterPxForMm(sizeMm),
    margin: 0,
    errorCorrectionLevel: 'M',
  })
}

function formatMoney(n: number, currency = 'PEN'): string {
  const sym = currency === 'USD' ? 'US$' : 'S/'
  return `${sym} ${formatNumber(n)}`
}

function renderFiscalHeaderLines(
  data: PrintData,
  emitLine: (text: string, size?: number) => void,
) {
  const f = data.fiscal
  if (!f) return
  if (f.purchase_order_number) {
    emitLine(`O/C: ${f.purchase_order_number}`, FONT_SIZE_SM)
  }
  if (f.guias?.length) {
    for (const g of f.guias) {
      const label = g.kind === 'guia_transportista' ? 'Guía transp.' : 'Guía rem.'
      emitLine(`${label}: ${g.number}`, FONT_SIZE_SM)
    }
  }
  if (f.fiscal_observations) {
    emitLine(`Obs.: ${f.fiscal_observations}`, FONT_SIZE_SM)
  }
  if (f.prepayment_deductions?.length) {
    for (const p of f.prepayment_deductions) {
      emitLine(prepaymentDeductionDescription(p.related_doc_type, p.document_number), FONT_SIZE_SM)
    }
  }
  if (data.seller_name) {
    emitLine(`Vendedor: ${data.seller_name}`, FONT_SIZE_SM)
  }
}

function renderFiscalTotals(
  data: PrintData,
  emitAmountRow: (label: string, amount: string, opts?: { bold?: boolean }) => void,
) {
  const f = data.fiscal
  if (!f) return
  if (f.retention_applied) {
    emitAmountRow('RET. IGV (3%):', formatMoney(f.igv_retention_amount ?? 0, data.currency))
    emitAmountRow('NETO A COBRAR:', formatMoney(f.net_collectible ?? data.total, data.currency), {
      bold: true,
    })
  }
  if (f.has_detraccion) {
    const pct = f.detraccion_rate_percent ?? 0
    emitAmountRow(`DETRACCIÓN (${pct}%):`, formatMoney(f.detraccion_amount ?? 0, 'PEN'))
    // Misma "Información Adicional" del PDF del facturador (leyenda 2006, bien/servicio y
    // medio de pago) — antes el ticket solo mostraba el monto y la cuenta BN.
    if (f.detraccion_legend_text) {
      emitAmountRow(f.detraccion_legend_text, '')
    }
    if (f.detraccion_good_code) {
      const good = f.detraccion_good_label
        ? `${f.detraccion_good_code} - ${f.detraccion_good_label}`
        : f.detraccion_good_code
      emitAmountRow(`Bien/serv.: ${good}`, '')
    }
    if (f.detraccion_payment_method_code) {
      const method = f.detraccion_payment_method_label
        ? `${f.detraccion_payment_method_code} - ${f.detraccion_payment_method_label}`
        : f.detraccion_payment_method_code
      emitAmountRow(`Medio de pago: ${method}`, '')
    }
    if (f.detraccion_bank_account) {
      emitAmountRow('CTA. BN:', f.detraccion_bank_account)
    }
    emitAmountRow('NETO A COBRAR:', formatMoney(f.detraccion_net_payable ?? data.total, data.currency), {
      bold: true,
    })
  }
  if (f.has_prepayment_emit) {
    emitAmountRow('ANTICIPO:', f.prepayment_label ?? 'COMPROBANTE DE ANTICIPO', { bold: true })
  }
}

function renderFiscalFooter(
  data: PrintData,
  addWrapped: (text: string, size?: number) => void,
  addSpace: (h?: number) => void,
) {
  const f = data.fiscal
  // Notas/observaciones (cotización, nota de venta, comprobantes con notas): el A4 ya las imprime, el
  // ticket no las mostraba. Si coinciden con las observaciones fiscales no se repiten.
  const docNotes = data.notes?.trim() ?? ''
  if (docNotes && docNotes !== f?.fiscal_observations?.trim()) {
    addSpace(2)
    addWrapped('Observaciones:', FONT_SIZE_SM)
    addWrapped(docNotes, FONT_SIZE_SM)
  }
  // Solo se usa en el ticket: ahí los términos dependen además del ajuste global del tenant.
  const terms = ticketTermsText(data)
  if (!terms) return
  addSpace(2)
  addWrapped('Términos y condiciones:', FONT_SIZE_SM)
  addWrapped(terms, FONT_SIZE_SM)
}

/**
 * Engrosa el texto del PDF: el trazo fino de Helvetica en gris (antialiasing) sale opaco/borroso en
 * térmica de 58 mm al imprimir desde el navegador (el driver lo tramea), mientras que la impresión
 * directa ESC/POS usa la fuente bitmap gruesa de la impresora. Se dibuja cada texto con relleno +
 * un trazo fino negro (negrita sintética) sin tocar el grosor de línea que usan los separadores.
 */
function thickenTicketText(doc: jsPDF, strokeMm = 0.14) {
  const original = doc.text.bind(doc) as (...args: unknown[]) => jsPDF
  ;(doc as unknown as { text: (...args: unknown[]) => jsPDF }).text = (...args: unknown[]) => {
    const prevWidth = doc.getLineWidth()
    doc.setLineWidth(strokeMm)
    doc.setDrawColor(0, 0, 0)
    // text(texto, x, y, opciones?) — se mezclan las opciones con renderingMode.
    const opts = (typeof args[3] === 'object' && args[3] !== null ? args[3] : {}) as Record<string, unknown>
    const res = original(args[0], args[1], args[2], { ...opts, renderingMode: 'fillThenStroke' })
    doc.setLineWidth(prevWidth)
    return res
  }
}

export type ReceiptPdfOptions = {
  paperWidthMm?: 58 | 80
  /** Ancho real de la página en mm (por defecto el del rollo). Permite maquetar a 48 mm nativos. */
  layoutWidthMm?: number
  /** Marca de agua diagonal "Previsualizacion" (solo vista previa, no comprobante guardado). */
  preview?: boolean
}

/** Separación vertical (mm) entre marcas de agua repetidas en el ticket de previsualización. */
const TICKET_WATERMARK_STEP_MM = 55

function applyPreviewWatermark(doc: jsPDF, pageW: number, contentHeightMm?: number) {
  const pageCount = doc.getNumberOfPages()
  const isTicket = pageW <= 80
  for (let page = 1; page <= pageCount; page += 1) {
    doc.setPage(page)
    const pageH = doc.internal.pageSize.getHeight()
    const centerY =
      contentHeightMm != null && contentHeightMm > 0
        ? Math.min(contentHeightMm / 2, pageH / 2)
        : pageH / 2
    // Ticket: el visor solo muestra el tramo superior, así que la marca se repite a lo largo de todo
    // el alto del ticket para que siempre haya una a la vista. A4: una sola, centrada (sin cambios).
    const ticketHeight = contentHeightMm != null && contentHeightMm > 0 ? Math.min(contentHeightMm, pageH) : pageH
    const centers: number[] = []
    if (isTicket) {
      for (let cy = TICKET_WATERMARK_STEP_MM / 2; cy < ticketHeight; cy += TICKET_WATERMARK_STEP_MM) centers.push(cy)
      if (centers.length === 0) centers.push(centerY)
    } else {
      centers.push(centerY)
    }
    doc.saveGraphicsState()
    doc.setGState(new GState({ opacity: isTicket ? 0.3 : 0.22 }))
    doc.setTextColor(220, 38, 38)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(isTicket ? 16 : 48)
    for (const cy of centers) {
      doc.text('Previsualizacion', pageW / 2, cy, {
        align: 'center',
        baseline: 'middle',
        angle: 45,
      })
    }
    doc.restoreGraphicsState()
    doc.setTextColor(0, 0, 0)
    doc.setFont('helvetica', 'normal')
  }
}

export async function generateReceiptPdf(
  data: PrintData,
  format: 'a4' | 'ticket' = 'a4',
  options?: ReceiptPdfOptions,
): Promise<jsPDF> {
  const isTicket = format === 'ticket'
  const paperMm = normalizeTicketPaperWidth(options?.paperWidthMm ?? configuredTicketPaperMm())
  const nvLayout = getNotaVentaPrintLayout(data.sunat_code)
  const showPaymentCondition = !nvLayout || nvLayout.showPaymentCondition
  const pageW = isTicket ? (options?.layoutWidthMm ?? ticketPageWidthMm(paperMm)) : A4_WIDTH
  // Con maqueta propia (48 mm) el margen es mayor: la térmica recorta los bordes del área imprimible.
  const margin = isTicket
    ? options?.layoutWidthMm
      ? Math.max(ticketMarginMm(paperMm), 1.5)
      : ticketMarginMm(paperMm)
    : MARGIN
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: isTicket ? [pageW, TICKET_PAGE_HEIGHT] : 'a4',
    compress: false,
  })
  // Maqueta nativa de 58 mm (impresión desde el navegador): texto engrosado.
  if (isTicket && options?.layoutWidthMm) thickenTicketText(doc)

  let y = margin + (isTicket ? ticketTopPaddingMm(paperMm) : 0)
  const lineH = 5
  const colW = (pageW - 2 * margin) / 2

  const addLine = (text: string, opts?: { size?: number; align?: 'left' | 'center' | 'right' }) => {
    const size = opts?.size ?? FONT_SIZE
    doc.setFontSize(size)
    const align = opts?.align ?? 'left'
    if (align === 'center') {
      doc.text(text, pageW / 2, y, { align: 'center' })
    } else if (align === 'right') {
      doc.text(text, pageW - margin, y, { align: 'right' })
    } else {
      doc.text(text, margin, y)
    }
    y += lineH
  }

  const addSpace = (h = 3) => {
    y += h
  }

  if (isTicket) {
    // === FORMATO TICKET (80mm) ===
    const innerW = pageW - 2 * margin
    const ticketLineH = 4.5
    /** Helvetica 10pt + negro puro: mejor nitidez al imprimir ticket desde PDF. */
    const ticketDetailFontPt = FONT_SIZE_TICKET_BODY
    /** Cabecera de la tabla: más chica que el detalle para que "CANT"/"UNID" no partan en dos líneas. */
    const ticketHeaderFontPt = paperMm === 58 ? 7.5 : 8.5
    // Columnas CANT/UNID dimensionadas por lo que miden realmente (cabecera en negrita y cantidad/
    // unidad típicas), no por un ancho fijo: con 7 mm "CANT" se partía en "CA/NT".
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(ticketHeaderFontPt)
    const wHdrQty = doc.getTextWidth('CANT')
    const wHdrUnit = doc.getTextWidth('UNID')
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(ticketDetailFontPt)
    const wBodyQty = doc.getTextWidth('0000')
    const wBodyUnit = doc.getTextWidth('Unid')
    const lay = ticketColumnLayoutMm({
      pageW,
      margin,
      gapMm: paperMm === 58 ? 0.35 : 0.5,
      wMoneyMm: paperMm === 58 ? 14 : 15,
      wQtyMm: Math.max(wHdrQty, wBodyQty) + 0.6,
      wUnitMm: Math.max(wHdrUnit, wBodyUnit) + 0.6,
    })

    const setTicketDetailFont = (bold = false) => {
      doc.setTextColor(0, 0, 0)
      doc.setFont('helvetica', bold ? 'bold' : 'normal')
      doc.setFontSize(ticketDetailFontPt)
    }

    const addTicketWrapped = (text: string, size = FONT_SIZE_TICKET_BODY) => {
      doc.setTextColor(0, 0, 0)
      doc.setFont('helvetica', 'normal')
      doc.setFontSize(size)
      const lines = doc.splitTextToSize(text, innerW)
      for (const line of lines) {
        doc.text(line, margin, y)
        y += ticketLineH
      }
    }

    const addTicketLineCenter = (text: string, size?: number) => {
      doc.setTextColor(0, 0, 0)
      doc.setFont('helvetica', 'normal')
      doc.setFontSize(size ?? FONT_SIZE)
      doc.text(text, pageW / 2, y, { align: 'center' })
      y += ticketLineH + (size && size >= FONT_SIZE_TITLE ? 0.8 : 0)
    }

    /** Texto centrado con salto de línea (razón social larga, etc.) */
    const addTicketWrappedCenter = (text: string, size: number, bold = false) => {
      doc.setTextColor(0, 0, 0)
      doc.setFont('helvetica', bold ? 'bold' : 'normal')
      doc.setFontSize(size)
      const lines = doc.splitTextToSize(text, innerW)
      for (const line of lines) {
        doc.text(line, pageW / 2, y, { align: 'center' })
        y += ticketLineH
      }
    }

    /** Recorta la hoja al contenido real y devuelve el PDF (compartido por comprobantes y guías). */
    const finishTicket = (): jsPDF => {
      // TICKET_PAGE_HEIGHT (520mm) es un alto de "hoja de rollo" holgado a propósito, para que
      // ítems con descripción larga nunca se corten mientras se dibuja el contenido — pero un
      // ticket normal usa mucho menos que eso, y sin recortar quedaba un espacio en blanco enorme
      // debajo del contenido real.
      //
      // jsPDF convierte cada coordenada Y a espacio PDF (origen abajo-izquierda) EN EL MOMENTO de
      // dibujar, usando la altura de página vigente en ese instante — no al exportar. Por eso NO
      // se puede recortar moviendo el borde superior (pageSize.height/setHeight) después de
      // dibujar: eso desplaza la ventana visible hacia abajo mientras el contenido ya quedó fijo
      // arriba, cerca del borde original de 520mm — resultado: página en blanco (bug de un intento
      // anterior de este mismo fix). El recorte tiene que mover el borde INFERIOR hacia arriba,
      // dejando el borde superior intacto: ahí es donde está el espacio sobrante, porque el
      // contenido se dibuja de arriba hacia abajo empezando en y=margin.
      const finalHeight = Math.max(y + margin, margin * 4)
      // La marca se dibuja ANTES de recortar la hoja: jsPDF convierte Y con la altura vigente al dibujar,
      // y tras recortar el mediaBox la marca caía fuera del área visible (por eso no se veía en el ticket).
      if (options?.preview) {
        applyPreviewWatermark(doc, pageW, finalHeight)
      }
      const mediaBox = doc.getPageInfo(1).pageContext.mediaBox
      mediaBox.bottomLeftY = mediaBox.topRightY - finalHeight * doc.internal.scaleFactor

      return doc
    }

    // Logo (alta resolución para impresión)
    addSpace(3)
    const showLogo = !nvLayout || nvLayout.showLogo
    // Logo: el de la sucursal emisora si tiene uno propio (ya resuelto por el backend en
    // data.company.logo_url), si no el global de la empresa cargado al iniciar sesión.
    const companyLogo = getCompanyLogoForPrint(data.company?.logo_url)
    if (showLogo && companyLogo) {
      try {
        const logo = await resolveReceiptLogoForPdf(companyLogo)
        if (logo) {
          // Tamaño base = «mediano»; el ajuste local lo escala a pequeño o grande.
          const logoSizeTicket = normalizeLogoPrintSize(data.company.logo_size_ticket)
          const maxW = Math.min(scaleLogoDimension(paperMm === 58 ? 28 : 32, logoSizeTicket), innerW)
          const maxH = scaleLogoDimension(paperMm === 58 ? 10 : 12, logoSizeTicket)
          const { w, h } = fitReceiptLogoMm(logo.naturalW, logo.naturalH, maxW, maxH)
          doc.addImage(logo.dataUrl, logo.format, (pageW - w) / 2, y, w, h, undefined, 'NONE')
          y += h + 5
        }
      } catch {
        // continuar sin logo
      }
    }

    // Encabezado empresa: nombre comercial destacado, razón social debajo
    const tradeName = String(data.company.trade_name ?? '').trim()
    const businessName = String(data.company.business_name ?? '').trim()
    // Solo nota de venta: si se ocultó la razón social Y hay nombre comercial con el
    // que reemplazarla, no repetirla debajo. Sin nombre comercial, se muestra igual.
    const hideBusinessNameOnSaleNote =
      Boolean(nvLayout) && data.company.show_business_name_on_sale_note === false && Boolean(tradeName)
    const showBusinessName =
      Boolean(businessName) &&
      businessName.localeCompare(tradeName, undefined, { sensitivity: 'accent' }) !== 0 &&
      !hideBusinessNameOnSaleNote
    if (tradeName) {
      addTicketWrappedCenter(tradeName, FONT_SIZE_COMMERCIAL, true)
      if (showBusinessName) addTicketWrappedCenter(businessName, FONT_SIZE)
    } else if (businessName) {
      addTicketWrappedCenter(businessName, FONT_SIZE_TITLE)
    }
    addTicketLineCenter(`RUC ${data.company.ruc}`, FONT_SIZE_TICKET_BODY)
    const issuerAddressTicket = getPrintIssuerAddress(data)
    if (issuerAddressTicket) {
      doc.setFontSize(FONT_SIZE_SM)
      const addrLines = doc.splitTextToSize(issuerAddressTicket, innerW)
      for (const line of addrLines) {
        doc.text(line, pageW / 2, y, { align: 'center' })
        y += ticketLineH
      }
    }
    const showContact = !nvLayout || nvLayout.showEmailAndPhone
    if (showContact && data.company.phone) addTicketWrapped(`Telf: ${data.company.phone}`, FONT_SIZE_SM)
    if (showContact && data.company.email) addTicketWrapped(`Email: ${data.company.email}`, FONT_SIZE_SM)
    const extraNotes = trimCompanyAdditionalNotes(data.company.additional_notes)
    if (extraNotes) {
      doc.setTextColor(0, 0, 0)
      doc.setFont('helvetica', 'normal')
      doc.setFontSize(FONT_SIZE_SM)
      const noteLines = doc.splitTextToSize(extraNotes, innerW)
      for (const line of noteLines) {
        doc.text(line, pageW / 2, y, { align: 'center' })
        y += ticketLineH
      }
    }
    if (data.company.website) addTicketWrapped(`Web: ${data.company.website}`, FONT_SIZE_SM)
    addSpace(2)

    // Título comprobante
    // El RUC ya se imprime una sola vez bajo la razón social (cabecera); no repetirlo aquí.
    if (!nvLayout || nvLayout.showDocTypeAndNumber) {
      addTicketLineCenter(receiptDocTypeTitle(data.sunat_code, data.fiscal, data.doc_type), FONT_SIZE)
      doc.setFontSize(FONT_SIZE_TITLE)
      doc.text(formatDocNumber(data), pageW / 2, y, { align: 'center' })
      y += ticketLineH + 2
      addSpace(2)
    }

    // Guía de remisión (09/31): documento de traslado, con su propio cuerpo (sin cliente/moneda/precios/totales).
    if (isGuiaSunatCode(data.sunat_code) && data.despatch) {
      y = await renderTicketDespatch(
        { doc, y, pageW, margin, innerW, lineH: ticketLineH, bodyPt: FONT_SIZE_TICKET_BODY, smallPt: FONT_SIZE_SM },
        data,
      )
      addSpace(2)
      addTicketLineCenter(`${TUKIFAC_APP_NAME} - Sistema POS`, FONT_SIZE_SM)
      return finishTicket()
    }

    // Datos cabecera
    addTicketWrapped(`Fecha Emisión: ${data.issue_date}`, FONT_SIZE_SM)
    if (data.issue_time) addTicketWrapped(`Hora Emisión: ${data.issue_time}`, FONT_SIZE_SM)
    if (data.valid_until) addTicketWrapped(`Válida hasta: ${data.valid_until}`, FONT_SIZE_SM)
    const showClient = !nvLayout || nvLayout.showClientData
    if (showClient && data.client) {
      addTicketWrapped(
        `Cliente: ${data.client.business_name}`,
        FONT_SIZE_SM,
      )
      addTicketWrapped(
        `Doc.: ${data.client.doc_number || (data.client.doc_type === '6' ? 'RUC' : data.client.doc_type)}`,
        FONT_SIZE_SM,
      )
      if (getPrintClientAddress(data.client)) {
        addTicketWrapped(`Dirección: ${getPrintClientAddress(data.client)}`, FONT_SIZE_SM)
      }
    }
    // Nota de crédito/débito: SUNAT exige el tipo de nota y el comprobante que modifica.
    const creditNoteRef = getCreditNoteReference(data)
    if (creditNoteRef) {
      if (creditNoteRef.noteTypeLabel) {
        addTicketWrapped(`Tipo de nota: ${creditNoteRef.noteTypeLabel}`, FONT_SIZE_SM)
      }
      addTicketWrapped(`Tipo Doc. Ref.: ${creditNoteRef.docTypeLabel}`, FONT_SIZE_SM)
      addTicketWrapped(`Documento Ref.: ${creditNoteRef.docNumber}`, FONT_SIZE_SM)
      if (creditNoteRef.reason) {
        addTicketWrapped(`Motivo: ${creditNoteRef.reason}`, FONT_SIZE_SM)
      }
    }
    addTicketWrapped(`Tipo Moneda: ${data.currency === 'USD' ? 'DÓLARES' : 'SOLES'}`, FONT_SIZE_SM)
    renderFiscalHeaderLines(data, (text, size) => addTicketWrapped(text, size ?? FONT_SIZE_SM))
    addSpace(2)

    // Detalle: Helvetica 8pt + negro puro (misma legibilidad que cabecera al imprimir)
    doc.setTextColor(0, 0, 0)
    doc.setFont('helvetica', 'normal')

    const emitTicketDashRow = () => {
      setTicketDetailFont(false)
      doc.setDrawColor(0, 0, 0)
      doc.setLineWidth(0.35)
      doc.line(margin, y, pageW - margin, y)
      y += ticketLineH * 0.9
    }

    // wDescFirst tiene un mínimo de 12 mm que en 48 mm excede el espacio real entre UNID y P.UNIT:
    // el espacio verdadero es este, y si no alcanza la descripción baja a su propia línea.
    const descRoomFirstRow = lay.xEndPUnit - lay.wMoney - lay.gap - lay.xDesc
    const emitTicketHeaderRow = () => {
      setTicketDetailFont(true)
      doc.setFontSize(ticketHeaderFontPt)
      doc.text('CANT', lay.xQty, y, { maxWidth: lay.wQty })
      doc.text('UNID', lay.xUnit, y, { maxWidth: lay.wUnit })
      // En 48 mm la columna de descripción queda más angosta que su rótulo y lo pisaba con P.UNIT.
      if (doc.getTextWidth('DESC.') <= descRoomFirstRow) doc.text('DESC.', lay.xDesc, y, { maxWidth: lay.wDescFirst })
      doc.text('P.UNIT', lay.xEndPUnit, y, { align: 'right', maxWidth: lay.wMoney })
      doc.text('TOTAL', lay.xEndTotal, y, { align: 'right', maxWidth: lay.wMoney })
      y += ticketLineH
    }

    const emitTicketAmountRow = (label: string, amount: string, opts?: { bold?: boolean }) => {
      setTicketDetailFont(Boolean(opts?.bold))
      // Ancho de importe propio para esta sección: a diferencia de la tabla de ítems (CANT/UNID/
      // DESC/P.UNIT/TOTAL), acá solo hay label + un importe, sin columna P.UNIT compitiendo por
      // espacio. Reusar lay.wMoney (16mm, pensado para esa tabla de 2 columnas angostas) dejaba
      // sin espacio a montos largos ("S/ 4,622.77"): jsPDF los envolvía en 2 líneas puertas
      // adentro (el `maxWidth` de doc.text corta y salta de línea solo, sin avisar), y como este
      // bucle solo cuenta líneas del LABEL (nunca 2 líneas acá), la fila siguiente arrancaba en
      // y + ticketLineH y quedaba literalmente encima de esa segunda línea del monto anterior.
      // Un importe de millones no cabe en el 45 %: se le da lo que mide para que no se parta.
      const amountW = Math.max(lay.wMoney, innerW * 0.45, doc.getTextWidth(amount) + 0.5)
      const labelMaxW = Math.max(10, lay.xEndTotal - amountW - margin - lay.gap - 1)
      const labelLines = doc.splitTextToSize(label, labelMaxW)
      for (let i = 0; i < labelLines.length; i++) {
        doc.text(labelLines[i], margin, y, { maxWidth: labelMaxW })
        if (i === labelLines.length - 1) {
          doc.text(amount, lay.xEndTotal, y, { align: 'right', maxWidth: amountW })
        }
        y += ticketLineH
      }
    }

    emitTicketHeaderRow()
    emitTicketDashRow()

    /**
     * Importes del detalle: con símbolo si todos caben en su columna; si alguno no, sin símbolo (la
     * moneda ya va en la cabecera). La fila que ni así quepa va apilada (emitTicketStackedRow).
     */
    const symbolMoney = (n: number) => formatMoney(n, data.currency)
    setTicketDetailFont(false)
    const symbolFits = [
      ...data.items.flatMap((it) => [
        receiptItemDisplayUnitPrice(it, symbolMoney),
        receiptItemDisplayTotal(it, symbolMoney),
      ]),
      ...(data.fiscal?.prepayment_deductions ?? []).map((p) => symbolMoney(-Math.abs(p.total))),
    ].every((t) => doc.getTextWidth(t) <= lay.wMoney)
    const itemMoney = symbolFits ? symbolMoney : (n: number) => formatNumber(n)
    const fitsColumns = (qty: string, pu: string, tot: string) =>
      doc.getTextWidth(qty) <= lay.wQty && doc.getTextWidth(pu) <= lay.wMoney && doc.getTextWidth(tot) <= lay.wMoney

    /** Cantidad y descripción arriba; P.UNIT y TOTAL en una línea propia, sin partir ni encimar. */
    const emitTicketStackedRow = (qty: string, unit: string, desc: string, pu: string, tot: string) => {
      setTicketDetailFont(false)
      const head = `${qty} ${unit}`.trim()
      const headWidth = doc.getTextWidth(head)
      doc.text(head, lay.xQty, y)
      // Si cantidad y unidad invaden la columna de descripción, esta baja a la línea siguiente.
      if (lay.xQty + headWidth + lay.gap > lay.xDesc) y += ticketLineH
      for (const line of doc.splitTextToSize(desc, lay.wDescCont) as string[]) {
        doc.text(line, lay.xDesc, y)
        y += ticketLineH
      }
      const totWidth = doc.getTextWidth(tot)
      if (doc.getTextWidth(pu) + totWidth + 3 > innerW) {
        doc.text(pu, lay.xEndTotal, y, { align: 'right' })
        y += ticketLineH
        doc.text(tot, lay.xEndTotal, y, { align: 'right' })
      } else {
        doc.text(pu, lay.xEndTotal - Math.max(totWidth, lay.wMoney) - 3, y, { align: 'right' })
        doc.text(tot, lay.xEndTotal, y, { align: 'right' })
      }
      y += ticketLineH
    }

    if (data.fiscal?.has_prepayment_emit) {
      setTicketDetailFont(true)
      doc.text('*** PAGO ANTICIPADO ***', margin, y, { maxWidth: lay.xEndTotal - margin })
      y += ticketLineH
      emitTicketDashRow()
    }

    for (const it of data.items) {
      const baseDesc = receiptItemDisplayDescription(it)
      const desc = data.fiscal?.has_prepayment_emit ? `${baseDesc} *** Pago Anticipado ***` : baseDesc
      const pu = receiptItemDisplayUnitPrice(it, itemMoney)
      const tot = receiptItemDisplayTotal(it, itemMoney)
      setTicketDetailFont(false)
      if (!fitsColumns(formatQty(it.quantity), pu, tot)) {
        emitTicketStackedRow(formatQty(it.quantity), receiptItemDisplayUnit(it), desc, pu, tot)
        y += 0.5
        continue
      }
      // Si la 1ª palabra no cabe en la columna angosta de la fila (58 mm), jsPDF la partiría a
      // mitad de palabra ("A/ndroid"): se deja la fila sin descripción y el texto baja completo
      // al ancho disponible de las líneas siguientes.
      const firstWord = desc.trim().split(/\s+/)[0] ?? ''
      const firstWordFits = doc.getTextWidth(firstWord) <= descRoomFirstRow
      const descLines: string[] = firstWordFits
        ? doc.splitTextToSize(desc, lay.wDescFirst)
        : ['', ...doc.splitTextToSize(desc, lay.wDescCont)]
      const firstDesc = descLines[0] ?? '—'
      doc.text(formatQty(it.quantity), lay.xQty, y, { maxWidth: lay.wQty })
      // splitTextToSize()[0] mide el ancho real con la fuente ya activa (setTicketDetailFont(false)
      // recién aplicado) y devuelve solo lo que cabe en lay.wUnit sin envolver — evita que jsPDF
      // parta "Unidades" en una 2ª línea que invade la fila siguiente (Fase 7F, corrección visual).
      // Antes se usaba un slice(0, 10) por cantidad de caracteres, que no mide el ancho renderizado.
      const unitLabel = doc.splitTextToSize(receiptItemDisplayUnit(it), lay.wUnit)[0] ?? ''
      doc.text(unitLabel, lay.xUnit, y, { maxWidth: lay.wUnit })
      doc.text(firstDesc, lay.xDesc, y, { maxWidth: lay.wDescFirst })
      doc.text(pu, lay.xEndPUnit, y, { align: 'right', maxWidth: lay.wMoney })
      doc.text(tot, lay.xEndTotal, y, { align: 'right', maxWidth: lay.wMoney })
      y += ticketLineH

      for (let i = 1; i < descLines.length; i++) {
        setTicketDetailFont(false)
        doc.text(descLines[i], lay.xDesc, y, { maxWidth: lay.wDescCont })
        y += ticketLineH
      }
      y += 0.5
    }

    for (const p of data.fiscal?.prepayment_deductions ?? []) {
      setTicketDetailFont(false)
      const label = prepaymentDeductionDescription(p.related_doc_type, p.document_number)
      const amount = itemMoney(-Math.abs(p.total))
      if (!fitsColumns('1', amount, amount)) {
        emitTicketStackedRow('1', 'NIU', label, amount, amount)
        continue
      }
      const labelLines = doc.splitTextToSize(label, lay.wDescFirst)
      doc.text('1', lay.xQty, y, { maxWidth: lay.wQty })
      doc.text('NIU', lay.xUnit, y, { maxWidth: lay.wUnit })
      doc.text(labelLines[0] ?? label, lay.xDesc, y, { maxWidth: lay.wDescFirst })
      doc.text(amount, lay.xEndPUnit, y, {
        align: 'right',
        maxWidth: lay.wMoney,
      })
      doc.text(amount, lay.xEndTotal, y, {
        align: 'right',
        maxWidth: lay.wMoney,
      })
      y += ticketLineH
      for (let i = 1; i < labelLines.length; i++) {
        doc.text(labelLines[i], lay.xDesc, y, { maxWidth: lay.wDescCont })
        y += ticketLineH
      }
    }

    emitTicketDashRow()

    for (const row of buildReceiptTotalLines(data)) {
      emitTicketAmountRow(
        row.label,
        formatReceiptTotalAmount(row.amount, data.currency, { negative: row.negative }),
        { bold: row.bold },
      )
    }
    renderFiscalTotals(data, emitTicketAmountRow)
    // El detalle de pagos por método y el vuelto NO van acá (esta sección es solo el total neto
    // de la venta) — ya se muestran más abajo en renderTicketPaymentAndSunatQrRow/
    // paymentConditionLeftLines ("Pagos detallados:" + "Vuelto:"), siempre que
    // showPaymentCondition esté activo para este layout.
    doc.setTextColor(0, 0, 0)
    doc.setFont('helvetica', 'normal')
    addSpace(2)

    // Leyenda (monto en letras)
    if (data.legend_text) {
      addTicketWrapped(`Son: ${data.legend_text}`, FONT_SIZE_SM)
      addSpace(2)
    }

    // Las cuentas bancarias no dependen de este ajuste: se eligen en Empresa → Comprobantes.
    const bankLines = bankAccountTextLines(data)
    if (bankLines.length > 0) {
      addSpace(1)
      for (const line of bankLines) {
        addTicketWrapped(line, FONT_SIZE_SM)
      }
      addSpace(2)
    }

    const showSunatQr = isElectronicSunatCode(data.sunat_code) && Boolean(data.qr_data)
    if (showPaymentCondition || showSunatQr) {
      y = await renderTicketPaymentAndSunatQrRow(doc, data, {
        showSunatQr,
        y,
        pageW,
        margin,
        innerW,
        lineH: ticketLineH,
      })
      addSpace(4)
    }

    // El QR de la billetera va DEBAJO del QR fiscal del comprobante (mismo orden que en A4).
    if (paymentWalletVisible(data, 'ticket')) {
      y = await renderPaymentWalletBlock(doc, data, 'ticket', y, pageW, margin)
      addSpace(2)
    }

    if (!showSunatQr) {
      if (!isNonElectronicDoc(data.sunat_code)) {
        doc.setFontSize(FONT_SIZE_TICKET_BODY)
        const footLines = doc.splitTextToSize(
          'Representación impresa del comprobante electrónico',
          innerW,
        )
        for (const fl of footLines) {
          doc.text(fl, pageW / 2, y, { align: 'center' })
          y += ticketLineH
        }
      } else if (data.sunat_code === 'QT') {
        addTicketWrapped('Documento comercial — no válido como comprobante de pago SUNAT', FONT_SIZE_TICKET_BODY)
      }
    }

    // Términos y condiciones al final del ticket (preview y comprobante emitido).
    renderFiscalFooter(data, addTicketWrapped, addSpace)

    addSpace(2)
    addTicketLineCenter(`${TUKIFAC_APP_NAME} - Sistema POS`, FONT_SIZE_SM)

    return finishTicket()
  }

  // === FORMATO A4 ===
  let a4Doc = doc
  try {
    await renderReceiptA4(doc, data)
  } catch (e) {
    // Un fallo de estilo no debe impedir imprimir el comprobante: si el diseño elegido falla, se rehace
    // en una hoja nueva (la anterior quedó dibujada a medias) con el diseño por defecto.
    const failed = resolveA4Design(data).slug
    if (failed === DEFAULT_A4_DESIGN) throw e
    console.error(`[receiptPdf] el diseño A4 "${failed}" falló; se usa el diseño por defecto`, e)
    a4Doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: false })
    await renderReceiptA4(a4Doc, { ...data, company: { ...data.company, pdf_a4_design: DEFAULT_A4_DESIGN } })
  }

  if (options?.preview) {
    applyPreviewWatermark(a4Doc, pageW, A4_HEIGHT)
  }

  return a4Doc
}

export async function printDataToPdfBlob(
  data: PrintData,
  format: 'a4' | 'ticket' = 'a4',
  options?: ReceiptPdfOptions,
): Promise<Blob> {
  const doc = await generateReceiptPdf(data, format, options)
  return doc.output('blob')
}

export function receiptPdfFileName(data: PrintData, _format: 'a4' | 'ticket'): string {
  // Solo serie y número del comprobante (ej. NV001-00000005.pdf): sin la palabra "comprobante"
  // ni el sufijo de formato.
  const safe = formatDocNumber(data).replace(/[^\w.-]+/g, '_')
  return `${safe || 'comprobante'}.pdf`
}

export async function downloadReceiptPdf(
  data: PrintData,
  format: 'a4' | 'ticket' = 'a4',
  options?: ReceiptPdfOptions,
): Promise<void> {
  const blob = await printDataToPdfBlob(data, format, options)
  await downloadBlob(blob, receiptPdfFileName(data, format))
}

/**
 * Muestra el PDF en el visor de la app.
 *
 * Antes hacía `window.open(blobUrl)`: en Tauri no abre nada (no hay pestañas) y en el
 * WebView de Android tampoco; en navegador funcionaba pero sacaba al usuario a otra
 * pestaña. Ahora se ve en un modal en las tres plataformas.
 */
export async function openReceiptPdfInNewTab(
  data: PrintData,
  format: 'a4' | 'ticket' = 'a4',
  options?: ReceiptPdfOptions,
): Promise<void> {
  const blob = await printDataToPdfBlob(data, format, options)
  const url = URL.createObjectURL(blob)
  const number = String(data.number ?? '').trim()
  openPdfViewer({
    url,
    title: number ? `Comprobante ${number}` : 'Comprobante',
    fit: format === 'a4' ? 'page' : undefined,
    fileName: receiptPdfFileName(data, format),
    onClose: () => URL.revokeObjectURL(url),
    // Ticket: la barra del visor nativo imprimiría el PDF escalado a la hoja que tenga la
    // impresora; se oculta y se ofrece un "Imprimir" propio que respeta 58/80 mm. En escritorio y
    // Android (impresión directa) va a la ticketera configurada, igual que al cobrar.
    ...(format === 'ticket'
      ? {
          nativeToolbar: false,
          // Directo a la ticketera (app o Servidor de impresión) y, si no hay, impresión del navegador.
          onPrint: async () => {
            const { printTicketPreferDirect } = await import('@/utils/receiptTicketPrint')
            return printTicketPreferDirect(data, options)
          },
        }
      : {}),
  })
}

/** Espera a que el usuario cierre el diálogo de impresión del navegador (imprimir o cancelar). */
export function waitForBrowserPrintDialog(printWindow: Window): Promise<void> {
  return new Promise((resolve) => {
    let settled = false
    let printDialogOpened = false
    let noDialogTimer: number | undefined
    let focusTimer: number | undefined
    let maxTimer: number | undefined

    const cleanupListeners = () => {
      window.removeEventListener('afterprint', onAfterPrint)
      printWindow.removeEventListener('afterprint', onAfterPrint)
      window.removeEventListener('blur', onBlur)
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onVisibility)
      if (noDialogTimer) clearTimeout(noDialogTimer)
      if (focusTimer) clearTimeout(focusTimer)
      if (maxTimer) clearTimeout(maxTimer)
    }

    const finish = () => {
      if (settled) return
      settled = true
      cleanupListeners()
      resolve()
    }

    const onAfterPrint = () => finish()

    const onBlur = () => {
      printDialogOpened = true
      if (noDialogTimer) clearTimeout(noDialogTimer)
    }

    const onFocus = () => {
      if (!printDialogOpened) return
      if (focusTimer) clearTimeout(focusTimer)
      focusTimer = window.setTimeout(finish, 450)
    }

    const onVisibility = () => {
      if (document.visibilityState === 'visible' && printDialogOpened) {
        if (focusTimer) clearTimeout(focusTimer)
        focusTimer = window.setTimeout(finish, 450)
      }
    }

    window.addEventListener('afterprint', onAfterPrint)
    printWindow.addEventListener('afterprint', onAfterPrint)
    window.addEventListener('blur', onBlur)
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onVisibility)

    noDialogTimer = window.setTimeout(() => {
      if (!printDialogOpened) finish()
    }, 3_000)

    maxTimer = window.setTimeout(finish, 90_000)
  })
}

/** Abre el diálogo de impresión del navegador (mejor nitidez que imprimir desde iframe embebido). */
export async function printReceiptPdf(
  data: PrintData,
  format: 'a4' | 'ticket' = 'a4',
  options?: ReceiptPdfOptions,
): Promise<void> {
  if (format === 'ticket') {
    const mm = normalizeTicketPaperWidth(options?.paperWidthMm ?? configuredTicketPaperMm())
    if (mm === 80) {
      // 80 mm: hoja del tamaño exacto del rollo en vez de un PDF que el visor escala.
      const { printTicketAsPage } = await import('@/utils/receiptPng')
      await printTicketAsPage(data, options)
      return
    }
    // 58 mm: se imprime el PDF como VECTOR maquetado a 48 mm (la hoja del driver). Como imagen,
    // Chromium la reescalaba a la resolución del driver y salía borrosa; el texto vectorial lo
    // dibuja el driver a su resolución nativa.
    options = { ...options, paperWidthMm: mm, layoutWidthMm: 48 }
  }

  const blob = await printDataToPdfBlob(data, format, options)
  const url = URL.createObjectURL(blob)

  await new Promise<void>((resolve, reject) => {
    const iframe = document.createElement('iframe')
    iframe.setAttribute('aria-hidden', 'true')
    iframe.style.position = 'fixed'
    iframe.style.right = '0'
    iframe.style.bottom = '0'
    iframe.style.width = '0'
    iframe.style.height = '0'
    iframe.style.border = '0'
    iframe.src = url

    let settled = false
    const cleanupFrame = () => {
      window.setTimeout(() => {
        iframe.remove()
        URL.revokeObjectURL(url)
      }, 2_000)
    }

    const finish = () => {
      if (settled) return
      settled = true
      cleanupFrame()
      resolve()
    }

    const fail = (err: Error) => {
      if (settled) return
      settled = true
      cleanupFrame()
      reject(err)
    }

    iframe.onload = () => {
      void (async () => {
        try {
          const win = iframe.contentWindow
          if (!win) {
            fail(new Error('No se pudo abrir el visor de impresión'))
            return
          }
          win.focus()
          win.print()
          await waitForBrowserPrintDialog(win)
          finish()
        } catch (e) {
          fail(e instanceof Error ? e : new Error(String(e)))
        }
      })()
    }

    iframe.onerror = () => {
      fail(new Error('No se pudo cargar el PDF para imprimir'))
    }

    document.body.appendChild(iframe)
  })
}
