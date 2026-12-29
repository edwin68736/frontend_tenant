import type { jsPDF } from 'jspdf'
import type { PrintData } from '@/types/printData'
import { getTipoDocIdentidadShortLabel } from '@/constants/sunat'
import { receiptItemDisplayUnit } from '@/utils/receiptBonificacion'
import { qrDataUrl } from '@/utils/receiptA4/common'
import { formatNumber, formatQty } from '@/utils/formatNumber'

export type TicketDespatchCtx = {
  doc: jsPDF
  y: number
  pageW: number
  margin: number
  innerW: number
  lineH: number
  /** Tamaño de letra del cuerpo y de los rótulos pequeños (pt). */
  bodyPt: number
  smallPt: number
}

/**
 * Cuerpo de la guía de remisión (09/31) en formato ticket (58/80 mm): destinatario, documento relacionado,
 * envío, transporte, ítems SIN precios (una guía no cobra), QR SUNAT y hash. Los datos son los mismos que
 * dibuja el A4 (`print_data.despatch`). Devuelve la nueva posición Y.
 */
export async function renderTicketDespatch(c: TicketDespatchCtx, data: PrintData): Promise<number> {
  const { doc, margin, innerW, lineH, pageW } = c
  let y = c.y
  const d = data.despatch
  if (!d) return y

  const black = () => {
    doc.setTextColor(0, 0, 0)
    doc.setDrawColor(0, 0, 0)
  }
  const wrapped = (text: string, size = c.smallPt, bold = false) => {
    black()
    doc.setFont('helvetica', bold ? 'bold' : 'normal')
    doc.setFontSize(size)
    for (const line of doc.splitTextToSize(text, innerW)) {
      doc.text(line, margin, y)
      y += lineH
    }
  }
  const field = (label: string, value?: string | number | null) => {
    const v = String(value ?? '').trim()
    if (!v) return
    wrapped(`${label}: ${v}`)
  }
  const dash = () => {
    doc.setLineWidth(0.35)
    doc.line(margin, y - lineH * 0.55, pageW - margin, y - lineH * 0.55)
    y += lineH * 0.35
  }
  const section = (title: string) => {
    y += 1
    wrapped(title, c.bodyPt, true)
    dash()
  }

  field('Fecha Emisión', data.issue_date)
  field('Hora Emisión', data.issue_time)

  const docLabel = getTipoDocIdentidadShortLabel(d.destinatario.doc_type || '6')
  section('DESTINATARIO')
  field('Razón Social', d.destinatario.name || '—')
  field(docLabel, d.destinatario.doc_number || '—')
  field('Dirección', d.destinatario.address)

  if (d.related_doc_number) {
    section('DOCUMENTO RELACIONADO')
    field(d.related_doc_label || 'Documento', d.related_doc_number)
  }

  const partida = [d.partida.ubigueo, d.partida.address].filter(Boolean).join(' — ')
  const llegada = [d.llegada.ubigueo, d.llegada.address].filter(Boolean).join(' — ')
  section('ENVÍO')
  field('Inicio de traslado', d.fecha_traslado)
  field('Motivo de traslado', d.motivo_traslado)
  field('Modalidad', d.modalidad)
  field('Peso bruto total', d.peso_total ? `${formatNumber(d.peso_total)} ${d.und_peso || 'KGM'}` : '')
  field('N° de bultos', d.num_bultos ? String(d.num_bultos) : '')
  field('P. Partida', partida)
  field('P. Llegada', llegada)

  if (d.vehiculo?.placa || d.choferes?.length || d.transportista) {
    section('TRANSPORTE')
    field('Vehículo', d.vehiculo?.placa)
    for (const ch of d.choferes ?? []) {
      const parts = [ch.name, ch.doc_number ? `DNI ${ch.doc_number}` : '', ch.licencia ? `Lic. ${ch.licencia}` : '']
        .filter(Boolean)
        .join(' — ')
      field('Conductor', parts)
    }
    if (d.transportista) {
      const t = [d.transportista.name, d.transportista.doc_number ? `RUC ${d.transportista.doc_number}` : '']
        .filter(Boolean)
        .join(' — ')
      field('Transportista', t)
    }
  }

  // Ítems: CANT | UNID | DESCRIPCIÓN (sin precios).
  section('BIENES A TRANSPORTAR')
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(c.smallPt)
  const wQty = Math.max(doc.getTextWidth('CANT'), doc.getTextWidth('0000.00')) + 1
  const wUnit = Math.max(doc.getTextWidth('UNID'), doc.getTextWidth('Unid')) + 1
  const xQty = margin
  const xUnit = xQty + wQty
  const xDesc = xUnit + wUnit
  const wDesc = pageW - margin - xDesc
  black()
  doc.text('CANT', xQty, y)
  doc.text('UNID', xUnit, y)
  doc.text('DESCRIPCIÓN', xDesc, y, { maxWidth: wDesc })
  y += lineH
  dash()
  doc.setFont('helvetica', 'normal')
  for (const it of data.items) {
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(c.smallPt)
    const desc = [it.code ? `[${it.code}]` : '', it.description || '—'].filter(Boolean).join(' ')
    const lines: string[] = doc.splitTextToSize(desc, wDesc)
    const unit = (doc.splitTextToSize(receiptItemDisplayUnit(it) || 'NIU', wUnit - 0.5)[0] as string) ?? ''
    doc.text(formatQty(it.quantity), xQty, y, { maxWidth: wQty - 0.5 })
    doc.text(unit, xUnit, y, { maxWidth: wUnit - 0.5 })
    doc.text(lines[0] ?? '—', xDesc, y, { maxWidth: wDesc })
    y += lineH
    for (let i = 1; i < lines.length; i++) {
      doc.text(lines[i], xDesc, y, { maxWidth: wDesc })
      y += lineH
    }
    y += 0.5
  }
  dash()

  // QR SUNAT (obligatorio en la representación impresa de la GRE) y hash.
  if (data.qr_data) {
    try {
      const qrSize = Math.min(30, innerW * 0.6)
      const url = await qrDataUrl(data.qr_data, qrSize)
      doc.addImage(url, 'PNG', (pageW - qrSize) / 2, y, qrSize, qrSize, undefined, 'NONE')
      y += qrSize + 2
    } catch {
      /* sin QR */
    }
  }
  const hash = data.sunat_hash?.trim()
  if (hash) {
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(6)
    for (const line of doc.splitTextToSize(`Hash: ${hash}`, innerW)) {
      doc.text(line, pageW / 2, y, { align: 'center' })
      y += 2.8
    }
    y += 1
  }
  black()
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(c.smallPt)
  for (const line of doc.splitTextToSize('Representación impresa de la guía de remisión electrónica.', innerW)) {
    doc.text(line, pageW / 2, y, { align: 'center' })
    y += lineH
  }
  const site = data.company.website?.trim()
  if (site) {
    const base = site.startsWith('http') ? site.replace(/\/+$/, '') : `https://${site.replace(/\/+$/, '')}`
    for (const line of doc.splitTextToSize(`Consulte esta guía en ${base}/buscar`, innerW)) {
      doc.text(line, pageW / 2, y, { align: 'center' })
      y += lineH
    }
  }
  return y
}
