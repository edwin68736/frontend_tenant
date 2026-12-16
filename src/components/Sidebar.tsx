import { NavLink, useLocation, Link } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import { BRAND_APP_LOGO } from '@/config/branding'
import { companyService } from '@/services/company.service'
import {
  Home,
  LayoutDashboard, ShoppingCart, Receipt, Truck, Tag, Boxes, Package,
  BookUser, Wallet, Building2, Users, Settings, LogOut,
  Utensils, FileText, X, Grid3x3, Layers, ChefHat, UserCog,
  Shield, MapPin, FileCode, ShieldCheck, ArrowRightLeft, ListOrdered, LayoutGrid, RotateCcw, ShoppingBag,
  ChevronLeft, ChevronRight, BarChart3, CreditCard, Briefcase, UserCircle, Car, Lock, Send, FileSignature,
  Ruler, TrendingUp, TrendingDown, Settings2, Image as ImageIcon, Calculator, ClipboardList,
} from 'lucide-react'
import { clsx } from 'clsx'
import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { isCapacitorNative } from '@/lib/platform/detect'
import { MODAL_FOOTER_SAFE } from '@/utils/safeAreaClasses'
import SidebarTutorialsLink from './SidebarTutorialsLink'

type SimpleItem = {
  id: string
  to: string
  label: string
  icon: React.ReactNode
  module?: string | null
  permission?: string | null
  exact?: boolean
  /** Si el plan no incluye el módulo, el ítem NO se muestra (en vez de salir con candado). */
  hideIfLocked?: boolean
}

type NavGroup = {
  id: string
  label: string
  icon: React.ReactNode
  children: SimpleItem[]
}

const SIMPLE_ITEMS: SimpleItem[] = [
  {
    id: 'home',
    to: '/home',
    label: 'Inicio',
    icon: <Home size={16} />,
  },
  {
    id: 'dashboard',
    to: '/dashboard',
    label: 'Admin dashboard',
    icon: <LayoutDashboard size={16} />,
    permission: 'dashboard.view',
  },
  {
    id: 'modules',
    to: '/modules',
    label: 'Módulos',
    icon: <LayoutGrid size={16} />,
    permission: 'modules.manage',
  },
  {
    id: 'contacts',
    to: '/contacts',
    label: 'Clientes',
    icon: <BookUser size={16} />,
    module: 'contacts',
    permission: 'customers.view',
  },
]

