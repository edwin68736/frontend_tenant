import api from './api'
import { resolvePublicAssetUrl } from '@/config/apiBaseUrl'

export interface ContactPerson {
  id?: number
  contact_id?: number
  name: string
  phone?: string
  email?: string
  relationship?: string
}

/** Dirección de un cliente/proveedor (varias por contacto, una principal). */
export interface ContactAddress {
  /** Ausente o 0 en la «principal virtual» de un contacto que aún no tiene filas propias. */
  id?: number
  contact_id?: number
  label: string
  address: string
  ubigeo: string
  /** País (ISO alfa-2); vacío = Perú. */
  country?: string
  is_primary: boolean
}

export interface ContactAddressInput {
  id?: number
  label?: string
  address: string
  ubigeo?: string
  country?: string
  is_primary?: boolean
}

export interface Contact {
  id: number
  type: 'customer' | 'supplier' | 'both'
  doc_type: string
  doc_number: string
  business_name: string
  trade_name: string
  address: string
  ubigeo: string
  /** País (ISO alfa-2) de un cliente extranjero; vacío = Perú. */
  country?: string
  phone: string
  email: string
  photo_url?: string
  contact_persons?: ContactPerson[]
  /** Solo en la ficha (GET /contacts/:id): todas las direcciones, la principal primero. `address`/`ubigeo` son las de la principal. */
  addresses?: ContactAddress[]
  es_agente_de_retencion?: boolean
  es_agente_de_percepcion?: boolean
  es_agente_de_percepcion_combustible?: boolean
  es_buen_contribuyente?: boolean
  /** «Cliente por defecto (Varios)»: no tiene perfil de compras/deuda. */
  is_default_walkin?: boolean
  credit_limit?: number
  credit_days?: number
  credit_block_overdue?: boolean
  active: boolean
}

export interface ContactPersonInput {
  name: string
  phone?: string
  email?: string
  relationship?: string
}

export interface CreateContactInput {
  type: 'customer' | 'supplier' | 'both'
  doc_type: string
  doc_number: string
  business_name: string
  trade_name?: string
  address?: string
  ubigeo?: string
  country?: string
  phone?: string
  email?: string
  photo_url?: string
  contact_persons?: ContactPersonInput[]
  /** Lista COMPLETA de direcciones (la principal es la marcada). Si se omite, `address`/`ubigeo`/`country` solo actualizan la principal. */
  addresses?: ContactAddressInput[]
  es_agente_de_retencion?: boolean
  es_agente_de_percepcion?: boolean
  es_agente_de_percepcion_combustible?: boolean
  es_buen_contribuyente?: boolean
  /** Política de crédito (solo clientes). Omitidos = no se cambian. credit_limit en SOLES, 0 = sin límite. */
  credit_limit?: number
  credit_days?: number
  credit_block_overdue?: boolean
}

export type ContactBulkImportResult = {
  created: number
  updated: number
  failed: { row: number; name: string; error: string }[]
}

export interface ProfileCurrencyPurchases {
  currency: string
  count: number
  total: number
  avg_ticket: number
  credit_notes: number
  net: number
}

export interface ProfilePurchaseRef {
  sale_id: number
  number: string
  doc_type: string
  date: string
  total: number
  currency: string
}

export interface ContactProfileDebtCurrency {
  currency: string
  direct_due: number
  overdue: number
  count_open: number
  count_overdue: number
}

/** Respuesta de GET /api/contacts/:id/profile. `purchases` / `debt` solo vienen si el usuario tiene el permiso de esa sección. */
export interface ContactProfile {
  contact: Contact
  access: { sales: boolean; receivables: boolean; collect: boolean }
  /** Sucursal con la que se calcularon compras y deuda (0 = todas). */
  branch_id: number
  is_walkin: boolean
  purchases?: {
    by_currency: ProfileCurrencyPurchases[]
    first?: ProfilePurchaseRef
    last?: ProfilePurchaseRef
  }
  debt?: {
    by_currency: ContactProfileDebtCurrency[]
    total_due_pen: number
    spot_pending: number
    next_due_date?: string
    max_days_overdue: number
    aging: { currency: string; not_due: number; d1_30: number; d31_60: number; d61_90: number; d90_plus: number }[]
    rate_missing_count: number
    rate_estimated_count: number
  }
}

/** Respuesta de GET /api/contacts/:id/activity. Cada bloque falta si el usuario no tiene el permiso de su módulo. */
export interface ContactActivity {
  branch_id: number
  payments?: { date: string; sale_id: number; sale_number: string; method: string; amount: number; currency: string; reference: string }[]
  prepayments?: { sale_id: number; number: string; balance: number; original: number; currency: string }[]
  top_products?: { product_id?: number; description: string; unit: string; quantity: number; purchases: number; last_date: string }[]
  quotations?: { id: number; number: string; issue_date: string; valid_until?: string; total: number; currency: string; status: string }[]
  despatches?: { id: number; number: string; issue_date: string; status: string; sale_id?: number }[]
}

export const contactsService = {
  activity: (id: number, branchId?: number) =>
    api
      .get<{ data: ContactActivity }>(`/api/contacts/${id}/activity`, { params: branchId !== undefined ? { branch_id: branchId } : undefined })
      .then((r) => r.data.data),

  profile: (id: number, branchId?: number) =>
    api
      .get<{ data: ContactProfile }>(`/api/contacts/${id}/profile`, { params: branchId !== undefined ? { branch_id: branchId } : undefined })
      .then((r) => r.data.data),

  /** Alta masiva desde Excel. Si el documento ya existe, actualiza en vez de duplicar. */
  bulkImport: (items: unknown[]) =>
    api
      .post<{ success: boolean; data: ContactBulkImportResult }>('/api/contacts/bulk-import', { items })
      .then((r) => r.data.data),

  list: (q = '', type = '', status: 'active' | 'inactive' | 'all' = 'active') =>
    api.get<{ data?: Contact[] }>('/api/contacts', {
      params: { q, type: type || undefined, status: status === 'active' ? undefined : status },
    }).then(r => {
      const raw = r.data
      return Array.isArray(raw) ? raw : (raw?.data ?? [])
    }),

  getDefault: (): Promise<Contact | null> =>
    api.get<{ data: Contact }>('/api/contacts/default').then(r => r.data?.data ?? null).catch(() => null),

  get: (id: number) =>
    api.get<{ data: Contact }>(`/api/contacts/${id}`).then(r => r.data.data ?? r.data),

  create: (data: CreateContactInput) =>
    api.post<{ data: Contact }>('/api/contacts', data).then(r => r.data.data),

  update: (id: number, data: Partial<CreateContactInput>) =>
    api.put<{ data: Contact }>(`/api/contacts/${id}`, data).then(r => r.data.data ?? r.data),

  delete: (id: number) =>
    api.delete(`/api/contacts/${id}`).then(r => r.data),

  toggle: (id: number) =>
    api.patch(`/api/contacts/${id}/toggle`).then(r => r.data),

  uploadPhoto: (contactId: number, file: File) => {
    const form = new FormData()
    form.append('image', file)
    return api
      .post<{ photo_url: string }>(`/api/contacts/${contactId}/photo`, form, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      .then(r => r.data.photo_url)
  },
}

export function getContactPhotoUrl(url: string | null | undefined): string {
  return resolvePublicAssetUrl(url)
}
