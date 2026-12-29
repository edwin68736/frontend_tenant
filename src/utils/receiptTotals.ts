import { sumAffectationByGroup } from '@/constants/igvAffectation'
import type { PrintData } from '@/types/printData'
import { calcPaymentChange, roundDisplay, roundSunat, sumMoney } from '@/utils/money'
import { serviceChargeLabel } from '@/utils/serviceCharge'
import { receiptTotalDiscount, lineSubtotalDiscount, lineGlobalSubtotalDiscount } from '@/utils/receiptDiscount'
import { formatNumber } from '@/utils/formatNumber'

/** Descuento por línea agregado desde print_data persistido. */
export function receiptLineDiscountTotal(data: Pick<PrintData, 'line_discount_total' | 'items'>): number {
  if (data.line_discount_total != null) {
    return roundSunat(Math.max(0, data.line_discount_total))
  }
  return roundSunat((data.items ?? []).reduce((sum, it) => sum + lineSubtotalDiscount(it), 0))
}

/** Descuento global en base imponible desde print_data persistido. */
export function receiptGlobalDiscount(data: Pick<PrintData, 'global_discount_amount' | 'items'>): number {
  if (data.global_discount_amount != null) {
    return roundSunat(Math.max(0, data.global_discount_amount))
  }
  const fromItems = roundSunat(
    (data.items ?? []).reduce((sum, it) => sum + lineGlobalSubtotalDiscount(it), 0),
  )
  if (fromItems > 0.000001) return fromItems
  return 0
}

/** Descuento total (línea + global) en base imponible. */
export function receiptCombinedDiscount(data: Pick<PrintData, 'global_discount_amount' | 'line_discount_total' | 'items'>): number {
  const line = receiptLineDiscountTotal(data)
  const global = receiptGlobalDiscount(data)
  if (line > 0 || global > 0) return roundSunat(line + global)
  return receiptTotalDiscount(data)
}

export type ReceiptTotalLine = {
  label: string
  amount: number
  negative?: boolean
  bold?: boolean
}

/** Pagos que no son dinero recibido: la porción de detracción (BN) y el saldo a crédito. */
function isNonDirectPayment(method: string | undefined): boolean {
  const c = String(method ?? '').trim().toLowerCase()
  return c === 'detraccion_bn' || c === 'credito' || c === 'credit'
}

/** Monto cobrable neto (detracción / retención) o total del comprobante. */
export function receiptPayableAmount(data: PrintData): number {
  const total = roundDisplay(Number(data.total) || 0)
  const fiscal = data.fiscal
  if (fiscal?.has_detraccion && (fiscal.detraccion_net_payable ?? 0) > 0) {
    // Autodetracción: se cobró el total completo y no hay fila de detracción BN en los pagos.
    const hasBnRow = (data.payments ?? []).some(p => isNonDirectPayment(p.method) && p.method.toLowerCase() === 'detraccion_bn')
    if (!hasBnRow && receiptDirectPaidAmount(data) >= total - 0.009) return total
    return roundDisplay(fiscal.detraccion_net_payable!)
  }
  if (fiscal?.retention_applied && (fiscal.net_collectible ?? 0) > 0) {
    return roundDisplay(fiscal.net_collectible!)
  }
  return total
}

/** Suma de pagos directos (excluye detracción BN). */
export function receiptDirectPaidAmount(data: PrintData): number {
  return sumMoney(
    ...(data.payments ?? []).filter(p => !isNonDirectPayment(p.method)).map(p => Number(p.amount) || 0),
  )
}

/** Vuelto desde print_data o calculado desde pagos vs monto cobrable. */
export function resolvePrintChangeAmount(data: PrintData): number {
  if (data.change_amount != null && data.change_amount > 0.009) {
    return roundDisplay(data.change_amount)
  }
  return calcPaymentChange(receiptDirectPaidAmount(data), receiptPayableAmount(data))
}

/**
 * Líneas de totales unificadas para comprobante (ticket, A4, modal, ESC/POS).
 */
