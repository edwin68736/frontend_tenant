import api from './api'
import {
  clearCompanyLogoCache,
  ensureCompanyLogoDataUrl,
  getCompanyConfigCache,
  getCompanyLogoDataUrlSync,
  setCompanyConfigCache,
  setCompanyLogoFromFile,
} from '@/lib/companyConfig/store'
import { clearEscPosImageRasterCache } from '@/utils/escposRasterImage'
import { registerSessionCache } from '@/lib/branchScope/caches'

export interface CompanyConfig {
  id?: number
  business_name: string
  trade_name: string
  ruc: string
  address: string
  ubigeo?: string
  phone: string
  email: string
  website?: string
  currency: string
  tax_rate: number
  color_theme: string
  /** general | nrus — régimen tributario del contribuyente. */
  taxpayer_regime?: string
  logo_url: string
  /** Logo ya embebido por el backend: evita que cada dispositivo descargue /uploads. */
  logo_data_url?: string
  additional_notes?: string
  terms_and_conditions?: string
  /** Preferencia global: mostrar términos en ventas/cotizaciones nuevas. */
  show_terms_conditions?: boolean
  /** Ajuste global: imprimir también los términos en el ticket (PDF y ESC/POS). Default false; el A4 no depende de él. */
  show_terms_on_ticket?: boolean
  /**
   * Solo nota de venta (SUNAT 00): mostrar razón social del emisor en el impreso.
   * Si es false, se muestra nombre comercial en su lugar; sin nombre comercial,
   * la razón social se sigue mostrando igual.
   */
  show_business_name_on_sale_note?: boolean
  /** Solo nota de venta (SUNAT 00): discriminar Op. gravadas / IGV en el impreso. Default true. */
  show_igv_breakdown_on_sale_note?: boolean
  /** La empresa factura servicios a clientes del exterior (exportación: operaciones 0201/0202/0208). Apagado por defecto. */
  exports_enabled?: boolean
  /** Tamaño del logo en TODOS los comprobantes, separado por formato: pequeno | mediano | grande. */
  logo_size_ticket?: string
  logo_size_a4?: string
  /** Diseño del PDF A4 de comprobantes (slug: modern | classic). Ausente = backend sin esta función. */
  pdf_a4_design?: string
  wallet_provider?: string
  wallet_phone?: string
  wallet_qr_url?: string
  wallet_show_on_a4?: boolean
  wallet_show_on_ticket?: boolean
  /** JSON string o array de IDs de cuentas visibles en ticket/PDF. */
  receipt_bank_account_ids?: string | number[]
  detraction_bn_account?: string
  detraction_default_payment_method?: string
  /** Recargo al consumo (DL 25988): activado por el tenant. Ausente = backend sin esta función. */
  service_charge_enabled?: boolean
  /** % del recargo sobre el valor de venta sin IGV (0 < % ≤ 13). Default 10. */
  service_charge_rate?: number
}

/** Capacidades resueltas por el backend según el régimen tributario del tenant. */
export interface TenantCapabilities {
  allowed_sale_doc_codes?: string[]
  can_emit_factura?: boolean
  can_emit_boleta?: boolean
  can_emit_nota_credito?: boolean
  can_emit_nota_debito?: boolean
  show_igv_breakdown?: boolean
  default_operation_type?: string
}

export interface SunatConfig {
  sunat_enabled: boolean
  sunat_env_mode?: string
  sunat_sol_user?: string
  tax_rate: number
  igv_regime: string
  tax_benefit_zone: boolean
  /** general | nrus — régimen tributario del contribuyente. */
  taxpayer_regime?: string
  capabilities?: TenantCapabilities
}

/**
 * ¿El tenant puede emitir Factura (01)? Los frontends consumen esta capacidad
 * resuelta por el backend; NO reimplementan reglas del régimen. Default true
 * (retro-compatible: tenants/respuestas sin capabilities se comportan como antes).
 */
