import type { PrintData } from '@/types/printData'

/**
 * Términos y condiciones a imprimir en el comprobante formato TICKET (PDF y ESC/POS), o null.
 *
 * Reglas: la venta debe llevar los términos activados (como en el A4) Y el tenant debe tener
 * encendido el ajuste global «Imprimir también en ticket» (apagado por defecto). El A4 no pasa por
 * aquí: siempre depende solo de la casilla de la venta.
 */
export function ticketTermsText(data: PrintData): string | null {
  if (!data.company?.show_terms_on_ticket) return null
  const f = data.fiscal
  if (!f?.show_terms_conditions) return null
  const text = f.terms_text?.trim()
  return text || null
}
