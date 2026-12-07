import api from './api'

export interface OpenCashSessionRow {
  id: number
  branch_id: number
  user_id: number
  user_name: string
  opening_balance: number
  current_balance: number
  opened_at: string
  register_code?: string | null
  register_name?: string | null
}

export interface CashSession {
  id: number
  branch_id: number
  register_code?: string | null
  register_name?: string | null
  branch_name?: string
  opened_by: number
  user_id?: number
  opening_balance: number
  closing_balance: number | null
  expected_balance: number | null
  difference: number | null
  arqueo_json?: string | null
  status: 'open' | 'closed'
  opened_at: string
  closed_at: string | null
  notes?: string
  /** Sin movimientos ni ventas: se puede eliminar sin perder nada. */
  empty?: boolean
  /** Solo presentes en el listado de historial (GET /cashbank/sessions, ListSessionsEnriched). */
  opened_by_name?: string
  closed_by_name?: string
  total_income?: number
  total_expense?: number
  /** Saldo con TODOS los métodos de pago (no solo efectivo como total_income/total_expense) —
   *  mismo número que SessionBalanceSummary.total / la tarjeta "Total de la sesión" en pantalla. */
  total?: number
}

export interface CashMovement {
  id: number
  /** "cash" (tenant_cash_movements) o "bank" (tenant_bank_movements, manual no efectivo — Yape/
   *  Plin/transferencia/tarjeta). Ambas tablas tienen su propia secuencia de IDs, así que este
   *  dato es obligatorio para reverseMovement: sin él, el mismo `id` podría referirse a dos
   *  movimientos distintos. */
  kind: 'cash' | 'bank'
  cash_session_id: number
  type: 'income' | 'expense'
  category: string
  reference: string
  amount: number
  notes?: string
  created_at: string
  payment_method?: string
  user_id?: number
  sale_id?: number | null
  purchase_id?: number | null
  /** Proveedor/cliente vinculado a mano (típico en un egreso a proveedor sin compra registrada
   *  todavía) — nulo en movimientos de venta/compra, que ya se vinculan por sale_id/purchase_id. */
  contact_id?: number | null
  /** Si ESTE movimiento es la reversión de otro, el id del original (del mismo kind). */
  reversal_of_id?: number | null
}

export interface BankAccount {
  id: number
  name: string
  bank_name: string
  account_number: string
  /** Código de Cuenta Interbancario (opcional). */
  cci?: string
  currency: string
  balance: number
  type: string
  payment_method: string
  active: boolean
  /** Banco del catálogo (bank_name conserva su nombre). */
  bank_id?: number | null
}

export interface BankMovement {
  id: number
  account_id: number
  type: 'credit' | 'debit'
  description: string
  reference: string
  amount: number
  date: string
  created_at: string
  /** Vínculo tipado al documento de origen (venta/compra), cuando aplica. */
  sale_id?: number | null
  purchase_id?: number | null
  /** Si es la reversión de otro movimiento (anulación/reembolso), el id del movimiento original. */
  reversal_of_id?: number | null
  /** true si ALGÚN OTRO movimiento revierte a este (anulación de venta o devolución de NC parcial). */
  is_reversed?: boolean
  /** Moneda del documento de origen (amount viene en ella) y equivalente en soles. */
  currency?: string
  exchange_rate?: number | null
  amount_pen?: number | null
  /** Importe que sumó/restó al saldo de ESTA cuenta, en la moneda de la cuenta (ausente en filas antiguas). */
  account_amount?: number | null
  /** Transferencia de la que forma parte (caja ↔ cuentas). */
  transfer_id?: number | null
  category?: string
}

export interface AccountTransfer {
  id: number
  from_kind: 'cash' | 'bank'
  from_account_id?: number | null
  to_kind: 'cash' | 'bank'
  to_account_id?: number | null
  from_name: string
  to_name: string
  amount_from: number
  currency_from: string
  amount_to: number
  currency_to: string
  exchange_rate?: number | null
  date: string
  notes: string
  status: 'active' | 'voided'
}

