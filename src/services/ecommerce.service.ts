import api from './api'
import type { ProductReportRow } from './products.service'
import type { PrintData } from '@/types/printData'

export interface EcommerceSettings {
  id: number
  enabled: boolean
  store_name: string
  tagline: string
  description: string
  logo_url: string
  background_image_url: string
  whatsapp_number: string | null
  template_key: string
  primary_color: string
  secondary_color: string
  font_family: string
  card_style: string
  category_style: string
  /** Si es false, la tienda pública no muestra disponibilidad/"Agotado" ni recibe el stock real. */
  show_stock: boolean
  /** 'split' = texto + botón junto a la imagen; 'image' = solo la imagen completa a todo el ancho. */
  hero_style: HeroStyle
  /** Aviso que la tienda muestra en un modal al entrar mientras esté activo. */
  notice_enabled: boolean
  notice_message: string
  /** JSON crudo de los medios de pago (usar parsePaymentMethods). */
  payment_methods_json?: string
}

export type PaymentMethodType = 'yape' | 'plin' | 'bank' | 'cash' | 'other'

/** Medio de pago informativo que la tienda muestra al hacer el pedido (no se cobra ni valida). */
export interface PaymentMethod {
  type: PaymentMethodType
  label: string
  enabled: boolean
  holder: string
  account: string
  cci: string
  bank: string
  note: string
}

export function parsePaymentMethods(raw?: string): PaymentMethod[] {
  if (!raw) return []
  try {
    const v = JSON.parse(raw)
    return Array.isArray(v) ? (v as PaymentMethod[]) : []
  } catch {
    return []
  }
}

export type HeroStyle = 'split' | 'image'

export interface EcommerceSettingsResponse {
  data: EcommerceSettings
  resolved_whatsapp_number: string
}

export interface UpdateEcommerceSettingsInput {
  enabled?: boolean
  store_name?: string
  tagline?: string
  description?: string
  /** "" = volver a heredar el teléfono general de la empresa. */
  whatsapp_number?: string
  template_key?: string
  primary_color?: string
  secondary_color?: string
  font_family?: string
  card_style?: string
  category_style?: string
  show_stock?: boolean
  hero_style?: HeroStyle
  notice_enabled?: boolean
  notice_message?: string
  payment_methods?: PaymentMethod[]
}

export interface EcommerceSlider {
  id: number
  image_url: string
  link_url: string
  title: string
  subtitle: string
  button_text: string
  sort_order: number
  active: boolean
}

export interface SliderTextInput {
  linkUrl?: string
  title?: string
  subtitle?: string
  buttonText?: string
}

export interface EcommerceOrderItem {
  product_id: number
  name: string
  quantity: number
  unit_price: number
  /** Texto de extras elegidos (lo arma el servidor). */
  detail?: string
  presentation_id?: number
  sale_unit_id?: number
  modifier_option_ids?: number[]
}

export interface EcommerceOrder {
  id: number
  customer_name: string
  customer_phone: string
  items_json: string
  total: number
  status: 'nuevo' | 'atendido' | 'cerrado' | 'cancelado'
  notes: string
  converted_sale_id: number | null
  converted_at: string | null
  created_at: string
}

export type EcommerceOrderConvertTarget = 'nota_venta' | '01' | '03'

export interface ConvertOrderInput {
  target: EcommerceOrderConvertTarget
  series_id: number
  branch_id: number
  issue_date?: string
  contact_id?: number | null
}

