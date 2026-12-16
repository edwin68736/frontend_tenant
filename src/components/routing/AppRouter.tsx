import { lazy, Suspense, type ReactNode } from 'react'
import { BrowserRouter, HashRouter, Routes, Route, Navigate } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import { useTenantBinding } from '@/contexts/TenantBindingContext'
import MainLayout from '@/layouts/MainLayout'
import RumRouteTracker from '@/lib/rum/RumRouteTracker'
import LoginPage from '@/pages/auth/LoginPage'
import SsoPage from '@/pages/auth/SsoPage'
import RucPage from '@/pages/auth/RucPage'
import { isNativeShell } from '@/lib/platform/detect'
import RequireSingleBranch from '@/components/branch/RequireSingleBranch'
import RequireModule from '@/components/ui/RequireModule'

const EcommerceStorePage = lazy(() => import('@/pages/ecommerce/store/EcommerceStorePage'))

const HomePage = lazy(() => import('@/pages/home/HomePage'))
const DashboardPage = lazy(() => import('@/pages/dashboard/DashboardPage'))
const ProductsPage = lazy(() => import('@/pages/products/ProductsPage'))
const CombosPage = lazy(() => import('@/pages/products/CombosPage'))
const ServicesCatalogPage = lazy(() => import('@/pages/products/ServicesCatalogPage'))
const CategoriesPage = lazy(() => import('@/pages/products/CategoriesPage'))
const BrandsPage = lazy(() => import('@/pages/products/BrandsPage'))
const UnitsPage = lazy(() => import('@/pages/products/UnitsPage'))
const ContactsPage = lazy(() => import('@/pages/contacts/ContactsPage'))
const ContactProfilePage = lazy(() => import('@/pages/contacts/ContactProfilePage'))
const SalesPage = lazy(() => import('@/pages/sales/SalesPage'))
const SalesRegisterLegacyRedirect = lazy(() => import('@/pages/sales/SalesRegisterLegacyRedirect'))
const NotaVentaRegisterPage = lazy(() => import('@/pages/sales/NotaVentaRegisterPage'))
const QuotationsPage = lazy(() => import('@/pages/quotations/QuotationsPage'))
const QuotationRegisterPage = lazy(() => import('@/pages/quotations/QuotationRegisterPage'))
const POSPage = lazy(() => import('@/pages/pos/POSPage'))
const PurchasesPage = lazy(() => import('@/pages/purchases/PurchasesPage'))
const PurchaseRegisterPage = lazy(() => import('@/pages/purchases/PurchaseRegisterPage'))
const PurchaseOrdersPage = lazy(() => import('@/pages/purchases/PurchaseOrdersPage'))
const PurchaseOrderFormPage = lazy(() => import('@/pages/purchases/PurchaseOrderFormPage'))
const SuppliersPage = lazy(() => import('@/pages/contacts/SuppliersPage'))
const InventoryPage = lazy(() => import('@/pages/inventory/InventoryPage'))
const InventoryTransfersPage = lazy(() => import('@/pages/inventory/InventoryTransfersPage'))
const InventoryTransferHistoryPage = lazy(() => import('@/pages/inventory/InventoryTransferHistoryPage'))
const InventoryKardexPage = lazy(() => import('@/pages/inventory/InventoryKardexPage'))
const InventoryIngressPage = lazy(() => import('@/pages/inventory/InventoryIngressPage'))
const InventoryEgressPage = lazy(() => import('@/pages/inventory/InventoryEgressPage'))
const InventoryImportAdjustmentPage = lazy(() => import('@/pages/inventory/InventoryImportAdjustmentPage'))
const CashPage = lazy(() => import('@/pages/cash/CashPage'))
const CashIncomePage = lazy(() => import('@/pages/cash/CashIncomePage'))
const CashExpensePage = lazy(() => import('@/pages/cash/CashExpensePage'))
const CashSessionDetailPage = lazy(() => import('@/pages/cash/CashSessionDetailPage'))
const CashReportsPage = lazy(() => import('@/pages/cash/CashReportsPage'))
const ReceivablesPage = lazy(() => import('@/pages/receivables/ReceivablesPage'))
const PayablesPage = lazy(() => import('@/pages/payables/PayablesPage'))
const BankPage = lazy(() => import('@/pages/bank/BankPage'))
const PaymentMethodsPage = lazy(() => import('@/pages/cashbank/PaymentMethodsPage'))
// Módulo Contabilidad (plan con «accounting»): cada pantalla exige el módulo y su permiso propio.
const AcctRegistersPage = lazy(() => import('@/pages/accounting/RegistersPage'))
const AcctFormatsPage = lazy(() => import('@/pages/accounting/FormatsPage'))
const AcctSummaryPage = lazy(() => import('@/pages/accounting/SummaryPage'))
const AcctLedgerPage = lazy(() => import('@/pages/accounting/LedgerPage'))
const AcctSirePage = lazy(() => import('@/pages/accounting/SirePage'))
const UsersPage = lazy(() => import('@/pages/users/UsersPage'))
const RolesPage = lazy(() => import('@/pages/users/RolesPage'))
const CompanyConfigPage = lazy(() => import('@/pages/company/CompanyConfigPage'))
const ErpSettingsRedirect = lazy(() =>
  import('@/components/settings/ErpSettingsRedirect').then((m) => ({ default: m.ErpSettingsRedirect })),
)
const BillingPage = lazy(() => import('@/pages/billing/BillingPage'))
const SunatDocsPage = lazy(() => import('@/pages/billing/SunatDocsPage'))
const GuiaRemisionCreatePage = lazy(() => import('@/pages/billing/GuiaRemisionCreatePage'))
const GuiaListPage = lazy(() => import('@/pages/billing/GuiaListPage'))
const IndependentNoteCreatePage = lazy(() => import('@/pages/billing/IndependentNoteCreatePage'))
const TransportistasPage = lazy(() => import('@/pages/fleet/TransportistasPage'))
const ConductoresPage = lazy(() => import('@/pages/fleet/ConductoresPage'))
const VehiculosPage = lazy(() => import('@/pages/fleet/VehiculosPage'))
const ModulesPage = lazy(() => import('@/pages/modules/ModulesPage'))
const MembershipsPage = lazy(() => import('@/pages/memberships/MembershipsPage'))
const PedidosWebPage = lazy(() => import('@/pages/ecommerce/PedidosWebPage'))
const EcommerceSettingsPage = lazy(() => import('@/pages/ecommerce/EcommerceSettingsPage'))
const EcommerceProductsPage = lazy(() => import('@/pages/ecommerce/EcommerceProductsPage'))
const ReportsLayout = lazy(() => import('@/pages/reports/ReportsLayout'))
const SalesReportPage = lazy(() => import('@/pages/reports/SalesReportPage'))
const ProductsReportPage = lazy(() => import('@/pages/reports/ProductsReportPage'))
const SalesByProductReportPage = lazy(() => import('@/pages/reports/SalesByProductReportPage'))
const ProfitDetailReportPage = lazy(() => import('@/pages/reports/ProfitDetailReportPage'))
const NotesReportPage = lazy(() => import('@/pages/reports/NotesReportPage'))
const PurchasesReportPage = lazy(() => import('@/pages/reports/PurchasesReportPage'))
const KardexReportPage = lazy(() => import('@/pages/reports/KardexReportPage'))
const CashReportPage = lazy(() => import('@/pages/reports/CashReportPage'))
const RestaurantTablesPage = lazy(() => import('@/pages/restaurant/RestaurantTablesPage'))
const RestaurantFloorsPage = lazy(() => import('@/pages/restaurant/RestaurantFloorsPage'))
const RestaurantProductsPage = lazy(() => import('@/pages/restaurant/RestaurantProductsPage'))
const RestaurantSettingsPage = lazy(() => import('@/pages/restaurant/RestaurantSettingsPage'))
const ProfilePage = lazy(() => import('@/pages/profile/ProfilePage'))
const SubscriptionPage = lazy(() => import('@/pages/subscription/SubscriptionPage'))
const AjustesPage = lazy(() => import('@/pages/settings/AjustesPage'))