export interface TransferInput {
  from: { kind: 'cash' | 'bank'; account_id: number }
  to: { kind: 'cash' | 'bank'; account_id: number }
  amount: number
  exchange_rate?: number
  date?: string
  notes?: string
}

/** Totales del período/filtros aplicados (no solo la página actual). */
export interface BankMovementListSummary {
  sum_credit: number
  sum_debit: number
}

export interface CashSessionReportSession {
  id: number
  branch_id: number
  branch_name: string
  opened_by_user_id: number
  opened_by_user_name: string
  opened_at: string
  closed_at: string | null
  opening_balance: number
  closing_balance: number | null
  status: string
  notes?: string
}

export interface IncomeDetailRow {
  date: string
  type: string
  doc_number: string
  reference: string
  /** Siempre en SOLES (un documento en USD se convierte con su tipo de cambio). */
  amount: number
  /** Moneda e importe originales cuando el documento no es en soles. */
  currency?: string
  original_amount?: number
  payment_method: string
  /** Motivo/categoría de un movimiento manual (vacío en ventas). */
  category?: string
  /** Solo en type="cobro_cxc": Caja donde se REGISTRÓ la venta (distinta de esta sesión, que es
   *  donde ocurrió el cobro). */
  sale_cash_session_id?: number | null
}

export interface ExpenseDetailRow {
  date: string
  type: string
  doc_number: string
  reference: string
  /** Siempre en SOLES. */
  amount: number
  currency?: string
  original_amount?: number
  payment_method: string
  category?: string
}

export interface MethodTotal {
  method: string
  total: number
}

/** Saldo de un método de pago dentro de una sesión (fuente única, GetSessionBalanceSummary). */
export interface MethodBalance {
  method: string
  label: string
  /** true solo para "efectivo" — el único método con arqueo físico. */
  is_cash: boolean
  income: number
  expense: number
  net: number
}

/** Resumen de saldo de una sesión, desglosado por método de pago. `total` incluye TODOS los
 *  métodos; `cash_expected` es exclusivamente efectivo (mismo cálculo que usa el cierre/arqueo,
 *  nunca deben mezclarse: uno es "cuánta plata hay en total", el otro es "cuánto efectivo físico
 *  debería haber en la gaveta"). */
export interface SessionBalanceSummary {
  /** Todos los importes en SOLES (los documentos en USD entran con su equivalente al TC del documento). */
  by_method: MethodBalance[]
  total: number
  cash_expected: number
  /** La sesión tuvo documentos en dólares. */
  has_foreign?: boolean
  rate_estimated_count?: number
  rate_missing_count?: number
}

/** Sesión con documentos en dólares: totales en soles y montos originales por moneda. */
export interface SessionCurrencySummary {
  has_foreign: boolean
  by_currency?: MovementCurrencyTotal[]
  total_income_pen: number
  total_expense_pen: number
  cash_income_pen: number
  cash_expense_pen: number
  /** Efectivo esperado del arqueo en soles (apertura + ingresos − egresos en efectivo). */
  physical_balance_pen: number
  rate_estimated_count: number
  rate_missing_count: number
}

/** Producto vendido en una sesión de caja (todos los métodos de pago), agrupado por producto y unidad. */
export interface SessionProductSoldRow {
  product_id: number | null
  code: string
  description: string
  unit: string
  quantity: number
  total: number
}

export type SessionDocKind = 'nota_venta' | 'boleta' | 'factura'

/** Comprobante (vigente o anulado) registrado en una sesión de caja. */
export interface SessionDocumentRow {
  sale_id: number
  kind: SessionDocKind
  doc_number: string
  created_at: string
  contact_name: string
  total: number
  currency?: string
  status: string
  cancelled: boolean
  cancel_reason: string
  /** Método principal, o "mixto" si pagó con varios. */
  payment_method: string
  payments: MethodTotal[]
}