export const ecommerceService = {
  // ── Admin: ajustes ───────────────────────────────────────────────
  getSettings: () => api.get<EcommerceSettingsResponse>('/api/ecommerce/settings').then(r => r.data),

  updateSettings: (input: UpdateEcommerceSettingsInput) =>
    api.put<EcommerceSettingsResponse>('/api/ecommerce/settings', input).then(r => r.data),

  uploadLogo: (file: File) => {
    const form = new FormData()
    form.append('image', file)
    return api
      .post<{ logo_url: string }>('/api/ecommerce/settings/logo', form, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      .then(r => r.data.logo_url)
  },

  uploadBackground: (file: File) => {
    const form = new FormData()
    form.append('image', file)
    return api
      .post<{ background_image_url: string }>('/api/ecommerce/settings/background', form, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      .then(r => r.data.background_image_url)
  },

  // ── Admin: sliders ───────────────────────────────────────────────
  listAdminProducts: (params: { q?: string; page?: number; per_page?: number }) =>
    api.get<{ data: EcommerceAdminProduct[]; total: number }>('/api/ecommerce/products', { params }).then(r => r.data),

  setProductOrder: (id: number, order: number | null) =>
    api.put(`/api/ecommerce/products/${id}/order`, { order }).then(r => r.data),

  setProductDiscounts: (ids: number[], mode: DiscountMode, value: number) =>
    api.post<{ data: { applied: number; skipped: string[] } }>('/api/ecommerce/products/discount', { ids, mode, value }).then(r => r.data.data),

  clearProductDiscounts: (ids: number[]) =>
    api.post<{ cleared: number }>('/api/ecommerce/products/discount/clear', { ids }).then(r => r.data),

  listSliders: () => api.get<{ data: EcommerceSlider[] }>('/api/ecommerce/sliders').then(r => r.data.data ?? []),

  createSlider: (file: File, text?: SliderTextInput) => {
    const form = new FormData()
    form.append('image', file)
    if (text?.linkUrl) form.append('link_url', text.linkUrl)
    if (text?.title) form.append('title', text.title)
    if (text?.subtitle) form.append('subtitle', text.subtitle)
    if (text?.buttonText) form.append('button_text', text.buttonText)
    return api
      .post<{ data: EcommerceSlider }>('/api/ecommerce/sliders', form, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      .then(r => r.data.data)
  },

  updateSlider: (id: number, input: { link_url?: string; title?: string; subtitle?: string; button_text?: string; active?: boolean }) =>
    api.put(`/api/ecommerce/sliders/${id}`, input).then(r => r.data),

  deleteSlider: (id: number) => api.delete(`/api/ecommerce/sliders/${id}`).then(r => r.data),

  reorderSliders: (ids: number[]) => api.post('/api/ecommerce/sliders/reorder', { ids }).then(r => r.data),

  // ── Admin: pedidos web ───────────────────────────────────────────
  listOrders: (status?: string) =>
    api
      .get<{ data: EcommerceOrder[] }>('/api/ecommerce/orders', { params: status ? { status } : {} })
      .then(r => r.data.data ?? []),

  updateOrderStatus: (id: number, status: EcommerceOrder['status']) =>
    api.put(`/api/ecommerce/orders/${id}/status`, { status }).then(r => r.data),

  getOrderPrintData: (id: number) =>
    api.get<{ print_data: PrintData }>(`/api/ecommerce/orders/${id}/print-data`).then(r => r.data.print_data),

  convertOrder: (id: number, body: ConvertOrderInput) =>
    api
      .post<{ sale: import('./sales.service').Sale; print_data?: PrintData }>(`/api/ecommerce/orders/${id}/convert`, body)
      .then(r => r.data),
}

// ── Público (tienda virtual, sin login) ────────────────────────────

export type DiscountMode = 'percent' | 'amount'

/** Fila de la vista «Productos» de Tienda virtual. */
export interface EcommerceAdminProduct {
  id: number
  code: string
  name: string
  image_url: string
  category_name: string
  sale_price: number
  min_presentation_price?: number
  /** Presentaciones o unidades de venta: el descuento en monto fijo no se permite. */
  has_options: boolean
  discount_mode?: DiscountMode
  discount_value?: number
  final_price: number
  /** Posición en la tienda; null = sin número (sale después de los numerados). */
  store_order: number | null
}

export interface PublicStoreSettings {
  store_name: string
  tagline: string
  description: string
  logo_url: string
  background_image_url: string
  whatsapp_number: string
  template_key: string
  primary_color: string
  secondary_color: string
  font_family: string
  card_style: string
  category_style: string
  /** Si es false, no mostrar disponibilidad/"Agotado" — tratar todos los productos como disponibles. */
  show_stock: boolean
  hero_style?: HeroStyle
  /** Mensaje del aviso; vacío/ausente = no mostrar modal (aviso desactivado). */
  notice?: string
  /** Datos de contacto de la empresa para el pie (cada uno puede venir vacío). */
  contact?: { address: string; phone: string; email: string }
  /** Solo los habilitados. */
  payment_methods?: PaymentMethod[]
  sliders: EcommerceSlider[]
}

export interface PublicCategory {
  id: number
  name: string
  /** Imagen de la categoría; vacía = se muestra la inicial. */
  image_url?: string
}

export interface PublicProductOptions {
  base_price: number
  presentations: { id: number; name: string; sale_price: number; stock?: number }[]
  sale_units: { id: number; name: string; price: number; conversion_factor: number; allow_fraction: boolean }[]
  base_unit_name?: string
  modifier_groups: {
    id: number
    name: string
    required: boolean
    multi_select: boolean
    options: { id: number; name: string; extra_price: number }[]
  }[]
}

export const publicEcommerceService = {
  getSettings: () => api.get<PublicStoreSettings>('/api/public/ecommerce/settings').then(r => r.data),

  listCategories: () =>
    api.get<{ data: PublicCategory[] }>('/api/public/ecommerce/categories').then(r => r.data.data ?? []),

  getPriceBounds: () =>
    api.get<{ min: number; max: number }>('/api/public/ecommerce/price-bounds').then(r => r.data),

  listProducts: (params: { q?: string; category_id?: number; min_price?: number; max_price?: number; page?: number; per_page?: number }) =>
    api
      .get<{ data: ProductReportRow[]; total?: number }>('/api/public/ecommerce/products', { params })
      .then(r => ({ data: r.data.data ?? [], total: r.data.total ?? 0 })),

  /** Imágenes del producto: la principal primero y luego la galería. */
  getProductGallery: (productId: number) =>
    api.get<{ images: string[] }>(`/api/public/ecommerce/products/${productId}/gallery`).then(r => r.data.images ?? []),

  getProductOptions: (productId: number) =>
    api.get<PublicProductOptions>(`/api/public/ecommerce/products/${productId}/options`).then(r => r.data),

  createOrder: (input: { customer_name?: string; customer_phone?: string; items: EcommerceOrderItem[] }) =>
    api
      .post<{ order_number: number; pdf_token?: string }>('/api/public/ecommerce/orders', input)
      .then(r => ({ orderNumber: r.data.order_number, pdfToken: r.data.pdf_token || '' })),
}
