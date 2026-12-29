/**
 * Catálogos SUNAT para facturación electrónica (Anexo 8).
 * Filtros y validaciones deben usar códigos, no nombres.
 */

/** Catálogo 01 — Tipo de comprobante. 00 = no enviable a SUNAT (ej. Nota de venta). */
export const SUNAT_TIPO_COMPROBANTE: Record<string, string> = {
  '00': 'N. Venta',
  '01': 'Factura',
  '02': 'Recibo por Honorarios',
  '03': 'Boleta',
  '04': 'Liquidación de Compra',
  '07': 'Nota de Crédito',
  '08': 'Nota de Débito',
  '09': 'Guía de Remisión',
  '31': 'Guía Transportista',
  '20': 'Comprobante de Retención',
  'QT': 'COTIZACIÓN',
}

/** Catálogo 51 — Tipo de operación (tipoOperacion en payload). */
export const SUNAT_TIPO_OPERACION: Record<string, string> = {
  '0101': 'Venta interna',
  '0104': 'Venta interna – Anticipos',
  '0200': 'Exportación de bienes',
  '0201': 'Exportación de servicios',
  '0202': 'Exportación de servicios – Hospedaje a no domiciliados',
  '0208': 'Exportación de servicios – Realizados parcialmente en el extranjero',
  '0401': 'Ventas no domiciliados',
  '1001': 'Operación sujeta a detracción',
  '2001': 'Operación sujeta a percepción',
}

/** Código por defecto para venta interna (Factura y Boleta). */
export const SUNAT_TIPO_OPERACION_VENTA_INTERNA = '0101'

/** Operación de emisión de comprobante por anticipo (cat. 51). */
export const SUNAT_TIPO_OPERACION_ANTICIPOS = '0104'

/** Operación sujeta a detracción (solo factura 01). */
export const SUNAT_TIPO_OPERACION_DETRACCION = '1001'

/** Ventas a cliente no domiciliado sin RUC peruano que no califica como exportación (solo factura 01). */
export const SUNAT_TIPO_OPERACION_NO_DOMICILIADOS = '0401'

/** Detracción por servicio de transporte de carga por vía terrestre (Res. 073-2006-SUNAT),
 * código de bien 027 exclusivo — solo factura (01). */
export const SUNAT_TIPO_OPERACION_TRANSPORTE_CARGA = '1004'

/** Exportación de servicios (cliente del exterior, sin IGV): factura o boleta. Solo si la empresa la habilitó (exports_enabled). */
export const SUNAT_TIPO_OPERACION_EXPORT_SERVICIOS = '0201'
export const SUNAT_TIPO_OPERACION_EXPORT_HOSPEDAJE = '0202'
export const SUNAT_TIPO_OPERACION_EXPORT_PARCIAL = '0208'

export function isExportOperation(code: string | null | undefined): boolean {
  return (
    code === SUNAT_TIPO_OPERACION_EXPORT_SERVICIOS ||
    code === SUNAT_TIPO_OPERACION_EXPORT_HOSPEDAJE ||
    code === SUNAT_TIPO_OPERACION_EXPORT_PARCIAL
  )
}

/** Opciones de exportación en Nuevo Comprobante, con nombres simples para el cajero. */
export const EXPORT_OPERATION_OPTIONS: { code: string; label: string }[] = [
  { code: SUNAT_TIPO_OPERACION_EXPORT_SERVICIOS, label: 'Exportación – Servicio a cliente del exterior' },
  { code: SUNAT_TIPO_OPERACION_EXPORT_HOSPEDAJE, label: 'Exportación – Hospedaje a extranjero' },
  { code: SUNAT_TIPO_OPERACION_EXPORT_PARCIAL, label: 'Exportación – Servicio realizado en parte en el exterior' },
]