const NAV_GROUPS: NavGroup[] = [
  {
    id: 'preventa',
    label: 'Pre venta',
    icon: <FileText size={16} />,
    children: [
      {
        id: 'preventa-cotizaciones',
        to: '/quotations',
        label: 'Cotizaciones',
        icon: <FileText size={14} />,
        module: 'sales',
        permission: 'quotations.view',
        exact: true,
      },
    ],
  },
  {
    id: 'ventas',
    label: 'Ventas',
    icon: <ShoppingCart size={16} />,
    children: [
      {
        id: 'ventas-register',
        to: '/sales/register',
        label: 'Nuevo comprobante',
        icon: <FileText size={14} />,
        module: 'sales',
        permission: 'sales.view',
      },
      {
        id: 'membresias',
        to: '/memberships',
        label: 'Membresías',
        icon: <CreditCard size={14} />,
        module: 'memberships',
        permission: 'memberships.view',
        exact: true,
      },
      {
        id: 'ventas-facturas', to: '/billing', label: 'Consulta de comprobantes', icon: <FileText size={14} />, module: 'billing', permission: 'billing.view', exact: true },
      { id: 'ventas-pos', to: '/sales/pos', label: 'Punto de venta', icon: <ShoppingCart size={14} />, module: 'sales', permission: 'sales.pos' },
      {
        id: 'ventas-lista',
        to: '/sales',
        label: 'Notas de venta',
        icon: <Receipt size={14} />,
        module: 'sales',
        permission: 'sales.view',
        exact: true,
      },
    ],
  },
  {
    id: 'tienda-virtual',
    label: 'Tienda virtual',
    icon: <ShoppingBag size={16} />,
    children: [
      {
        id: 'tienda-pedidos-web',
        to: '/sales/pedidos-web',
        label: 'Pedidos web',
        icon: <ShoppingBag size={14} />,
        module: 'ecommerce',
        permission: 'ecommerce.orders',
        exact: true,
      },
      {
        id: 'tienda-productos',
        to: '/store-products',
        label: 'Productos',
        icon: <Tag size={14} />,
        module: 'ecommerce',
        permission: 'ecommerce.manage',
        exact: true,
      },
      {
        id: 'tienda-ajustes-general',
        to: '/store-settings/general',
        label: 'Ajustes generales',
        icon: <Settings2 size={14} />,
        module: 'ecommerce',
        permission: 'ecommerce.manage',
        exact: true,
      },
      {
        id: 'tienda-ajustes-diseno',
        to: '/store-settings/design',
        label: 'Diseño',
        icon: <Grid3x3 size={14} />,
        module: 'ecommerce',
        permission: 'ecommerce.manage',
        exact: true,
      },
      {
        id: 'tienda-ajustes-banners',
        to: '/store-settings/banners',
        label: 'Banners',
        icon: <ImageIcon size={14} />,
        module: 'ecommerce',
        permission: 'ecommerce.manage',
        exact: true,
      },
    ],
  },
  {
    id: 'compras',
    label: 'Compras',
    icon: <Truck size={16} />,
    children: [
      {
        id: 'compras-register',
        to: '/purchases/register',
        label: 'Nueva compra',
        icon: <FileText size={14} />,
        module: 'purchases',
        permission: 'purchases.create',
      },
      {
        id: 'compras-ordenes',
        to: '/purchases/orders',
        label: 'Órdenes de compra',
        icon: <ClipboardList size={14} />,
        module: 'purchases',
        permission: 'purchases.view',
      },
      {
        id: 'compras-lista',
        to: '/purchases',
        label: 'Compras',
        icon: <Truck size={14} />,
        module: 'purchases',
        permission: 'purchases.view',
        exact: true,
      },
      {
        id: 'compras-proveedores',
        to: '/purchases/suppliers',
        label: 'Proveedores',
        icon: <Building2 size={14} />,
        module: 'contacts',
        permission: 'suppliers.view',
      },
    ],
  },
  {
    id: 'productos',
    label: 'Productos',
    icon: <Tag size={16} />,
    children: [
      {
        id: 'prod-list',
        to: '/products',
        label: 'Productos',
        icon: <Package size={14} />,
        module: 'products',
        permission: 'products.view',
        exact: true,
      },
      {
        id: 'prod-combos',
        to: '/products/combos',
        label: 'Combos y promociones',
        icon: <Layers size={14} />,
        module: 'products',
        permission: 'products.view',
        exact: true,
      },
      {
        id: 'prod-servicios',
        to: '/products/services',
        label: 'Servicios',
        icon: <Briefcase size={14} />,
        module: 'products',
        permission: 'products.view',
        exact: true,
      },
      {
        id: 'prod-categorias',
        to: '/products/categories',
        label: 'Categorías',
        icon: <Grid3x3 size={14} />,
        module: 'products',
        permission: 'products.view',
      },
      {
        id: 'prod-marcas',
        to: '/products/brands',
        label: 'Marcas',
        icon: <Layers size={14} />,
        module: 'products',
        permission: 'products.view',
      },
      {
        id: 'prod-unidades',
        to: '/products/units',
        label: 'Unidades de medida',
        icon: <Ruler size={14} />,
        module: 'products',
        permission: 'products.view',
      },
    ],
  },
  {
    id: 'inventario',
    label: 'Inventario',
    icon: <Boxes size={16} />,
    children: [
      {
        id: 'inv-stock',
        to: '/inventory',
        label: 'Movimientos',
        icon: <Package size={14} />,
        module: 'inventory',
        permission: 'inventory.view',
        exact: true,
      },
      { id: 'inv-transfers', to: '/inventory/transfers', label: 'Transferencias', icon: <ArrowRightLeft size={14} />, module: 'inventory', permission: 'inventory.manage', exact: true },
      { id: 'inv-transfer-history', to: '/inventory/transfers/history', label: 'Historial transf.', icon: <RotateCcw size={14} />, module: 'inventory', permission: 'inventory.manage' },
      { id: 'inv-kardex', to: '/inventory/kardex', label: 'Kardex', icon: <ListOrdered size={14} />, module: 'inventory', permission: 'inventory.view' },
    ],
  },
  {
    id: 'finanzas',
    label: 'Finanzas',
    icon: <Wallet size={16} />,
    children: [
      { id: 'fin-caja', to: '/cashbank/cash', label: 'Caja', icon: <Wallet size={14} />, module: 'cashbank', permission: 'cashbank.view' },
      { id: 'fin-ingresos', to: '/cashbank/income', label: 'Ingresos', icon: <TrendingUp size={14} />, module: 'cashbank', permission: 'cashbank.income_view' },
      { id: 'fin-egresos', to: '/cashbank/expenses', label: 'Egresos', icon: <TrendingDown size={14} />, module: 'cashbank', permission: 'cashbank.expense_view' },
      { id: 'fin-bancos', to: '/cashbank/bank', label: 'Cuentas / Bancos', icon: <Building2 size={14} />, module: 'cashbank', permission: 'cashbank.bank_view' },
      { id: 'fin-metodos', to: '/cashbank/payment-methods', label: 'Métodos de pago', icon: <Wallet size={14} />, module: 'cashbank', permission: 'cashbank.payment_methods_manage' },
      {
        id: 'fin-cxc',
        to: '/sales/receivables',
        label: 'Cuentas por cobrar',
        icon: <Wallet size={14} />,
        module: 'sales',
        permission: 'receivables.view',
      },
      {
        id: 'fin-cxp',
        to: '/purchases/payables',
        label: 'Cuentas por pagar',
        icon: <Wallet size={14} />,
        module: 'purchases',
        permission: 'payables.view',
      },
      { id: 'fin-reporte-caja', to: '/cashbank/reports', label: 'Reporte de caja', icon: <FileText size={14} />, module: 'cashbank', permission: 'cashbank.report_view' },
    ],
  },
  {
    id: 'contabilidad',
    label: 'Contabilidad',
    icon: <Calculator size={16} />,
    children: [
      { id: 'acc-registros', to: '/accounting/registers', label: 'Exportar reporte', icon: <FileText size={14} />, module: 'accounting', hideIfLocked: true, permission: 'accounting.sales_register' },
      { id: 'acc-registros-compras', to: '/accounting/registers?kind=purchases', label: 'Registro de compras', icon: <Truck size={14} />, module: 'accounting', hideIfLocked: true, permission: 'accounting.purchases_register' },
      { id: 'acc-formatos', to: '/accounting/formats', label: 'Exportar formatos - Sis. Contables', icon: <FileSignature size={14} />, module: 'accounting', hideIfLocked: true, permission: 'accounting.export_formats' },
      { id: 'acc-resumen', to: '/accounting/summary', label: 'Reporte resumido - Ventas', icon: <BarChart3 size={14} />, module: 'accounting', hideIfLocked: true, permission: 'accounting.summary_report' },
      { id: 'acc-mayor', to: '/accounting/ledger', label: 'Libro Mayor', icon: <ListOrdered size={14} />, module: 'accounting', hideIfLocked: true, permission: 'accounting.ledger' },
      { id: 'acc-sire-ventas', to: '/accounting/sire/sale', label: 'SIRE - Ventas', icon: <Send size={14} />, module: 'accounting', hideIfLocked: true, permission: 'accounting.sire_view' },
      { id: 'acc-sire-compras', to: '/accounting/sire/purchase', label: 'SIRE - Compras', icon: <Send size={14} />, module: 'accounting', hideIfLocked: true, permission: 'accounting.sire_view' },
    ],
  },
  {
    id: 'guias-remision',
    label: 'Guías de remisión',
    icon: <Send size={16} />,
    children: [
      { id: 'doc-guias-remitente', to: '/billing/docs/despatches/remitente', label: 'G.R. Remitente', icon: <Send size={14} />, module: 'despatch', hideIfLocked: true, permission: 'billing.despatch' },
      { id: 'doc-guias-transportista', to: '/billing/docs/despatches/transportista', label: 'G.R. Transportista', icon: <Truck size={14} />, module: 'despatch', hideIfLocked: true, permission: 'billing.despatch' },
      { id: 'doc-transportistas', to: '/fleet/carriers', label: 'Transportistas', icon: <Truck size={14} />, module: 'despatch', hideIfLocked: true, permission: 'fleet.view' },
      { id: 'doc-conductores', to: '/fleet/drivers', label: 'Conductores', icon: <UserCircle size={14} />, module: 'despatch', hideIfLocked: true, permission: 'fleet.view' },
      { id: 'doc-vehiculos', to: '/fleet/vehicles', label: 'Vehículos', icon: <Car size={14} />, module: 'despatch', hideIfLocked: true, permission: 'fleet.view' },
    ],
  },
  {
    id: 'doc-avanzados',
    label: 'Documentos avanzados',
    icon: <Layers size={16} />,
    children: [
      { id: 'doc-retenciones', to: '/billing/docs/retentions', label: 'Retenciones', icon: <Receipt size={14} />, module: 'advanced_docs', hideIfLocked: true, permission: 'billing.advanced_docs' },
      { id: 'doc-percepciones', to: '/billing/docs/perceptions', label: 'Percepciones', icon: <Receipt size={14} />, module: 'advanced_docs', hideIfLocked: true, permission: 'billing.advanced_docs' },
      { id: 'doc-reversiones', to: '/billing/docs/reversions', label: 'Reversiones', icon: <FileCode size={14} />, module: 'advanced_docs', hideIfLocked: true, permission: 'billing.advanced_docs' },
    ],
  },
  {
    id: 'reportes',
    label: 'Reportes',
    icon: <BarChart3 size={16} />,
    children: [
      { id: 'rep-ventas', to: '/reports/sales', label: 'Reporte de ventas', icon: <Receipt size={14} />, module: 'sales', permission: 'reports.sales' },
      { id: 'rep-productos', to: '/reports/products', label: 'Reporte de productos', icon: <Tag size={14} />, module: 'products', permission: 'reports.products' },
      { id: 'rep-ventas-producto', to: '/reports/sales-by-product', label: 'Ventas por producto', icon: <BarChart3 size={14} />, module: 'sales', permission: 'reports.sales_by_product' },
      { id: 'rep-utilidades', to: '/reports/profit', label: 'Utilidades', icon: <TrendingUp size={14} />, module: 'sales', permission: 'reports.profit' },
      { id: 'rep-notas', to: '/reports/notes', label: 'Notas de crédito/débito', icon: <FileSignature size={14} />, module: 'billing', permission: 'reports.notes' },
      { id: 'rep-compras', to: '/reports/purchases', label: 'Reporte de compras', icon: <Truck size={14} />, module: 'purchases', permission: 'reports.purchases' },
      { id: 'rep-kardex', to: '/reports/kardex', label: 'Reporte de kardex', icon: <ListOrdered size={14} />, module: 'inventory', permission: 'reports.kardex' },
      { id: 'rep-caja', to: '/reports/cash', label: 'Reporte de caja', icon: <Wallet size={14} />, module: 'cashbank', permission: 'reports.cash' },
    ],
  },
  {
    id: 'administracion',
    label: 'Administración',
    icon: <Users size={16} />,
    children: [
      { id: 'admin-users', to: '/users', label: 'Usuarios', icon: <Users size={14} />, permission: 'users.view' },
      { id: 'admin-roles', to: '/roles', label: 'Roles y permisos', icon: <ShieldCheck size={14} />, permission: 'roles.view' },
    ],
  },
]