export interface SessionDocumentKindSummary {
  kind: SessionDocKind
  count: number
  total: number
  cancelled_count: number
  cancelled_total: number
}

export interface SessionDocumentsReport {
  documents: SessionDocumentRow[]
  by_kind: SessionDocumentKindSummary[]
  active_count: number
  active_total: number
  cancelled_count: number
  cancelled_total: number
}

/** Lo que entró y salió en una cuenta durante la sesión (por la cuenta real, no por el método declarado) y su saldo actual. */
export interface SessionAccountTotals {
  account_id: number
  name: string
  currency: string
  income: number
  expense: number
  net: number
  balance: number
}

export interface CashSessionReport {
  session: CashSessionReportSession
  accounts?: SessionAccountTotals[]
  income_detail: IncomeDetailRow[]
  expense_detail: ExpenseDetailRow[]
  cancelled_sales_detail?: IncomeDetailRow[]
  totals_by_method: {
    sales: MethodTotal[]
    purchases: MethodTotal[]
    movements: MethodTotal[]
  }
  totals: {
    total_income: number
    total_expense: number
    /** Cobrado directo (sin SPOT). */
    total_sales: number
    total_sales_direct?: number
    total_detraccion_spot?: number
    total_sales_commercial?: number
    total_purchases: number
    final_balance: number
  }
  cash_physical?: {
    opening_balance: number
    total_income: number
    total_expense: number
    physical_balance: number
    sales_total: number
    cash_sales: IncomeDetailRow[]
    manual_income: IncomeDetailRow[]
    expenses: ExpenseDetailRow[]
  }
  electronic?: {
    total_sales: number
    sales_by_method: MethodTotal[]
    sales: IncomeDetailRow[]
  }
  detraction?: {
    total_spot: number
    sales: IncomeDetailRow[]
  }
  /** Ventas a crédito REGISTRADAS en esta sesión, sin cobrar todavía (P0) — no es dinero
   *  recibido, ya está excluido de totals.total_sales/electronic. Informativo, sin impacto en
   *  arqueo; el saldo pendiente real se consulta en CxC (receivablesService). */
  credit_generated?: {
    total: number
    sales: IncomeDetailRow[]
  }
  /** Compras a crédito REGISTRADAS en esta sesión, sin pagar todavía (Fase 2 CxP) — no es
   *  dinero pagado, ya está excluido de totals.total_purchases. Informativo, sin impacto en
   *  arqueo; el saldo pendiente real se consulta en CxP (payablesService). */
  payable_generated?: {
    total: number
    purchases: ExpenseDetailRow[]
  }
  /** Moneda: con documentos en dólares, saldo y totales EN SOLES; el resto del reporte queda en la moneda de cada documento. */
  currency?: SessionCurrencySummary
}

export interface MovementReportRow {
  /** Cuenta bancaria/billetera que recibió (o pagó) este movimiento no efectivo; vacío en efectivo. */
  account_name?: string
  date: string
  type: string
  doc_number: string
  contact_name: string
  user_name: string
  branch_name: string
  payment_method: string
  amount: number
  movement_id: number
  cash_session_id: number
  category?: string
  cash_reference?: string
  notes_detail?: string
  /** Documento de origen cuando el movimiento viene de una venta o compra — permite imprimir el
   *  comprobante REAL de ese documento (ticket fiscal para ventas) en vez del recibo interno
   *  genérico de caja. Ausente/null cuando el movimiento es manual. */
  sale_id?: number | null
  purchase_id?: number | null
  /** Moneda del documento de origen (amount viene en ella; manuales = PEN). */
  currency?: string
  /** TC del documento (ausente en soles). */
  exchange_rate?: number | null
  /** Equivalente en SOLES (amount × TC). */
  amount_pen?: number
  /** El documento no guardó TC: se usó el TC del día de emisión. */
  rate_estimated?: boolean
  /** USD sin ningún TC: no entra en los totales en soles. */
  rate_missing?: boolean
  /** Solo movimientos manuales: tabla e id del registro (para editar/anular; no es movement_id). */
  manual_kind?: 'cash' | 'bank'
  manual_id?: number
  /** Importe tal como se tecleó (en la moneda de la cuenta). */
  manual_amount?: number
  contact_id?: number | null
  bank_account_id?: number
  /** Anulado / es la anulación de otro / su caja sigue abierta. */
  voided?: boolean
  is_reversal?: boolean
  session_open?: boolean
}