/** Opciones habilitadas en Nuevo Comprobante. 1001, 0401 y 1004 solo con factura (01). */
export const SALES_OPERATION_TYPE_OPTIONS: { code: string; label: string }[] = [
  { code: SUNAT_TIPO_OPERACION_VENTA_INTERNA, label: 'Venta interna' },
  { code: SUNAT_TIPO_OPERACION_DETRACCION, label: 'Operación sujeta a detracción' },
  { code: SUNAT_TIPO_OPERACION_NO_DOMICILIADOS, label: 'Ventas no domiciliados' },
  { code: SUNAT_TIPO_OPERACION_TRANSPORTE_CARGA, label: 'Detracción – Transporte de carga' },
]

/** Orden en POS: 00 (N. Venta), 03 (Boleta), 01 (Factura). */
export const POS_SUNAT_CODE_ORDER = ['00', '03', '01']

/**
 * Monto máximo en soles con cliente doc. tipo 0 (sin RUC) según SUNAT.
 * Aplica SOLO a la boleta (03), que se declara. La nota de venta (00) es un documento
 * interno que no llega a SUNAT y no hereda este tope (mismo criterio que el backend:
 * internal/sales/service/sale_service.go).
 */
export const SUNAT_MAX_MONTO_CLIENTE_SIN_RUC = 700

/** Longitud del RUC en Perú (dígitos). */
export const SUNAT_RUC_LENGTH = 11

/** Catálogo 59 — Medios de pago SUNAT (solo referencia; el sistema envía siempre forma de pago Contado). */
export const SUNAT_MEDIO_PAGO: Record<string, string> = {
  '001': 'Depósito en cuenta',
  '002': 'Giro',
  '003': 'Transferencia de fondos',
  '005': 'Tarjeta de débito',
  '006': 'Tarjeta de crédito',
  '008': 'Efectivo (sin obligación medio de pago)',
  '009': 'Efectivo',
  '999': 'Otros medios de pago',
}

/** Métodos de pago internos del tenant (control de caja, reportes). Etiquetas para UI. */
export const INTERNAL_PAYMENT_METHOD_LABELS: Record<string, string> = {
  efectivo: 'Efectivo',
  cash: 'Efectivo',
  yape: 'Yape',
  plin: 'Plin',
  tarjeta: 'Tarjeta',
  transferencia: 'Transferencia',
}

/** Obtiene la etiqueta de un método de pago interno. */
export function getInternalPaymentMethodLabel(method: string): string {
  return INTERNAL_PAYMENT_METHOD_LABELS[method?.toLowerCase() ?? ''] ?? method ?? ''
}

/** Etiqueta para método de pago: prioriza interno, luego SUNAT (legacy). */
export function getMedioPagoLabel(code: string): string {
  const c = code?.trim() ?? ''
  return getInternalPaymentMethodLabel(c) || SUNAT_MEDIO_PAGO[c] || c
}

/** Catálogo 06 — Tipo de documento de identidad del cliente (client.tipoDoc). */
export const SUNAT_TIPO_DOC_IDENTIDAD: Record<string, string> = {
  '0': 'DOC.TRIB.NO.DOM.SIN.RUC',
  '1': 'Documento Nacional de Identidad',
  '4': 'Carnet de extranjería',
  '6': 'Registro Unico de Contributentes',
  '7': 'Pasaporte',
}

/** Lista para selects (documento del cliente): código, label completo y shortLabel para UI. */
export const SUNAT_TIPO_DOC_IDENTIDAD_LIST: { code: string; label: string; shortLabel: string }[] = [
  { code: '0', label: 'DOC.TRIB.NO.DOM.SIN.RUC', shortLabel: 'Sin RUC' },
  { code: '1', label: 'Documento Nacional de Identidad', shortLabel: 'DNI' },
  { code: '4', label: 'Carnet de extranjería', shortLabel: 'C.E.' },
  { code: '6', label: 'Registro Unico de Contributentes', shortLabel: 'RUC' },
  { code: '7', label: 'Pasaporte', shortLabel: 'Pasaporte' },
]

export function getTipoComprobanteLabel(code: string): string {
  return SUNAT_TIPO_COMPROBANTE[code] ?? code
}

export function isElectronicSunatCode(code?: string | null): boolean {
  const c = String(code ?? '').trim()
  return c === '01' || c === '03'
}