interface Props {
  mobileOpen: boolean
  onClose: () => void
  /** En desktop, si true el sidebar no es fixed y queda dentro del flujo del layout (para wrapper con bordes) */
  embedded?: boolean
  /** Solo desktop: modo colapsado (mini sidebar) */
  collapsed?: boolean
  onToggleCollapsed?: () => void
}

/**
 * NavLink marca activo por ruta e ignora el query: dos ítems con la misma ruta y distinto "?kind=" (p. ej. Exportar
 * reporte y Registro de compras) salían resaltados a la vez. Con query, se exige que coincida; sin query, no se resalta
 * si otro ítem de la misma ruta reclama el query actual.
 */
function childIsActive(
  loc: { search: string },
  child: { id: string; to: string },
  siblings: { id: string; to: string }[],
  routerActive: boolean,
): boolean {
  if (!routerActive) return false
  const search = new URLSearchParams(loc.search)
  const claims = (to: string) => {
    const q = to.split('?')[1]
    if (!q) return false
    return [...new URLSearchParams(q)].every(([k, v]) => search.get(k) === v)
  }
  if (child.to.includes('?')) return claims(child.to)
  const pathOnly = child.to.split('?')[0]
  return !siblings.some((x) => x.id !== child.id && x.to.split('?')[0] === pathOnly && claims(x.to))
}