/** Ingresos/egresos/neto de UNA moneda (cada uno en la suya) y su equivalente en soles. */
export interface MovementCurrencyTotal {
  currency: string
  rows: number
  sum_income: number
  sum_expense: number
  net_movement: number
  sum_income_pen: number
  sum_expense_pen: number
  net_pen: number
}

export interface MovementReportSummary {
  total_rows: number
  sum_income: number
  sum_expense: number
  net_movement: number
  /** Totales separados por moneda y consolidados en soles (cada USD al TC de su documento). */
  by_currency?: MovementCurrencyTotal[]
  sum_income_pen?: number
  sum_expense_pen?: number
  net_movement_pen?: number
  /** Transferencias internas (caja ↔ cuentas): no son ingresos ni egresos; sí cuentan en el neto en caja. */
  transfers_in_pen?: number
  transfers_out_pen?: number
  /** Parte de los totales que son movimientos anulados y sus anulaciones. */
  cancelled_income_pen?: number
  cancelled_expense_pen?: number
  rate_estimated_count?: number
  rate_missing_count?: number
}

export interface MovementsReportParams {
  branch_id?: number
  user_id?: number
  date_from?: string
  date_to?: string
  session_id?: number
  type?: string
  page?: number
  /** 0 = sin paginar (todas las filas). Omitido en clientes que necesitan el listado completo. */
  per_page?: number
}

export interface MovementsReportResult {
  data: MovementReportRow[]
  total: number
  summary: MovementReportSummary
  detraction?: {
    data: MovementReportRow[]
    total: number
    summary: MovementReportSummary
  }
}

