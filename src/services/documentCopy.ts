import api from './api'
import type { QuotationItem } from './quotations.service'

/** Línea del borrador de «Duplicar»: forma de línea de cotización más el precio de catálogo vigente (soles). */
export interface CopyDraftItem extends QuotationItem {
  catalog_price_pen?: number | null
  catalog_price_includes_igv?: boolean
  /** Producto de catálogo cuyo precio vigente no se pudo calcular (p. ej. un extra retirado). */
  price_unresolved?: boolean
}

export interface CopyDraft {
  source: { kind: 'quotation' | 'sale'; id: number; number: string }
  header: {
    contact_id: number | null
    contact_missing: boolean
    currency: string
    notes: string
    show_terms_conditions: boolean
    global_discount_mode?: 'percent' | 'amount' | ''
    global_discount_value: number
    payment_methods_json?: string
    validity_days: number
    had_service_charge: boolean
  }
  items: CopyDraftItem[] | null
  skipped: { description: string; quantity: number; reason: string }[] | null
}

export const documentCopyService = {
  quotation: (id: number) => api.get<CopyDraft>(`/api/quotations/${id}/copy`).then((r) => r.data),
  notaVenta: (id: number) => api.get<CopyDraft>(`/api/sales/${id}/copy`).then((r) => r.data),
}