function pathMatches(currentPath: string, to: string, exact?: boolean): boolean {
  const [pathOnly] = to.split('?')
  if (exact) return currentPath === pathOnly
  return currentPath === pathOnly || currentPath.startsWith(pathOnly + '/')
}


export default function Sidebar({ mobileOpen, onClose, embedded, collapsed, onToggleCollapsed }: Props) {
  const { user, logout, modules, hasPermission, isAuthenticated } = useAuth()
  const location = useLocation()

  const isDesktop = !!embedded
  const isCollapsed = isDesktop && !!collapsed
  const nativeCapacitor = isCapacitorNative()
  const mobileDrawer = !embedded && mobileOpen

  const [companyProfile, setCompanyProfile] = useState<{ business_name: string; ruc: string } | null>(null)
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({})
  // `id` es el de un grupo (muestra su submenú) o el de un ítem simple (muestra solo su nombre).
  const [flyout, setFlyout] = useState<{ id: string; top: number; left: number } | null>(null)
  const flyoutRef = useRef<HTMLDivElement | null>(null)
  const flyoutCloseTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const cancelFlyoutClose = () => {
    if (flyoutCloseTimer.current) {
      clearTimeout(flyoutCloseTimer.current)
      flyoutCloseTimer.current = null
    }
  }
  /** Cierra con una pequeña espera para que el mouse pueda viajar del icono al flotante sin que desaparezca. */
  const scheduleFlyoutClose = () => {
    cancelFlyoutClose()
    flyoutCloseTimer.current = setTimeout(() => setFlyout(null), 160)
  }
  useEffect(() => cancelFlyoutClose, [])
  /** Abre el flotante junto al icono (al pasar el mouse o al hacer clic). Ajusta la altura para que no se salga de la pantalla. */
  const openFlyoutAt = (el: HTMLElement, id: string, itemCount: number) => {
    cancelFlyoutClose()
    const rect = el.getBoundingClientRect()
    const estimated = 40 + itemCount * 30
    const top = Math.max(8, Math.min(rect.top, window.innerHeight - estimated - 8))
    setFlyout({ id, top, left: rect.right + 8 })
  }

  useEffect(() => {
    if (!isAuthenticated) {
      setCompanyProfile(null)
      return
    }
    companyService
      .getConfig()
      .then((cfg) => {
        setCompanyProfile({
          business_name: (cfg.business_name || cfg.trade_name || '').trim(),
          ruc: (cfg.ruc || '').trim(),
        })
      })
      .catch(() => setCompanyProfile(null))
  }, [isAuthenticated])

  const toggleGroup = (id: string) => {
    const group = visibleGroups.find(g => g.id === id)
    const hasActiveChild = group?.children.some(child => pathMatches(location.pathname, child.to, child.exact)) ?? false
    setOpenGroups(prev => {
      const currentlyOpen = prev[id] === true || (prev[id] !== false && hasActiveChild)
      if (currentlyOpen) {
        // Cerrar este grupo (aunque estés dentro, queda cerrado hasta que navegues o lo abras de nuevo)
        return { ...prev, [id]: false }
      }
      // Abrir solo este grupo (acordeón): marcar los demás como false para que no se abran por hasActiveChild
      const next: Record<string, boolean> = {}
      visibleGroups.forEach(g => {
        next[g.id] = g.id === id
      })
      return next
    })
  }

  // Visibilidad de items:
  // - Bloqueo por PLAN (falta el módulo): se MUESTRA con candado → al entrar, upsell "mejora tu plan".
  // - Bloqueo por PERMISO de rol: se OCULTA (lo decide el admin del tenant, no es cuestión de plan).
  const decorate = (item: SimpleItem): (SimpleItem & { locked: boolean }) | null => {
    const hasPermAccess = item.permission == null || hasPermission(item.permission)
    if (!hasPermAccess) return null
    const locked = item.module != null && !modules.includes(item.module)
    if (locked && item.hideIfLocked) return null
    return { ...item, locked }
  }

  const visibleSimpleItems = useMemo(
    () => SIMPLE_ITEMS.map(decorate).filter((x): x is SimpleItem & { locked: boolean } => x !== null),
    [modules, hasPermission],
  )

  const visibleGroups = useMemo(
    () =>
      NAV_GROUPS.map(group => ({
        ...group,
        children: group.children
          .map(decorate)
          .filter((x): x is SimpleItem & { locked: boolean } => x !== null),
      })).filter(group => group.children.length > 0),
    [modules, hasPermission],
  )

  const sidebarClass = clsx(
    'relative flex min-h-0 flex-col flex-shrink-0 h-full transition-transform duration-300 z-40',
    embedded
      ? 'lg:relative lg:translate-x-0 lg:w-full lg:h-full'
      : mobileDrawer
        ? 'h-full w-full translate-x-0'
        : clsx(
            'fixed inset-y-0 left-0 w-64 -translate-x-full lg:translate-x-0',
            'lg:relative lg:inset-auto',
          ),
    !embedded && !mobileDrawer && 'lg:fixed lg:inset-y-0 lg:left-0',
  )

  // Al cambiar de ruta, abrir solo el grupo que contiene la página actual (así Ventas se cierra al ir a Documentos avanzados)
  useEffect(() => {
    const groupWithActive = visibleGroups.find(g =>
      g.children.some(child => pathMatches(location.pathname, child.to, child.exact)),
    )
    if (groupWithActive) {
      setOpenGroups({ [groupWithActive.id]: true })
    } else {
      setOpenGroups({})
    }
  }, [location.pathname, visibleGroups])

  // Cerrar flyout al hacer click fuera
  useEffect(() => {
    if (!isCollapsed || !flyout) return
    const handleClick = (e: MouseEvent) => {
      if (!flyoutRef.current) return
      if (!flyoutRef.current.contains(e.target as Node)) {
        setFlyout(null)
      }
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [isCollapsed, flyout])

  const flyoutNode =
    isCollapsed && flyout && typeof document !== 'undefined'
      ? createPortal(
          (() => {
            const group = visibleGroups.find(g => g.id === flyout.id)
            const single = group ? null : visibleSimpleItems.find(i => i.id === flyout.id)
            if (!group && !single) return null
            return (
              <div
                ref={flyoutRef}
                className="fixed z-50 rounded-2xl bg-white text-gray-800 shadow-xl border border-gray-100 ring-1 ring-black/5 min-w-[220px] max-h-[calc(100vh-1rem)] overflow-y-auto py-2"
                style={{ top: flyout.top, left: flyout.left }}
                onMouseEnter={cancelFlyoutClose}
                onMouseLeave={scheduleFlyoutClose}
              >
                <p className="-mt-2 mb-1 rounded-t-2xl bg-[rgb(var(--p600))] px-3 py-2 text-[11px] font-bold uppercase tracking-wide text-white">
                  {group ? group.label : single!.label}
                </p>
                {single && (
                  <NavLink
                    to={single.to}
                    end={!!single.exact || single.to === '/dashboard'}
                    onClick={() => {
                      onClose()
                      setFlyout(null)
                    }}
                    className="flex items-center gap-2 border-t border-gray-100 px-3 py-1.5 text-xs text-gray-700 hover:bg-gray-50"
                  >
                    <span className="shrink-0">{single.icon}</span>
                    <span className="truncate min-w-0">Ir a {single.label}</span>
                  </NavLink>
                )}
                {group?.children.map(child => (
                  <NavLink
                    key={child.id}
                    to={child.to}
                    end={!!child.exact}
                    onClick={() => {
                      onClose()
                      setFlyout(null)
                    }}
                    className={({ isActive }) =>
                      clsx(
                        'flex items-center gap-2 px-3 py-1.5 text-xs min-w-0 overflow-hidden',
                        childIsActive(location, child, group.children, isActive)
                          ? 'bg-[rgb(var(--p600))] text-white'
                          : 'text-gray-700 hover:bg-gray-50 hover:text-gray-900',
                      )
                    }
                    title={child.label}
                  >
                    <span className="shrink-0">{child.icon}</span>
                    <span className="truncate min-w-0">{child.label}</span>
                    {child.locked && <Lock size={11} className="ml-auto shrink-0 opacity-50" />}
                  </NavLink>
                ))}
              </div>
            )
          })(),
          document.body,
        )
      : null

  return (
    <>
      <aside className={clsx(sidebarClass, 'bg-white border-r border-gray-100 shadow-md')}>
      {/* Logo */}
      <div className="relative shrink-0 px-4 py-3 flex items-center justify-center border-b border-gray-100 min-h-[3.25rem]">
        <Link
          to="/home"
          onClick={onClose}
          className="flex items-center justify-center"
          title="Inicio"
        >
          <img
            src={BRAND_APP_LOGO}
            alt="Tukifac"
            className={clsx('object-contain mx-auto', isCollapsed ? 'h-8 w-8' : 'h-9 w-auto max-w-[8.5rem]')}
            decoding="async"
          />
        </Link>
        <button
          type="button"
          onClick={onClose}
          className="lg:hidden absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-800"
          aria-label="Cerrar menú"
        >
          <X size={16} />
        </button>
      </div>

      {!isCollapsed && (companyProfile?.business_name || companyProfile?.ruc) && (
        <div className="shrink-0 px-4 py-2 border-b border-gray-100 text-center">
          {companyProfile?.business_name ? (
            <p className="text-sm font-semibold text-gray-900 leading-snug line-clamp-2">
              {companyProfile.business_name}
            </p>
          ) : null}
          {/*{companyProfile?.ruc ? (
            <p className="text-xs text-gray-500 mt-0.5 font-mono tabular-nums">
              RUC {companyProfile.ruc}
            </p>
          ) : null}*/}
        </div>
      )}

      {/* Navegación */}
      <nav className="flex-1 px-2 py-3 overflow-y-auto overflow-x-visible space-y-2">
        <SidebarTutorialsLink collapsed={isCollapsed} onNavigate={onClose} />

        {['home', 'dashboard', 'preventa', 'ventas', 'tienda-virtual', 'compras', 'contacts', 'productos', 'inventario', 'finanzas', 'contabilidad', 'guias-remision', 'doc-avanzados', 'reportes', 'administracion', 'empresa', 'modules'].map(
          (entryId) => {
            const item = visibleSimpleItems.find(i => i.id === entryId)
            if (item) {
              return (
                <NavLink
                  key={item.id}
                  to={item.to}
                  end={!!item.exact || item.to === '/dashboard'}
                  onClick={onClose}
                  className={({ isActive }) =>
                    clsx(
                      'flex items-center rounded-xl font-medium transition-colors',
                      isCollapsed ? 'justify-center px-2 py-2 text-[13px]' : 'px-3 py-2 gap-2.5 text-[13px]',
                      isActive
                        ? 'text-white bg-[rgb(var(--p600))] shadow-sm'
                        : 'text-gray-600 hover:text-gray-900 hover:bg-gray-50',
                    )
                  }
                  onMouseEnter={isCollapsed ? e => openFlyoutAt(e.currentTarget, item.id, 1) : undefined}
                  onMouseLeave={isCollapsed ? scheduleFlyoutClose : undefined}
                  aria-label={isCollapsed ? item.label : undefined}
                >
                  {item.icon}
                  {!isCollapsed && <span>{item.label}</span>}
                  {!isCollapsed && 'locked' in item && item.locked && (
                    <Lock size={11} className="ml-auto shrink-0 opacity-50" />
                  )}
                </NavLink>
              )
            }

            const group = visibleGroups.find(g => g.id === entryId)
            if (!group || group.children.length === 0) return null

            const hasActiveChild = group.children.some(child => pathMatches(location.pathname, child.to, child.exact))
            const isOpen = openGroups[group.id] === true || (openGroups[group.id] !== false && hasActiveChild)

            if (isCollapsed) {
              // Modo colapsado: sólo icono; el submenú se muestra como flyout fijo fuera del sidebar
              const isFlyoutOpen = flyout?.id === group.id
              return (
                <div key={group.id} className="relative">
                  <button
                    type="button"
                    onMouseEnter={e => openFlyoutAt(e.currentTarget, group.id, group.children.length)}
                    onMouseLeave={scheduleFlyoutClose}
                    onClick={e => {
                      // Clic = fijar/cerrar (útil en pantallas táctiles, donde no hay «pasar el mouse»).
                      if (flyout?.id === group.id) setFlyout(null)
                      else openFlyoutAt(e.currentTarget, group.id, group.children.length)
                    }}
                    className={clsx(
                      'flex items-center justify-center w-full rounded-xl px-2 py-2 text-[13px] font-medium text-gray-600 hover:text-gray-900 hover:bg-gray-50 transition-colors',
                      (hasActiveChild || isFlyoutOpen) && 'bg-[rgb(var(--p600))] text-white shadow-sm',
                    )}
                    aria-label={group.label}
                  >
                    {group.icon}
                  </button>
                </div>
              )
            }

            // Modo expandido
            return (
              <div key={group.id} className="space-y-1">
                <button
                  type="button"
                  onClick={() => toggleGroup(group.id)}
                  className={clsx(
                    'w-full flex items-center justify-between px-3 py-2 rounded-xl text-[13px] font-medium transition-colors',
                    hasActiveChild ? 'text-gray-900 bg-gray-100' : 'text-gray-600 hover:text-gray-900 hover:bg-gray-50',
                  )}
                >
                  <span className="flex items-center gap-2.5">
                    {group.icon}
                    <span>{group.label}</span>
                  </span>
                  <span className="text-[10px] text-gray-400">
                    {isOpen ? '−' : '+'}
                  </span>
                </button>
                <div className={clsx('mt-1 space-y-0.5 min-w-0', !isOpen && 'hidden')}>
                  {group.children.map(child => (
                    <NavLink
                      key={child.id}
                      to={child.to}
                      end={!!child.exact}
                      onClick={onClose}
                      title={child.label}
                      className={({ isActive }) =>
                        clsx(
                          'flex items-center gap-2 rounded-xl px-9 py-1.5 text-[12px] font-medium transition-colors min-w-0 overflow-hidden',
                          childIsActive(location, child, group.children, isActive)
                            ? 'bg-[rgb(var(--p600))] text-white shadow-sm'
                            : 'text-gray-600 hover:text-gray-900 hover:bg-gray-50',
                        )
                      }
                    >
                      <span className="shrink-0">{child.icon}</span>
                      <span className="truncate min-w-0">{child.label}</span>
                    </NavLink>
                  ))}
                </div>
              </div>
            )
          },
        )}
      </nav>

      {/* Usuario y logout — siempre al pie del sidebar */}
      <div
        className={clsx(
          'mt-auto shrink-0 px-3 py-3 border-t border-gray-100',
          !embedded && nativeCapacitor && MODAL_FOOTER_SAFE,
        )}
      >
        <div className={clsx('flex items-center px-3 py-2.5 rounded-xl bg-gray-50 ring-1 ring-gray-100', isCollapsed ? 'justify-center gap-2' : 'gap-2.5')}>
          <div
            className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold text-white flex-shrink-0"
            style={{ background: 'rgb(var(--p500))' }}
          >
            {user?.name?.charAt(0).toUpperCase()}
          </div>
          {!isCollapsed && (
            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold text-gray-800 truncate">{user?.name}</p>
              <p className="text-xs text-gray-500 truncate">{user?.role}</p>
            </div>
          )}
          <button
            onClick={logout}
            className={clsx(
              'transition-colors p-1',
              isCollapsed ? 'text-gray-500 hover:text-red-600' : 'text-gray-500 hover:text-red-600',
            )}
            title="Cerrar sesión"
          >
            <LogOut size={14} />
          </button>
        </div>
      </div>
      </aside>
      {flyoutNode}
    </>
  )
}