function PageLoader() {
  return (
    <div className="flex min-h-[40vh] items-center justify-center">
      <div className="h-8 w-8 animate-spin rounded-full border-2 border-green-600 border-t-transparent" />
    </div>
  )
}

function Lazy({ children }: { children: ReactNode }) {
  return <Suspense fallback={<PageLoader />}>{children}</Suspense>
}

function FallbackRedirect() {
  if (!isNativeShell()) return <Navigate to="/login" replace />
  const { isBound } = useTenantBinding()
  return <Navigate to={isBound ? '/login' : '/ruc'} replace />
}

function RequireNativeBinding({ children }: { children: ReactNode }) {
  if (!isNativeShell()) return <>{children}</>
  const { isBound } = useTenantBinding()
  if (!isBound) return <Navigate to="/ruc" replace />
  return <>{children}</>
}

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isLoading } = useAuth()
  if (isNativeShell()) {
    const { isBound } = useTenantBinding()
    if (!isBound) return <Navigate to="/ruc" replace />
  }
  if (isLoading) {
    return (
      <div className="flex h-screen items-center justify-center bg-gray-100">
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-green-600 border-t-transparent" />
      </div>
    )
  }
  return isAuthenticated ? <>{children}</> : <Navigate to="/login" replace />
}

/**
 * Bloquea la VISTA en sí, no solo el link del menú: el Sidebar oculta lo que el usuario no puede
 * usar, pero antes de esto cualquiera podía llegar a cualquier página tecleando la URL a mano
 * (RequireAuth solo comprobaba sesión iniciada). Cada ruta protegida abajo declara el permiso
 * "module.action" que ya exige su endpoint en el backend (ver pkg/middleware/permissions.go) —
 * mismo criterio que el Sidebar usa para decidir qué mostrar, para que "ocultar" y "bloquear"
 * nunca queden desincronizados.
 */