/** Guía de remisión remitente (09) o transportista (31). */
export function isGuiaSunatCode(code?: string | null): boolean {
  const c = String(code ?? '').trim()
  return c === '09' || c === '31'
}

/** Nota de crédito (07) o de débito (08). */
export function isCreditOrDebitNote(sunatCode?: string | null, docType?: string | null): boolean {
  const c = String(sunatCode ?? '').trim()
  if (c === '07' || c === '08') return true
  const dt = String(docType ?? '').toUpperCase()
  return dt === 'NOTA_CREDITO' || dt === 'NOTA_DEBITO'
}

/** Tipo del comprobante que la nota modifica (catálogo 01). */
export function getAffectedDocSunatLabel(code?: string | null): string {
  const c = String(code ?? '').trim()
  if (SUNAT_TIPO_COMPROBANTE[c]) return SUNAT_TIPO_COMPROBANTE[c]
  if (c === '01') return 'FACTURA ELECTRÓNICA'
  if (c === '03') return 'BOLETA DE VENTA ELECTRÓNICA'
  return c || '—'
}

export function getTipoDocIdentidadLabel(code: string): string {
  if (!code) return ''
  const c = String(code).trim()
  if (SUNAT_TIPO_DOC_IDENTIDAD[c]) return SUNAT_TIPO_DOC_IDENTIDAD[c]
  // Compatibilidad con códigos legacy en BD
  if (c === '11') return 'Carnet de extranjería'
  return code
}

/** Etiqueta corta para tablas y listados (DNI, RUC, Pasaporte, etc.). */
export function getTipoDocIdentidadShortLabel(code: string): string {
  const c = toTipoDocIdentidadCode(code)
  const item = SUNAT_TIPO_DOC_IDENTIDAD_LIST.find(d => d.code === c)
  if (item) return item.shortLabel
  if (c === '11') return 'C.E.'
  return c
}

/**
 * Formato compacto: "DNI: 12345678", "RUC: 20123456789".
 * Código 0 (sin RUC / no domiciliado): solo el número, sin prefijo.
 */
export function formatTipoDocIdentidadDisplay(code: string, docNumber?: string): string {
  const c = toTipoDocIdentidadCode(code)
  const num = (docNumber ?? '').trim()
  if (c === '0') return num
  const short = getTipoDocIdentidadShortLabel(c)
  if (!num) return short
  return `${short}: ${num}`
}

/** Normaliza valor legacy (RUC, DNI, etc.) a código SUNAT para el select. */
export function toTipoDocIdentidadCode(value: string): string {
  if (!value) return '6'
  const u = value.toUpperCase().trim()
  if (u === 'RUC') return '6'
  if (u === 'DNI') return '1'
  // Texto libre guardado en datos antiguos: "Carnet de extranjería", con o sin tilde, etc.
  if (u === 'CE' || u === 'C.E.' || u.startsWith('CARNET')) return '4'
  if (u === 'PASAPORTE') return '7'
  if (u === 'OTROS' || u === 'OTRO' || u === 'DOC.TRIB.NO.DOM.SIN.RUC') return '0'
  if (value === '11') return '4' // legacy: carnet extranjería 11 → 4
  if (SUNAT_TIPO_DOC_IDENTIDAD[value]) return value
  return value
}

/**
 * Catálogo 20 — Motivos de traslado que el formulario de guías soporta hoy. El formulario los
 * presenta en lenguaje de negocio (ver despatchModel.MOTIVOS); el usuario no ve los códigos.
 */
export const SUNAT_MOTIVO_TRASLADO: { code: string; label: string }[] = [
  { code: '01', label: 'Venta' },
  { code: '02', label: 'Compra' },
  { code: '04', label: 'Traslado entre establecimientos' },
  { code: '06', label: 'Devolución' },
  { code: '13', label: 'Otros' },
]

/** Catálogo 18 — Modalidad de traslado. */
export const SUNAT_MODALIDAD_TRASLADO: { code: string; label: string }[] = [
  { code: '01', label: 'Transporte público' },
  { code: '02', label: 'Transporte privado' },
]