export function tenantCanEmitFactura(sunat?: SunatConfig | null): boolean {
  return sunat?.capabilities?.can_emit_factura !== false
}

export interface InvoicingSettings {
  send_mode: 'sunat_direct' | 'pse' | string
  fiscal_enabled: boolean
  connection_status?: string
}

/** Avisa (identidad de sucursal cacheada, vistas previas) que las sucursales cambiaron. */
function notifyBranchesUpdated<T>(value: T): T {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('branches-updated'))
  return value
}

export interface BranchRow {
  id: number
  name: string
  /** Nombre comercial con el que emite esta sucursal. Vacío = el de la empresa. */
  trade_name?: string
  address: string
  phone: string
  fiscal_domicile_code?: string
  /** Distrito (6 dígitos) de la dirección de la sucursal; se imprime «Departamento - Distrito» después de ella. */
  ubigeo?: string
  is_main: boolean
  active?: boolean
  /** Logo propio de la sucursal. Vacío = usa el logo global de la empresa (logo_url arriba). */
  logo_url?: string
  /** Logo de la sucursal ya embebido por el backend (mismo mecanismo que logo_data_url global). */
  logo_data_url?: string
}

export interface SeriesDocumentType {
  id: string
  doc_type: string
  label: string
  document_code: string
  category: string
  category_label: string
  series_prefix_hint: string
  electronic: boolean
  sunat_numbering: boolean
  form_selectable?: boolean
  restaurant_form?: boolean
  requires_sunat?: boolean
}

export interface SeriesDocumentTypesResponse {
  types: SeriesDocumentType[]
  categoryLabels: Record<string, string>
}

export interface SeriesRow {
  id: number
  branch_id: number
  branch_name?: string
  doc_type: string
  series: string
  current_number: number
  correlative?: number
  category: string
  active?: boolean
  sunat_code?: string
  /** Comprobante preferido al iniciar una venta en esta sucursal (solo nota de venta/boleta/factura). */
  is_default?: boolean
  locked?: boolean
  can_delete?: boolean
  usage_table?: string
  usage_count?: number
  usage_reason?: string
}

let configInFlight: Promise<CompanyConfig> | null = null

// El caché de config (logo incluido) vive en localStorage sin expirar nunca por sí
// solo: un dispositivo que ya tenía una sesión abierta antes de que se cambiara el
// logo en OTRA PC se quedaba sirviendo ese caché viejo para siempre (getConfig solo
// pega al backend si no hay caché o si se pasa `force`, y `force` únicamente lo
// dispara el propio flujo de edición en el dispositivo donde se edita). Por eso el
// logo "solo se ve en la PC donde se cambió". Para no perder la carga instantánea
// desde caché pero sí llegar a ver cambios hechos en otro dispositivo, se revalida
// una vez en segundo plano por carga de la app (stale-while-revalidate).
let revalidatedThisLoad = false

// Al cerrar sesión la config en vuelo y la marca de "ya revalidé" no deben pasar al siguiente usuario/empresa.
registerSessionCache('companyServiceState', () => {
  configInFlight = null
  revalidatedThisLoad = false
})