export const cashbankService = {
  // Caja
  listSessions: (branch_id?: number): Promise<CashSession[]> =>
    api.get('/api/cashbank/sessions', { params: { branch_id } }).then(r => r.data.data ?? []),

  /** Historial de sesiones paginado — usado por CashPage.tsx (Historial de sesiones). Función
   *  aparte de listSessions (que sigue trayendo hasta 50 sin paginar, sin `total`) para no
   *  cambiarle la forma de respuesta a quien ya la consume así (p. ej. el filtro "Sesión de
   *  caja" de CashReportsPage.tsx). */
  listSessionsPaged: (params: { branch_id?: number; page?: number; per_page?: number }): Promise<{ data: CashSession[]; total: number }> =>
    api.get('/api/cashbank/sessions', { params }).then(r => ({ data: r.data.data ?? [], total: r.data.total ?? 0 })),

  getOpenSession: (branch_id?: number): Promise<CashSession | null> =>
    api.get('/api/cashbank/sessions/open', { params: { branch_id } })
      .then(r => (r.data?.data != null ? r.data.data : null) as CashSession | null)
      .catch(() => null),

  listOpenSessionsInBranch: (branch_id: number): Promise<OpenCashSessionRow[]> =>
    api
      .get('/api/cashbank/sessions/open/list', { params: { branch_id } })
      .then(r => r.data.data ?? []),

  openSession: (data: { branch_id: number; opening_balance: number; notes?: string }): Promise<CashSession> =>
    api.post('/api/cashbank/sessions', data).then(r => r.data.data ?? r.data),

  closeSession: (id: number, data?: { closing_balance?: number; notes?: string; arqueo?: Record<string, number> }): Promise<CashSession> =>
    api.post(`/api/cashbank/sessions/${id}/close`, data ?? {}).then(r => r.data.data ?? r.data),

  getSession: (id: number): Promise<CashSession> =>
    api.get(`/api/cashbank/sessions/${id}`).then(r => r.data.data ?? r.data),

  saveArqueo: (id: number, arqueo: Record<string, number>): Promise<{ sum: number }> =>
    api.post(`/api/cashbank/sessions/${id}/arqueo`, { arqueo }).then(r => r.data),

  /** Corrige el monto con el que se abrió la caja (requiere cashbank.open). */
  updateOpeningBalance: (id: number, opening_balance: number): Promise<CashSession> =>
    api
      .patch(`/api/cashbank/sessions/${id}/opening-balance`, { opening_balance })
      .then(r => r.data.data ?? r.data),

  /** Borra una caja sin movimientos ni ventas (requiere cashbank.manage). */
  deleteSession: (id: number): Promise<void> =>
    api.delete(`/api/cashbank/sessions/${id}`).then(() => undefined),

  /** Fuente única de saldo: totales por método de pago + total de la sesión + efectivo esperado
   *  (arqueo). El frontend NO debe volver a sumar movimientos por su cuenta — solo pintar esto. */
  getSessionBalance: (sessionId: number): Promise<SessionBalanceSummary> =>
    api.get(`/api/cashbank/sessions/${sessionId}/balance`).then(r => r.data.data ?? r.data),

  listMovements: (sessionId: number): Promise<CashMovement[]> =>
    api.get(`/api/cashbank/sessions/${sessionId}/movements`).then(r => r.data.data ?? r.data ?? []),

  addMovement: (sessionId: number, data: { type: 'income' | 'expense'; category: string; reference?: string; payment_method?: string; amount: number; notes?: string; contact_id?: number | null; destination_account_id?: number | null }): Promise<CashMovement> =>
    api.post(`/api/cashbank/sessions/${sessionId}/movements`, data).then(r => r.data.data ?? r.data),

  /** Corrige un egreso manual; el servidor solo lo permite con su caja abierta. */
  updateExpense: (movementId: number, data: { kind: 'cash' | 'bank'; category: string; reference?: string; payment_method: string; amount: number; notes?: string; contact_id?: number | null; destination_account_id?: number | null }): Promise<void> =>
    api.put(`/api/cashbank/movements/${movementId}`, data).then(() => undefined),

  /** Revierte un movimiento MANUAL (ingreso/egreso sin venta/compra asociada). El original
   *  nunca se borra — se crea uno nuevo de signo opuesto, trazable vía reversal_of_id. `kind`
   *  viene tal cual del CashMovement que se está revirtiendo (listMovements) — nunca se adivina. */
  reverseMovement: (movementId: number, kind: 'cash' | 'bank', notes?: string): Promise<void> =>
    api.post(`/api/cashbank/movements/${movementId}/reverse`, { notes, kind }).then(() => undefined),

  getSessionReport: (sessionId: number): Promise<CashSessionReport> =>
    api.get(`/api/cashbank/sessions/${sessionId}/report`).then(r => r.data.data ?? r.data),

  getSessionProductsReport: (sessionId: number): Promise<SessionProductSoldRow[]> =>
    api.get(`/api/cashbank/sessions/${sessionId}/report/products`).then(r => r.data.data ?? []),

  getSessionDocumentsReport: (sessionId: number): Promise<SessionDocumentsReport> =>
    api.get(`/api/cashbank/sessions/${sessionId}/report/documents`).then(r => r.data.data ?? r.data),

  listMovementsReport: async (params?: MovementsReportParams): Promise<MovementsReportResult> => {
    const r = await api.get('/api/cashbank/reports/movements', { params: params ?? {} })
    const summaryRaw = r.data.summary ?? {}
    const cashData = r.data.cash?.data ?? []
    const electronicData = r.data.electronic?.data ?? []
    const detractionBlock = r.data.detraction
    const merged = r.data.data ?? [...cashData, ...electronicData]
    return {
      data: merged,
      total: Number(r.data.total ?? merged.length),
      summary: {
        total_rows: Number(summaryRaw.total_rows ?? merged.length),
        sum_income: Number(summaryRaw.sum_income ?? 0),
        sum_expense: Number(summaryRaw.sum_expense ?? 0),
        net_movement: Number(summaryRaw.net_movement ?? 0),
        by_currency: summaryRaw.by_currency ?? [],
        sum_income_pen: Number(summaryRaw.sum_income_pen ?? summaryRaw.sum_income ?? 0),
        sum_expense_pen: Number(summaryRaw.sum_expense_pen ?? summaryRaw.sum_expense ?? 0),
        net_movement_pen: Number(summaryRaw.net_movement_pen ?? summaryRaw.net_movement ?? 0),
        transfers_in_pen: Number(summaryRaw.transfers_in_pen ?? 0),
        transfers_out_pen: Number(summaryRaw.transfers_out_pen ?? 0),
        cancelled_income_pen: Number(summaryRaw.cancelled_income_pen ?? 0),
        cancelled_expense_pen: Number(summaryRaw.cancelled_expense_pen ?? 0),
        rate_estimated_count: Number(summaryRaw.rate_estimated_count ?? 0),
        rate_missing_count: Number(summaryRaw.rate_missing_count ?? 0),
      },
      detraction: detractionBlock
        ? {
            data: detractionBlock.data ?? [],
            total: Number(detractionBlock.total ?? 0),
            summary: {
              total_rows: Number(detractionBlock.summary?.total_rows ?? 0),
              sum_income: Number(detractionBlock.summary?.sum_income ?? 0),
              sum_expense: Number(detractionBlock.summary?.sum_expense ?? 0),
              net_movement: Number(detractionBlock.summary?.net_movement ?? 0),
            },
          }
        : undefined,
    }
  },

  // Bancos
  listBankAccounts: (all?: boolean): Promise<BankAccount[]> =>
    api.get('/api/cashbank/bank-accounts', { params: all ? { all: '1' } : {} }).then(r => r.data.data ?? []),

  getBankAccount: (id: number): Promise<BankAccount> =>
    api.get(`/api/cashbank/bank-accounts/${id}`).then(r => r.data.data ?? r.data),

  listBanks: (all?: boolean): Promise<Bank[]> =>
    api.get('/api/cashbank/banks', { params: all ? { all: '1' } : {} }).then(r => r.data.data ?? []),

  createBank: (name: string): Promise<Bank> =>
    api.post('/api/cashbank/banks', { name }).then(r => r.data.data ?? r.data),

  createBankAccount: (data: { bank_id?: number | null; name: string; bank_name: string; account_number: string; cci?: string; currency: string; type?: string; payment_method?: string; initial_balance: number }): Promise<BankAccount> =>
    api.post('/api/cashbank/bank-accounts', { ...data, type: data.type ?? 'bank', payment_method: data.payment_method ?? '' }).then(r => r.data.data ?? r.data),

  updateBankAccount: (id: number, data: Partial<{ bank_id: number | null; name: string; bank_name: string; account_number: string; cci: string; type: string; payment_method: string; active: boolean }>): Promise<void> =>
    api.put(`/api/cashbank/bank-accounts/${id}`, data).then(r => r.data),

  /** Movimientos paginados/filtrados de una cuenta bancaria (from/to YYYY-MM-DD, type credit|debit). */
  listBankMovements: (
    id: number,
    params?: { page?: number; per_page?: number; from?: string; to?: string; type?: 'credit' | 'debit' | '' },
  ): Promise<{ data: BankMovement[]; total: number; summary: BankMovementListSummary }> =>
    api.get(`/api/cashbank/bank-accounts/${id}/movements`, { params: params ?? {} }).then(r => ({
      data: r.data.data ?? [],
      total: r.data.total ?? 0,
      summary: r.data.summary ?? { sum_credit: 0, sum_debit: 0 },
    })),

  createTransfer: (data: TransferInput): Promise<AccountTransfer> =>
    api.post('/api/cashbank/transfers', data).then(r => r.data.data ?? r.data),

  listTransfers: (limit = 20): Promise<AccountTransfer[]> =>
    api.get('/api/cashbank/transfers', { params: { limit } }).then(r => r.data.data ?? []),

  voidTransfer: (id: number, reason: string): Promise<void> =>
    api.post(`/api/cashbank/transfers/${id}/void`, { reason }).then(r => r.data),

  addBankMovement: (id: number, data: { type: 'credit' | 'debit'; description: string; reference?: string; amount: number; date: string }): Promise<BankMovement> =>
    api.post(`/api/cashbank/bank-accounts/${id}/movements`, data).then(r => r.data.data ?? r.data),

  /** Métodos de pago del tenant (objetos con id, name, code, destination_type, etc.). */
  listPaymentMethods: (all?: boolean): Promise<PaymentMethodRecord[]> => {
    const fallback: PaymentMethodRecord[] = [
      { id: 0, name: 'Efectivo', code: 'cash', destination_type: 'cash', bank_account_id: null, is_system: true, sort_order: 0, active: true },
      { id: 0, name: 'Yape', code: 'yape', destination_type: 'bank_account', bank_account_id: null, is_system: false, sort_order: 1, active: true },
      { id: 0, name: 'Plin', code: 'plin', destination_type: 'bank_account', bank_account_id: null, is_system: false, sort_order: 2, active: true },
      { id: 0, name: 'Transferencia', code: 'transferencia', destination_type: 'bank_account', bank_account_id: null, is_system: false, sort_order: 3, active: true },
      { id: 0, name: 'Tarjeta', code: 'tarjeta', destination_type: 'bank_account', bank_account_id: null, is_system: false, sort_order: 4, active: true },
    ]
    return api
      .get('/api/payment-methods', { params: all ? { all: '1' } : {} })
      .then((r) => {
        const raw = r.data?.data ?? r.data
        const arr = Array.isArray(raw) ? raw : []
        return arr.length > 0 ? arr : fallback
      })
      .catch(() =>
        api
          .get('/api/cashbank/payment-methods', { params: all ? { all: '1' } : {} })
          .then((r) => {
            const raw = r.data?.data ?? r.data
            const arr = Array.isArray(raw) ? raw : []
            return arr.length > 0 ? arr : fallback
          })
          .catch(() => fallback),
      )
  },

  getPaymentMethod: (id: number): Promise<PaymentMethodRecord> =>
    api.get(`/api/cashbank/payment-methods/${id}`).then(r => r.data.data ?? r.data),

  createPaymentMethod: (data: { name: string; code: string; destination_type: string; bank_account_id?: number; applies_to?: string; requires_reference?: boolean; logo_url?: string }): Promise<PaymentMethodRecord> =>
    api.post('/api/cashbank/payment-methods', data).then(r => r.data.data ?? r.data),

  updatePaymentMethod: (id: number, data: Partial<{ name: string; code: string; destination_type: string; bank_account_id?: number; active: boolean; applies_to: string; requires_reference: boolean; logo_url: string }>): Promise<void> =>
    api.put(`/api/cashbank/payment-methods/${id}`, data).then(r => r.data),

  deletePaymentMethod: (id: number): Promise<void> =>
    api.delete(`/api/cashbank/payment-methods/${id}`).then(r => r.data),
}

export interface PaymentMethodRecord {
  id: number
  name: string
  code: string
  /** payment_method | payment_condition | internal */
  kind?: string
  destination_type: 'cash' | 'bank_account' | 'detraction' | 'receivable'
  bank_account_id: number | null
  is_system: boolean
  sort_order: number
  active: boolean
  /** En qué sentido sirve el método: cobros, pagos o ambos (ausente = ambos). */
  applies_to?: 'income' | 'expense' | 'both'
  /** Exige N° de operación / referencia al cobrar o pagar. */
  requires_reference?: boolean
  /** Logo propio (data URL reducido). Vacío = icono por defecto según el código. */
  logo_url?: string
}

export interface Bank {
  id: number
  name: string
  active: boolean
}
