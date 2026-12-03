import { useEffect, useRef, useState } from 'react'
import { contactsService, type ContactAddress } from '@/services/contacts.service'

type Props = {
  /** Cliente de la venta; sin cliente no se muestra nada. */
  contactId: number | null | undefined
  /** Dirección elegida (id); null = la principal. */
  value: number | null
  onChange: (addressId: number | null) => void
  className?: string
  label?: string
  /** Elegir la principal emite su id (no null): para pantallas de edición donde null significaría «no cambiar». */
  explicitPrimary?: boolean
  /** Avisa con la lista de direcciones del cliente cuando se cargan (para quien necesita el texto de la elegida, no solo su id). */
  onAddressesLoaded?: (addresses: ContactAddress[]) => void
}

/** Texto de una opción: «Almacén — Jr. Almacén 2 (principal)». */
export function addressOptionText(a: ContactAddress): string {
  const name = (a.label || '').trim() || 'Dirección'
  const line = (a.address || '').trim()
  return `${name}${line ? ` — ${line}` : ''}${a.is_primary ? ' (principal)' : ''}`
}

/**
 * Selector de la dirección del cliente para el comprobante. Solo aparece si el cliente tiene MÁS de una dirección; con una (o
 * ninguna) no estorba y la venta usa la principal. Al cambiar de cliente vuelve a «principal». La dirección elegida se envía como
 * `contact_address_id` y queda congelada en la venta (editarla después no cambia el comprobante emitido).
 */
export function ContactAddressPicker({ contactId, value, onChange, className, label = 'Dirección del cliente', explicitPrimary = false, onAddressesLoaded }: Props) {
  const [addresses, setAddresses] = useState<ContactAddress[]>([])
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange
  const onLoadedRef = useRef(onAddressesLoaded)
  onLoadedRef.current = onAddressesLoaded
  const prevContact = useRef(contactId)

  // Otro cliente: la dirección elegida del anterior no vale (el servidor la rechazaría); vuelve a «principal».
  useEffect(() => {
    // Solo si había otro cliente antes: pasar de «ninguno» a un cliente (p. ej. al cargar un documento) conserva lo que ya se fijó.
    if (prevContact.current !== contactId) {
      const hadContact = !!prevContact.current
      prevContact.current = contactId
      if (hadContact) onChangeRef.current(null)
    }
  }, [contactId])

  useEffect(() => {
    let cancelled = false
    setAddresses([])
    onLoadedRef.current?.([])
    if (!contactId) return
    contactsService
      .get(contactId)
      .then((c) => {
        if (cancelled) return
        const list = (c.addresses ?? []).filter((a) => a.id)
        setAddresses(list)
        onLoadedRef.current?.(list)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [contactId])

  // Cliente nuevo o dirección que ya no está en la lista: vuelve a la principal.
  useEffect(() => {
    if (value != null && addresses.length > 0 && !addresses.some((a) => a.id === value)) onChange(null)
  }, [addresses, value, onChange])

  if (addresses.length < 2) return null
  const primary = addresses.find((a) => a.is_primary) ?? addresses[0]
  return (
    <div className={className}>
      <label className="block text-xs font-medium text-gray-600 mb-1">{label}</label>
      <select
        value={value ?? primary.id ?? ''}
        onChange={(e) => {
          const id = Number(e.target.value)
          onChange(!explicitPrimary && id === primary.id ? null : id)
        }}
        className="w-full rounded-xl border border-gray-300 bg-white px-3 py-2 text-sm min-h-[44px] focus:border-primary-500 focus:outline-none"
        aria-label={label}
      >
        {addresses.map((a) => (
          <option key={a.id} value={a.id}>
            {addressOptionText(a)}
          </option>
        ))}
      </select>
      {!(addresses.find((a) => a.id === (value ?? primary.id))?.ubigeo ?? '').trim() && (
        <p className="mt-1 text-xs text-amber-700">
          Esta dirección no tiene distrito (ubigeo): el comprobante saldrá sin domicilio del cliente.
        </p>
      )}
    </div>
  )
}