/** Contabilidad: sin el módulo en el plan se muestra «Mejorar mi plan»; con él, exige el permiso propio. */
function AcctRoute({ perm, children }: { perm: string | string[]; children: ReactNode }) {
  return (
    <RequireModule moduleKey="accounting">
      <Protected perm={perm}>{children}</Protected>
    </RequireModule>
  )
}

function Protected({ perm, write, children }: { perm: string | string[]; write?: boolean; children: ReactNode }) {
  const { hasPermission } = useAuth()
  // Un array exige CUALQUIERA de los permisos (ej. nota independiente: crédito O débito según
  // el body) — mismo criterio que RequireAnyPermission en el backend.
  const allowed = Array.isArray(perm) ? perm.some(hasPermission) : hasPermission(perm)
  if (!allowed) return <Navigate to="/home" replace />
  // write: página de registro/operación; en modo "Todas las sucursales" muestra el aviso en vez del formulario.
  if (write) return <RequireSingleBranch>{children}</RequireSingleBranch>
  return <>{children}</>
}

function AppRoutes() {
  return (
    <Routes>
      <Route path="/ruc" element={<RucPage />} />
      <Route path="/auth/sso" element={<SsoPage />} />
      {/* Tienda pública (Catálogo Digital): sin login, layout propio, fuera de RequireAuth/MainLayout.
          "/*" además cubre "/ecommerce/" (slash final) y futuras subrutas sin caer en FallbackRedirect. */}
      <Route path="/ecommerce/*" element={<Lazy><EcommerceStorePage /></Lazy>} />
      <Route
        path="/login"
        element={
          <RequireNativeBinding>
            <LoginPage />
          </RequireNativeBinding>
        }
      />
      <Route
        path="/"
        element={
          <RequireAuth>
            <MainLayout />
          </RequireAuth>
        }
      >
        <Route index element={<Navigate to="/home" replace />} />
        <Route path="home" element={<Lazy><HomePage /></Lazy>} />
        <Route path="dashboard" element={<Lazy><Protected perm="dashboard.view"><DashboardPage /></Protected></Lazy>} />
        <Route path="sales" element={<Lazy><Protected perm="sales.view"><SalesPage /></Protected></Lazy>} />
        <Route path="sales/register" element={<Lazy><Protected perm="sales.create"><SalesRegisterLegacyRedirect /></Protected></Lazy>} />
        <Route path="sales/nota-venta" element={<Lazy><Protected perm="sales.create" write><NotaVentaRegisterPage /></Protected></Lazy>} />
        <Route path="sales/pos" element={<Lazy><Protected perm="sales.pos" write><POSPage /></Protected></Lazy>} />
        <Route path="sales/receivables" element={<Lazy><Protected perm="receivables.view"><ReceivablesPage /></Protected></Lazy>} />
        <Route path="quotations" element={<Lazy><Protected perm="quotations.view"><QuotationsPage /></Protected></Lazy>} />
        <Route path="quotations/new" element={<Lazy><Protected perm="quotations.create" write><QuotationRegisterPage /></Protected></Lazy>} />
        <Route path="quotations/:id/edit" element={<Lazy><Protected perm="quotations.edit" write><QuotationRegisterPage /></Protected></Lazy>} />
        <Route path="purchases/orders" element={<Lazy><Protected perm="purchases.view"><PurchaseOrdersPage /></Protected></Lazy>} />
        <Route path="purchases/orders/new" element={<Lazy><Protected perm="purchases.create" write><PurchaseOrderFormPage /></Protected></Lazy>} />
        <Route path="purchases/orders/:id/edit" element={<Lazy><Protected perm="purchases.create" write><PurchaseOrderFormPage /></Protected></Lazy>} />
        <Route path="purchases/register" element={<Lazy><Protected perm="purchases.create" write><PurchaseRegisterPage /></Protected></Lazy>} />
        <Route path="purchases/suppliers" element={<Lazy><Protected perm="suppliers.view"><SuppliersPage /></Protected></Lazy>} />
        <Route path="purchases/payables" element={<Lazy><Protected perm="payables.view"><PayablesPage /></Protected></Lazy>} />
        <Route path="purchases" element={<Lazy><Protected perm="purchases.view"><PurchasesPage /></Protected></Lazy>} />
        <Route path="products" element={<Lazy><Protected perm="products.view"><ProductsPage /></Protected></Lazy>} />
        <Route path="products/combos" element={<Lazy><Protected perm="products.view"><CombosPage /></Protected></Lazy>} />
        <Route path="products/services" element={<Lazy><Protected perm="products.view"><ServicesCatalogPage /></Protected></Lazy>} />
        <Route path="products/categories" element={<Lazy><Protected perm="products.view"><CategoriesPage /></Protected></Lazy>} />
        <Route path="products/brands" element={<Lazy><Protected perm="products.view"><BrandsPage /></Protected></Lazy>} />
        <Route path="products/units" element={<Lazy><Protected perm="products.view"><UnitsPage /></Protected></Lazy>} />
        <Route path="contacts/:id" element={<Lazy><Protected perm="customers.view"><ContactProfilePage /></Protected></Lazy>} />
        <Route path="contacts" element={<Lazy><Protected perm="customers.view"><ContactsPage /></Protected></Lazy>} />
        <Route path="inventory" element={<Lazy><Protected perm="inventory.view"><InventoryPage /></Protected></Lazy>} />
        <Route path="inventory/services" element={<Navigate to="/products/services" replace />} />
        <Route path="inventory/transfers" element={<Lazy><Protected perm="inventory.manage" write><InventoryTransfersPage /></Protected></Lazy>} />
        <Route path="inventory/transfers/history" element={<Lazy><Protected perm="inventory.manage"><InventoryTransferHistoryPage /></Protected></Lazy>} />
        <Route path="inventory/ingress" element={<Lazy><Protected perm="inventory.manage"><InventoryIngressPage /></Protected></Lazy>} />
        <Route path="inventory/ingress/new" element={<Lazy><Protected perm="inventory.manage" write><InventoryIngressPage /></Protected></Lazy>} />
        <Route path="inventory/ingress/:id/edit" element={<Lazy><Protected perm="inventory.manage" write><InventoryIngressPage /></Protected></Lazy>} />
        <Route path="inventory/egress" element={<Lazy><Protected perm="inventory.manage"><InventoryEgressPage /></Protected></Lazy>} />
        <Route path="inventory/egress/new" element={<Lazy><Protected perm="inventory.manage" write><InventoryEgressPage /></Protected></Lazy>} />
        <Route path="inventory/egress/:id/edit" element={<Lazy><Protected perm="inventory.manage" write><InventoryEgressPage /></Protected></Lazy>} />
        <Route path="inventory/kardex" element={<Lazy><Protected perm="inventory.view"><InventoryKardexPage /></Protected></Lazy>} />
        <Route path="inventory/import-adjustment" element={<Lazy><Protected perm="inventory.manage" write><InventoryImportAdjustmentPage /></Protected></Lazy>} />
        <Route path="cashbank/cash" element={<Lazy><Protected perm="cashbank.view"><CashPage /></Protected></Lazy>} />
        <Route path="cashbank/income" element={<Lazy><Protected perm="cashbank.income_view"><CashIncomePage /></Protected></Lazy>} />
        <Route path="cashbank/expenses" element={<Lazy><Protected perm="cashbank.expense_view"><CashExpensePage /></Protected></Lazy>} />
        <Route path="cashbank/cash/:id" element={<Lazy><Protected perm="cashbank.view"><CashSessionDetailPage /></Protected></Lazy>} />
        <Route path="cashbank/reports" element={<Lazy><Protected perm="cashbank.report_view"><CashReportsPage /></Protected></Lazy>} />
        <Route path="cashbank/receivables" element={<Navigate to="/sales/receivables" replace />} />
        <Route path="accounting/registers" element={<Lazy><AcctRoute perm={['accounting.sales_register', 'accounting.purchases_register']}><AcctRegistersPage /></AcctRoute></Lazy>} />
        <Route path="accounting/formats" element={<Lazy><AcctRoute perm="accounting.export_formats"><AcctFormatsPage /></AcctRoute></Lazy>} />
        <Route path="accounting/summary" element={<Lazy><AcctRoute perm="accounting.summary_report"><AcctSummaryPage /></AcctRoute></Lazy>} />
        <Route path="accounting/ledger" element={<Lazy><AcctRoute perm="accounting.ledger"><AcctLedgerPage /></AcctRoute></Lazy>} />
        <Route path="accounting/sire/:book" element={<Lazy><AcctRoute perm="accounting.sire_view"><AcctSirePage /></AcctRoute></Lazy>} />
        {/* La configuración de contabilidad vive en Ajustes → Contabilidad; la ruta anterior se conserva como redirección. */}
        <Route path="accounting/settings" element={<Lazy><ErpSettingsRedirect settingsTab="contabilidad" /></Lazy>} />
        <Route path="cashbank/bank" element={<Lazy><Protected perm="cashbank.bank_view"><BankPage /></Protected></Lazy>} />
        <Route path="cashbank/payment-methods" element={<Lazy><Protected perm="cashbank.payment_methods_manage"><PaymentMethodsPage /></Protected></Lazy>} />
        <Route path="billing" element={<Lazy><Protected perm={['billing.view', 'billing.send']}><BillingPage /></Protected></Lazy>} />
        {/* Nota de crédito/débito independiente (Fase 3): sin venta local, documento afectado a mano.
            Un solo formulario sirve ambos tipos según lo que elija el usuario — exige cualquiera
            de los dos permisos, igual que el backend (RequireAnyPermission). */}
        <Route path="billing/notes/new" element={<Lazy><Protected perm={['billing.credit_note', 'billing.debit_note']} write><IndependentNoteCreatePage /></Protected></Lazy>} />
        {/* Guías de remisión: vistas independientes por tipo (remitente 09 / transportista 31). */}
        <Route path="billing/docs/despatches/:guiaTipo/new" element={<Lazy><Protected perm="billing.despatch" write><GuiaRemisionCreatePage /></Protected></Lazy>} />
        <Route path="billing/docs/despatches/:guiaTipo" element={<Lazy><Protected perm="billing.despatch"><GuiaListPage /></Protected></Lazy>} />
        {/* Sin tipo en la ruta: el formulario pregunta primero qué guía se necesita. */}
        <Route path="billing/docs/despatches/new" element={<Lazy><Protected perm="billing.despatch" write><GuiaRemisionCreatePage /></Protected></Lazy>} />
        <Route path="billing/docs/despatches" element={<Navigate to="/billing/docs/despatches/remitente" replace />} />
        <Route path="billing/docs" element={<Navigate to="/billing/docs/retentions" replace />} />
        <Route path="billing/docs/:docType" element={<Lazy><Protected perm="billing.advanced_docs"><SunatDocsPage /></Protected></Lazy>} />
        <Route path="fleet/carriers" element={<Lazy><Protected perm="fleet.view"><TransportistasPage /></Protected></Lazy>} />
        <Route path="fleet/drivers" element={<Lazy><Protected perm="fleet.view"><ConductoresPage /></Protected></Lazy>} />
        <Route path="fleet/vehicles" element={<Lazy><Protected perm="fleet.view"><VehiculosPage /></Protected></Lazy>} />
        <Route path="modules" element={<Lazy><Protected perm="modules.manage"><ModulesPage /></Protected></Lazy>} />
        <Route path="memberships" element={<Lazy><Protected perm="memberships.view"><MembershipsPage /></Protected></Lazy>} />
        <Route path="sales/pedidos-web" element={<Lazy><Protected perm="ecommerce.orders"><PedidosWebPage /></Protected></Lazy>} />
        <Route path="store-products" element={<Lazy><Protected perm="ecommerce.manage"><EcommerceProductsPage /></Protected></Lazy>} />
        <Route path="store-settings" element={<Navigate to="/store-settings/general" replace />} />
        <Route path="store-settings/:section" element={<Lazy><Protected perm="ecommerce.manage"><EcommerceSettingsPage /></Protected></Lazy>} />
        {/* reports.*: permiso propio por reporte (no el .view del módulo dueño de los datos) —
            solo gatea la PÁGINA; los endpoints que consumen cada reporte se quedan exigiendo el
            permiso de su módulo real, sin cambios. reports.manage implica todos (regla genérica
            "{modulo}.manage", ver src/lib/permissions.ts) sin declararlo aparte acá. Ver
            v143_reports_permissions.go. */}
        <Route path="reports" element={<Lazy><ReportsLayout /></Lazy>}>
          <Route index element={<Navigate to="/reports/sales" replace />} />
          <Route path="sales" element={<Lazy><Protected perm="reports.sales"><SalesReportPage /></Protected></Lazy>} />
          <Route path="products" element={<Lazy><Protected perm="reports.products"><ProductsReportPage /></Protected></Lazy>} />
          <Route path="sales-by-product" element={<Lazy><Protected perm="reports.sales_by_product"><SalesByProductReportPage /></Protected></Lazy>} />
          <Route path="profit" element={<Lazy><Protected perm="reports.profit"><ProfitDetailReportPage /></Protected></Lazy>} />
          <Route path="notes" element={<Lazy><Protected perm="reports.notes"><NotesReportPage /></Protected></Lazy>} />
          <Route path="purchases" element={<Lazy><Protected perm="reports.purchases"><PurchasesReportPage /></Protected></Lazy>} />
          <Route path="kardex" element={<Lazy><Protected perm="reports.kardex"><KardexReportPage /></Protected></Lazy>} />
          <Route path="cash" element={<Lazy><Protected perm="reports.cash"><CashReportPage /></Protected></Lazy>} />
        </Route>
        {/* Restaurant (Tukichef ERP-side): autorización propia vía pkg/restaurantperm en el
            backend (EmployeeType/PIN, no TenantPermission genérico) — no se gatea aquí para no
            mezclar los dos sistemas de permisos; cada endpoint ya valida del lado del servidor. */}
        <Route path="restaurant" element={<Lazy><RestaurantTablesPage /></Lazy>} />
        <Route path="restaurant/floors" element={<Lazy><RestaurantFloorsPage /></Lazy>} />
        <Route path="restaurant/products" element={<Lazy><RestaurantProductsPage /></Lazy>} />
        <Route path="restaurant/settings" element={<Lazy><RestaurantSettingsPage /></Lazy>} />
        <Route path="users" element={<Lazy><Protected perm="users.view"><UsersPage /></Protected></Lazy>} />
        <Route path="roles" element={<Lazy><Protected perm="roles.view"><RolesPage /></Protected></Lazy>} />
        <Route path="profile" element={<Lazy><ProfilePage /></Lazy>} />
        <Route path="ajustes" element={<Lazy><AjustesPage /></Lazy>} />
        <Route path="subscription" element={<Lazy><Protected perm="subscription.view"><SubscriptionPage /></Protected></Lazy>} />
        <Route path="company/config" element={<Lazy><Protected perm="company.view"><CompanyConfigPage /></Protected></Lazy>} />
        <Route path="company/sunat" element={<Lazy><Protected perm="company.view"><ErpSettingsRedirect companyTab="impuestos" /></Protected></Lazy>} />
        <Route path="company/branches" element={<Lazy><Protected perm="company.view"><ErpSettingsRedirect companyTab="sucursales" /></Protected></Lazy>} />
        <Route path="company/series" element={<Lazy><Protected perm="company.view"><ErpSettingsRedirect companyTab="series" /></Protected></Lazy>} />
        <Route path="*" element={<Navigate to="/home" replace />} />
      </Route>
      <Route path="*" element={<FallbackRedirect />} />
    </Routes>
  )
}

export default function AppRouter() {
  const Router = isNativeShell() ? HashRouter : BrowserRouter
  return (
    <Router>
      <RumRouteTracker />
      <AppRoutes />
    </Router>
  )
}
