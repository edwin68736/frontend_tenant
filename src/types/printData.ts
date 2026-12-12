/** Estructura print_data para impresión del comprobante (web PDF o Tauri impresora POS). */
export interface PrintData {
  doc_type: string
  sunat_code: string
  series: string
  number: string
  issue_date: string
  issue_time?: string
  currency: string
  exchange_rate?: number | null
  operation_type_code?: string
  sunat_hash?: string
  qr_data: string
  /** Leyenda en letras (code 1000), ej. "SESENTA CON 00/100" */
  legend_text?: string
  client: PrintClient | null
  company: PrintCompany
  branch: PrintBranch
  items: PrintItem[]
  subtotal: number
  tax_amount: number
  total: number
  /** Recargo al consumo (ya incluido en total; subtotal e IGV no lo incluyen). */
  service_charge_amount?: number
  service_charge_rate?: number
  global_discount_amount?: number
  line_discount_total?: number
  totals_by_affectation?: Record<string, PrintAffectTotal>
  payments: PrintPayment[]
  /** Cotización: métodos de pago de referencia (cómo piensa pagar el cliente); no son pagos hechos. */
  reference_payments?: PrintPayment[]
  /** Vuelto cuando el cliente pagó de más (p. ej. efectivo). */
  change_amount?: number
  seller_name?: string
  payment_condition?: string
  credit_installments?: PrintCreditInstallment[]
  bank_accounts?: PrintBankAccount[]
  payment_wallet?: PrintPaymentWallet
  /** Información adicional fiscal (retención operativa, O/C, guías). */
  fiscal?: PrintFiscalContext
  /** Nota de crédito/débito (07/08): documento que modifica, según SUNAT. */
  affected_doc_sunat_code?: string
  affected_doc_number?: string
  /** Motivo declarado (desMotivo). */
  credit_note_reason?: string
  /** Tipo de nota: código del catálogo 09/10 y su etiqueta «01 - Anulación de la operación». */
  note_type_code?: string
  note_type_label?: string
  /** Cotización: fecha de vigencia (dd/mm/yyyy). */
  valid_until?: string
  /** Observaciones comerciales (cotización). */
  notes?: string
  /** Guía de remisión (sunat_code 09/31): datos de traslado, ausente en el resto de documentos. */
  despatch?: PrintDespatch
}

export interface PrintDespatch {
  destinatario: PrintDespatchParty
  motivo_traslado: string
  /** "Transporte público" | "Transporte privado" */
  modalidad: string
  fecha_traslado?: string
  peso_total: number
  und_peso?: string
  num_bultos?: number
  partida: PrintDespatchAddress
  llegada: PrintDespatchAddress
  vehiculo?: PrintDespatchVehicle
  choferes?: PrintDespatchDriver[]
  transportista?: PrintDespatchParty
  /** Documento relacionado (p. ej. la factura/boleta que dio origen a la guía). */
  related_doc_label?: string
  related_doc_number?: string
}

export interface PrintDespatchParty {
  doc_type?: string
  doc_number?: string
  name?: string
  address?: string
}

export interface PrintDespatchAddress {
  ubigueo?: string
  address?: string
}

export interface PrintDespatchVehicle {
  placa: string
}

export interface PrintDespatchDriver {
  doc_type?: string
  doc_number?: string
  name?: string
  licencia?: string
}

export interface PrintFiscalContext {
  purchase_order_number?: string
  fiscal_observations?: string
  guias?: PrintGuiaRef[]
  has_igv_retention?: boolean
  igv_retention_amount?: number
  net_collectible?: number
  retention_applied?: boolean
  show_terms_conditions?: boolean
  terms_text?: string
  has_detraccion?: boolean
  detraccion_good_code?: string
  detraccion_good_label?: string
  detraccion_rate_percent?: number
  detraccion_amount?: number
  detraccion_bank_account?: string
  detraccion_payment_method_code?: string
  detraccion_payment_method_label?: string
  detraccion_net_payable?: number
  /** Leyenda SUNAT (catálogo 2006) exigida en todo comprobante sujeto a detracción. */
  detraccion_legend_text?: string
  /** N° de operación del depósito de detracción (opcional, ver PayConstancyNumber en backend). */
  detraccion_pay_constancy_number?: string
  /** Campos exclusivos de 1004 (transporte de carga) — sección "DETALLE - SERVICIOS DE
   * TRANSPORTE DE CARGA" del PDF A4, igual que el sistema anterior. */
  detraccion_valor_referencial?: number
  detraccion_mtc_registro?: string
  detraccion_config_vehicular?: string
  detraccion_punto_origen?: string
  detraccion_punto_destino?: string
  detraccion_carga_efectiva_tm?: number
  detraccion_carga_util_tm?: number
  detraccion_trip_detail?: string
  has_prepayment_emit?: boolean
  prepayment_label?: string
  prepayment_affectation_group?: string
  prepayment_related_doc_type?: string
  has_prepayment_deduction?: boolean
  prepayment_deduction_total?: number
  prepayment_deductions?: PrintPrepaymentDeduction[]
}