export const companyService = {
  /**
   * Config del tenant. Se cachea al primer fetch (login) y se sirve desde caché;
   * solo consulta al backend si no hay caché o si `force` es true. Las ediciones
   * (updateConfig / uploadLogo / deleteLogo) refrescan el caché. Además, la primera
   * vez que se sirve desde caché en cada carga de la app se dispara un refresh en
   * segundo plano (sin bloquear al llamador) para traer cambios hechos en otra PC
   * (p. ej. el logo).
   */
  getConfig: (opts?: { force?: boolean }): Promise<CompanyConfig> => {
    if (!opts?.force) {
      const cached = getCompanyConfigCache()
      if (cached) {
        // Reintenta el logo si el caché de config existe pero el data URL no
        // (p. ej. tras recargar la app o si el primer intento falló).
        const cachedLogo = cached.logo_data_url || cached.logo_url
        if (!getCompanyLogoDataUrlSync(cachedLogo)) void ensureCompanyLogoDataUrl(cachedLogo)
        if (!revalidatedThisLoad) {
          revalidatedThisLoad = true
          void companyService.getConfig({ force: true }).catch(() => {
            /* revalidación en segundo plano: si falla, se sigue sirviendo el caché */
          })
        }
        return Promise.resolve(cached)
      }
      if (configInFlight) return configInFlight
    }
    const req = api
      .get<CompanyConfig>('/api/company/config')
      .then((r) => {
        setCompanyConfigCache(r.data)
        // Si el backend lo mandó embebido, se cachea sin salir a la red; si no, se descarga.
        void ensureCompanyLogoDataUrl(r.data.logo_data_url || r.data.logo_url)
        return r.data
      })
      .finally(() => {
        configInFlight = null
      })
    configInFlight = req
    return req
  },
  updateConfig: (data: Partial<CompanyConfig>) =>
    api.put('/api/company/config', data).then(async (r) => {
      const body = r.data as { data?: CompanyConfig } & Partial<CompanyConfig>
      // Preferir config fresca del servidor (evita UI con datos locales desfasados).
      let fresh: CompanyConfig
      if (body?.data && typeof body.data === 'object') {
        fresh = body.data
      } else {
        try {
          fresh = await companyService.getConfig({ force: true })
        } catch {
          fresh = body as CompanyConfig
        }
      }
      setCompanyConfigCache(fresh)
      void ensureCompanyLogoDataUrl(fresh.logo_url)
      clearEscPosImageRasterCache() // el logo pudo cambiar (URL estable): invalidar raster cacheado
      return fresh
    }),
  updateReceiptWallet: (data: {
    wallet_provider: string
    wallet_phone: string
    wallet_qr_url: string
    wallet_show_on_a4: boolean
    wallet_show_on_ticket: boolean
    receipt_bank_account_ids?: number[]
  }) => api.put<{ success: boolean; data?: CompanyConfig }>('/api/company/receipt-wallet', data).then((r) => {
    // Refrescar la caché con la config fresca del backend: sin esto el wallet/QR no llega a las
    // previsualizaciones ni a los PDF (leen getCompanyConfigCache) y la vista de ajustes muestra
    // datos viejos al reabrir (getConfig sirve desde caché de localStorage).
    if (r.data?.data) setCompanyConfigCache(r.data.data)
    clearEscPosImageRasterCache() // el QR de wallet pudo cambiar
    return r.data
  }),

  /** Sube QR a disco del tenant (VPS: volumen /app/uploads). Devuelve URL /uploads/... */
  uploadReceiptWalletQr: (file: File) => {
    const fd = new FormData()
    fd.append('image', file)
    return api
      .post<{ success: boolean; wallet_qr_url: string }>('/api/company/receipt-wallet/qr', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      .then((r) => r.data)
  },

  /** Sube logo a disco del tenant. Devuelve URL /uploads/tenants/{RUC}/company/logo.* */
  uploadLogo: (file: File) => {
    const fd = new FormData()
    fd.append('image', file)
    return api
      .post<{ success: boolean; logo_url: string; data: CompanyConfig }>('/api/company/logo', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      .then((r) => {
        if (r.data?.data) setCompanyConfigCache(r.data.data)
        // Usa el File local para el data URL (sin red ni CORS); si falla, se re-descarga.
        const url = r.data?.logo_url || r.data?.data?.logo_url || ''
        if (url) void setCompanyLogoFromFile(file, url)
        clearEscPosImageRasterCache() // logo nuevo en URL estable: invalidar raster cacheado
        return r.data
      })
  },

  deleteLogo: () =>
    api.delete<{ success: boolean; data: CompanyConfig }>('/api/company/logo').then((r) => {
      if (r.data?.data) setCompanyConfigCache(r.data.data)
      clearCompanyLogoCache()
      clearEscPosImageRasterCache()
      return r.data
    }),
  getSunat: () => api.get<SunatConfig>('/api/company/sunat').then((r) => r.data),
  getInvoicing: () => api.get<InvoicingSettings>('/api/company/invoicing').then((r) => r.data),
  updateSunat: (data: Pick<SunatConfig, 'tax_rate' | 'igv_regime' | 'tax_benefit_zone'>) =>
    api.put('/api/company/sunat', data).then((r) => r.data),
  listBranches: (): Promise<BranchRow[]> =>
    api.get<{ data: BranchRow[] }>('/api/company/branches').then((r) => r.data.data ?? []),
  createBranch: (data: {
    name: string
    trade_name?: string
    address: string
    phone: string
    fiscal_domicile_code?: string
    ubigeo?: string
    is_main: boolean
  }) => api.post('/api/company/branches', data).then((r) => notifyBranchesUpdated(r.data)),
  updateBranch: (id: number, data: Partial<BranchRow>) =>
    api.put(`/api/company/branches/${id}`, data).then((r) => notifyBranchesUpdated(r.data)),
  deleteBranch: (id: number) => api.delete(`/api/company/branches/${id}`).then((r) => notifyBranchesUpdated(r.data)),
  /** Sube el logo propio de una sucursal. Devuelve URL /uploads/tenants/{RUC}/company/branches/{id}/logo.* */
  uploadBranchLogo: (branchId: number, file: File) => {
    const fd = new FormData()
    fd.append('image', file)
    return api
      .post<{ success: boolean; logo_url: string; data: BranchRow }>(
        `/api/company/branches/${branchId}/logo`,
        fd,
        { headers: { 'Content-Type': 'multipart/form-data' } },
      )
      .then((r) => {
        clearEscPosImageRasterCache() // logo nuevo en URL estable: invalidar raster cacheado
        return notifyBranchesUpdated(r.data)
      })
  },
  deleteBranchLogo: (branchId: number) =>
    api.delete<{ success: boolean; data: BranchRow }>(`/api/company/branches/${branchId}/logo`).then((r) => {
      clearEscPosImageRasterCache()
      return notifyBranchesUpdated(r.data)
    }),
  /**
   * Series del tenant. Devuelve SOLO las activas: una serie desactivada no debe poder
   * elegirse al emitir. `include_inactive` es para la pantalla de configuración, que
   * necesita listarlas todas para poder reactivarlas.
   */
  listSeries: (params?: {
    branch_id?: number
    category?: string
    include_inactive?: boolean
  }): Promise<SeriesRow[]> =>
    api.get<{ data: SeriesRow[] }>('/api/company/series', { params }).then((r) => r.data.data ?? []),
  listSeriesDocumentTypes: (): Promise<SeriesDocumentTypesResponse> =>
    api.get<{ data: SeriesDocumentType[]; category_labels: Record<string, string> }>('/api/company/series/document-types').then((r) => ({
      types: r.data.data ?? [],
      categoryLabels: r.data.category_labels ?? {},
    })),
  createSeries: (data: { branch_id: number; doc_type: string; series: string; correlative?: number; is_default?: boolean }) =>
    api.post('/api/company/series', data).then((r) => r.data),
  updateSeries: (
    id: number,
    data: {
      series: string
      active: boolean
      doc_type: string
      correlative?: number
      is_default?: boolean
    },
  ) => api.put(`/api/company/series/${id}`, data).then((r) => r.data),
  /** Atajo de un clic: marca esta serie como el comprobante por defecto de su sucursal. */
  setDefaultSeries: (id: number) => api.put(`/api/company/series/${id}/default`).then((r) => r.data),
  deleteSeries: (id: number) => api.delete(`/api/company/series/${id}`).then((r) => r.data),
}