export function buildReceiptTotalLines(data: PrintData): ReceiptTotalLine[] {
  const aff = data.totals_by_affectation || {}
  const bonif = aff['15']
  const gravadoAll = sumAffectationByGroup(aff, 'gravado')
  const gravado =
    bonif && gravadoAll
      ? {
          ...gravadoAll,
          subtotal: roundSunat(Math.max(0, (gravadoAll.subtotal ?? 0) - (bonif.subtotal ?? 0))),
          tax_amount: roundSunat(Math.max(0, (gravadoAll.tax_amount ?? 0) - (bonif.tax_amount ?? 0))),
          total: roundSunat(Math.max(0, (gravadoAll.total ?? 0) - (bonif.total ?? 0))),
        }
      : gravadoAll
  const exonerado = sumAffectationByGroup(aff, 'exonerado')
  const inafecto = sumAffectationByGroup(aff, 'inafecto')
  const exportacion = sumAffectationByGroup(aff, 'exportacion')
  const lineDiscount = receiptLineDiscountTotal(data)
  const globalDiscount = receiptGlobalDiscount(data)
  const hasDiscount = lineDiscount > 0.000001 || globalDiscount > 0.000001 || receiptTotalDiscount(data) > 0.000001
  const netSubtotal = roundSunat(Number(data.subtotal) || 0)
  const tax = roundSunat(Number(data.tax_amount) || 0)
  const total = roundSunat(Number(data.total) || 0)
  const lines: ReceiptTotalLine[] = []

  const affectationRows: ReceiptTotalLine[] = []
  if (gravado && (gravado.subtotal ?? 0) > 0.000001) {
    affectationRows.push({ label: 'Op. Gravadas:', amount: gravado.subtotal })
  }
  if (exonerado && (exonerado.subtotal ?? 0) > 0.000001) {
    affectationRows.push({ label: 'Op. Exoneradas:', amount: exonerado.subtotal })
  }
  if (inafecto && (inafecto.subtotal ?? 0) > 0.000001) {
    affectationRows.push({ label: 'Op. Inafectas:', amount: inafecto.subtotal })
  }
  if (exportacion && (exportacion.subtotal ?? 0) > 0.000001) {
    affectationRows.push({ label: 'Op. Exportación:', amount: exportacion.subtotal })
  }
  if (bonif && (bonif.subtotal ?? 0) > 0.000001) {
    affectationRows.push({ label: 'Bonif. (ref.):', amount: bonif.subtotal })
  }

  // Nuevo RUS: la boleta no discrimina valor de venta / IGV en el impreso
  // (Reglamento CP Art. 8, num. 3). Se omite el desglose y se muestra solo el
  // total; el XML enviado a SUNAT sí conserva el IGV.
  const hideBreakdownByRegime = data.company?.show_igv_breakdown === false
  // Solo nota de venta (SUNAT 00): ajuste propio en Ajustes → Comprobantes. Con el desglose apagado
  // se muestra el total (y los descuentos, si los hay); boleta y factura no se ven afectadas.
  const hideBreakdownBySaleNoteSetting =
    String(data.sunat_code ?? '').trim() === '00' && data.company?.show_igv_breakdown_on_sale_note === false
  const hideBreakdown = hideBreakdownByRegime || hideBreakdownBySaleNoteSetting

  if (!hideBreakdown) {
    if (hasDiscount) {
      lines.push({ label: 'Subtotal:', amount: netSubtotal })
      if (lineDiscount > 0.000001) {
        lines.push({ label: 'Desc. por línea:', amount: lineDiscount, negative: true })
      }
      if (globalDiscount > 0.000001) {
        lines.push({ label: 'Desc. global:', amount: globalDiscount, negative: true })
      }
      if (lineDiscount <= 0 && globalDiscount <= 0) {
        const legacy = receiptTotalDiscount(data)
        if (legacy > 0) lines.push({ label: 'Descuento:', amount: legacy, negative: true })
      }
      if (affectationRows.length > 1) lines.push(...affectationRows)
    } else if (affectationRows.length > 0) {
      lines.push(...affectationRows)
    } else if (netSubtotal > 0.000001) {
      lines.push({ label: 'Subtotal:', amount: netSubtotal })
    }

    if (tax > 0.000001) lines.push({ label: 'IGV:', amount: tax })
  } else if (hideBreakdownBySaleNoteSetting && !hideBreakdownByRegime && hasDiscount) {
    // Sin Subtotal / Op. gravadas / IGV, pero el descuento sigue visible: explica por qué el total
    // no es la suma de los ítems.
    if (lineDiscount > 0.000001) {
      lines.push({ label: 'Desc. por línea:', amount: lineDiscount, negative: true })
    }
    if (globalDiscount > 0.000001) {
      lines.push({ label: 'Desc. global:', amount: globalDiscount, negative: true })
    }
    if (lineDiscount <= 0 && globalDiscount <= 0) {
      const legacy = receiptTotalDiscount(data)
      if (legacy > 0) lines.push({ label: 'Descuento:', amount: legacy, negative: true })
    }
  }

  const prepDed = data.fiscal?.prepayment_deduction_total ?? 0
  if (data.fiscal?.has_prepayment_deduction && prepDed > 0.000001) {
    lines.push({ label: 'ANTICIPO:', amount: prepDed, negative: true })
  }

  // Recargo al consumo: no lleva IGV; el total ya lo incluye (subtotal e IGV no).
  const serviceCharge = roundSunat(Number(data.service_charge_amount) || 0)
  if (serviceCharge > 0.000001) {
    lines.push({ label: `${serviceChargeLabel(data.service_charge_rate)}:`, amount: serviceCharge })
  }

  lines.push({ label: 'TOTAL A PAGAR:', amount: total, bold: true })
  return lines
}

export function formatReceiptTotalAmount(
  amount: number,
  currency: string,
  opts?: { negative?: boolean },
): string {
  const sym = currency === 'USD' ? 'US$' : 'S/'
  const n = Math.abs(amount)
  const formatted = `${sym} ${formatNumber(n)}`
  return opts?.negative ? `- ${formatted}` : formatted
}

/** @deprecated Use receiptCombinedDiscount */
export function receiptGrossSubtotal(data: Pick<PrintData, 'subtotal' | 'items' | 'global_discount_amount' | 'line_discount_total'>): number {
  return roundSunat((Number(data.subtotal) || 0) + receiptCombinedDiscount(data))
}