export interface PrintPrepaymentDeduction {
  document_number: string
  related_doc_type: string
  amount: number
  total: number
}

export interface PrintGuiaRef {
  kind?: string
  number: string
}

export interface PrintPaymentWallet {
  provider: string
  phone: string
  qr_url: string
  show_on_a4: boolean
  show_on_ticket: boolean
}

export interface PrintClient {
  doc_type: string
  doc_number: string
  business_name: string
  address?: string
  /** «Departamento - Distrito» del ubigeo del cliente; se imprime después de la dirección. */
  location?: string
  email?: string
}

export interface PrintCompany {
  ruc: string
  business_name: string
  trade_name?: string
  address?: string
  /** «Departamento - Distrito» del domicilio fiscal (solo cuando la dirección impresa es la de la empresa). */
  location?: string
  phone?: string
  email?: string
  website?: string
  logo_url?: string
  additional_notes?: string
  /**
   * Discriminar IGV/valor de venta en la representación impresa. Default true.
   * En Nuevo RUS es false: la boleta muestra solo el importe total (el XML sí
   * lleva el IGV; ocultarlo en el impreso cumple el Reglamento de CP, Art. 8).
   */
  show_igv_breakdown?: boolean
  /** Solo nota de venta (SUNAT 00): mostrar razón social del emisor en el impreso. Default true. */
  show_business_name_on_sale_note?: boolean
  /** Ajuste global del tenant: imprimir también los términos y condiciones en el ticket. */
  show_terms_on_ticket?: boolean
  /** Solo nota de venta (SUNAT 00): discriminar Op. gravadas / IGV en el impreso. Default true. */
  show_igv_breakdown_on_sale_note?: boolean
  /** Tamaño del logo por formato (todos los comprobantes): pequeno | mediano | grande. */
  logo_size_ticket?: string
  logo_size_a4?: string
  /** Diseño del PDF A4 de comprobantes (slug del registro en utils/receiptA4). Vacío = por defecto. */
  pdf_a4_design?: string
}

export interface PrintBankAccount {
  name?: string
  bank_name: string
  account_number: string
  cci?: string
  currency: string
}

export interface PrintBranch {
  name: string
  address?: string
}

export interface PrintItem {
  code: string
  description: string
  unit: string
  quantity: number
  unit_price: number
  discount: number
  line_discount_subtotal?: number
  global_discount_subtotal?: number
  subtotal: number
  tax_amount: number
  total: number
  igv_affectation_type?: string
  modifiers_json?: string
  /** Nota libre de la línea, guardada en el snapshot del documento. */
  item_note?: string
  /**
   * product_id + sale_unit_id: referencia para resolver el NOMBRE comercial de la SaleUnit usada
   * en esta línea (ej. "Caja") vía productsService.getSaleUnit — Fase 7F. `unit` de arriba sigue
   * siendo el código fiscal SUNAT (ej. "BX"); ambos conceptos no se mezclan. undefined/null =
   * línea manual sin producto de catálogo, o vendida en la unidad base.
   */
  product_id?: number | null
  sale_unit_id?: number | null
  /** Contenido de la unidad de venta («12 UND»), congelado al emitir; se imprime entre paréntesis junto a la descripción. */
  pack_label?: string
  /**
   * Nombre comercial ya resuelto para esta línea (ej. "Caja"), calculado en frontend antes de
   * imprimir (ver utils/saleUnitNames.ts) — Fase 7F. No lo llena el backend. Si falta (llamador
   * que no lo resolvió), los renderizadores caen a `unit` (código SUNAT), igual que antes de esta
   * fase — cambio 100% retrocompatible.
   */
  unit_display?: string
}

export interface PrintAffectTotal {
  code: string
  description: string
  subtotal: number
  tax_amount: number
  total: number
}

export interface PrintCreditInstallment {
  installment_no: number
  due_date: string
  amount: number
  currency?: string
  status?: string
}

export interface PrintPayment {
  method: string
  amount: number
  reference?: string
}
