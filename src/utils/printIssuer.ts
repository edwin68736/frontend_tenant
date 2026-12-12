import type { PrintData } from '@/types/printData'

/**
 * Agrega «Departamento - Distrito» (p. ej. «Arequipa - Cayarani») después de la dirección. Sin ubigeo devuelve la
 * dirección tal cual; si la dirección ya nombra el distrito no se repite.
 */
export function appendLocation(address: string | null | undefined, location: string | null | undefined): string {
  const addr = (address ?? '').trim()
  const loc = (location ?? '').trim()
  if (!loc) return addr
  if (!addr) return loc
  const district = loc.split(' - ').pop()?.trim().toLowerCase() ?? ''
  if (district && addr.toLowerCase().includes(district)) return addr
  return `${addr}, ${loc}`
}

/** Dirección del cliente para imprimir: la dirección + «Departamento - Distrito» cuando se conoce. */
export function getPrintClientAddress(client: PrintData['client'] | null | undefined): string {
  return appendLocation(client?.address, client?.location)
}

/**
 * Dirección del emisor en ticket/PDF: la de la sucursal del comprobante si la tiene (igual que el logo);
 * si la sucursal no tiene dirección, la de la empresa (ajustes) como respaldo. La de la empresa lleva después
 * «Departamento - Distrito» (el backend no lo envía cuando la dirección es la de una sucursal).
 */
export function getPrintIssuerAddress(data: Pick<PrintData, 'company' | 'branch'>): string {
  const branchAddr = data.branch?.address?.trim()
  if (branchAddr) return branchAddr
  return appendLocation(data.company?.address, data.company?.location)
}
