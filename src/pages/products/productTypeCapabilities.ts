import type { ProductCatalogType } from '@/services/products.service'

/**
 * Qué partes del formulario del catálogo aplican a cada tipo. Un solo lugar para decidirlo:
 * antes cada bloque comparaba `pageMode === 'product'` por su cuenta y los servicios heredaban
 * pestañas que no les corresponden (unidades de venta, atributos).
 *
 * El backend es la fuente de verdad (normalizeProductServiceFields y los rechazos de
 * CreateSaleUnit/CreateProductAttribute para servicios); esto solo evita mostrar lo que el backend rechaza.
 */
export interface ProductTypeCaps {
  /** Imagen principal y galería. */
  images: boolean
  /** Opción «Mostrar en Catálogo Digital (tienda virtual)». */
  digitalCatalog: boolean
  /** Pestaña «Unidades de venta» (conversión de unidad: «Caja x 12»). */
  saleUnitsTab: boolean
  /** Pestaña «Atributos» (características descriptivas: «Color: Rojo»). */
  attributesTab: boolean
  /** Pestaña «Stock» (solo al editar). */
  stockTab: boolean
}

export function productTypeCaps(
  type: ProductCatalogType,
  opts: { editing: boolean; hasLegacySaleUnits?: boolean } = { editing: false },
): ProductTypeCaps {
  if (type === 'service') {
    return {
      images: true,
      digitalCatalog: true,
      // Un servicio es siempre ZZ: no admite unidades de venta nuevas. Se muestra la pestaña solo si ya
      // las tiene (datos anteriores a esta regla), para poder revisarlas o quitarlas.
      saleUnitsTab: Boolean(opts.editing && opts.hasLegacySaleUnits),
      attributesTab: false,
      stockTab: false,
    }
  }
  return { images: true, digitalCatalog: true, saleUnitsTab: true, attributesTab: true, stockTab: opts.editing }
}
