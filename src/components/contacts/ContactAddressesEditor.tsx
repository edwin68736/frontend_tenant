import { Plus, Trash2, Star } from 'lucide-react'
import { UbigeoSelects } from '@/components/UbigeoSelects'
import { ubigeoToIds } from '@/services/ubigeo.service'
import type { ContactAddress, ContactAddressInput } from '@/services/contacts.service'

/** Tope del backend (database.MaxContactAddresses): la principal más 19 adicionales. */
export const MAX_CONTACT_ADDRESSES = 20

/** Dirección adicional en edición. La principal vive en los campos normales del formulario. */
export type AddressDraft = {
  key: string
  id?: number
  label: string
  address: string
  regionId: string
  provinciaId: string
  distritoId: string
  country: string
}

let rowSeq = 0
export function newAddressRow(): AddressDraft {
  rowSeq += 1
  return { key: `new-${Date.now()}-${rowSeq}`, label: '', address: '', regionId: '', provinciaId: '', distritoId: '', country: '' }
}

export function draftFromAddress(a: ContactAddress): AddressDraft {
  const ids = ubigeoToIds((a.ubigeo ?? '').trim())
  return {
    key: a.id ? String(a.id) : newAddressRow().key,
    id: a.id || undefined,
    label: a.label ?? '',
    address: (a.address ?? '').trim(),
    regionId: ids.regionId,
    provinciaId: ids.provinciaId,
    distritoId: ids.distritoId,
    country: a.country ?? '',
  }
}

/**
 * Lista completa que se envía al guardar: la principal (campos del formulario) y las adicionales con sus ids. Las filas
 * en blanco las ignora el backend; si la principal está vacía, la primera adicional pasa a ser la principal.
 */
export function buildAddressesPayload(
  primary: { id?: number; label?: string; address: string; ubigeo: string; country: string },
  extras: AddressDraft[],
): ContactAddressInput[] {
  const out: ContactAddressInput[] = [
    {
      id: primary.id,
      label: primary.label || 'Principal',
      address: primary.address.trim(),
      ubigeo: primary.ubigeo,
      country: primary.country,
      is_primary: true,
    },
  ]
  for (const e of extras) {
    out.push({ id: e.id, label: e.label.trim(), address: e.address.trim(), ubigeo: e.distritoId, country: e.country, is_primary: false })
  }
  return out
}

type Props = {
  extras: AddressDraft[]
  onChange: (rows: AddressDraft[]) => void
  /** Pasa esta dirección a ser la principal (intercambia con los campos del formulario). */
  onMakePrimary: (key: string) => void
  entityLabel: string
}

/** Direcciones adicionales de un cliente o proveedor (la dirección principal se edita en el formulario). */
export function ContactAddressesEditor({ extras, onChange, onMakePrimary, entityLabel }: Props) {
  const update = (key: string, patch: Partial<AddressDraft>) =>
    onChange(extras.map((r) => (r.key === key ? { ...r, ...patch } : r)))
  const canAdd = extras.length + 1 < MAX_CONTACT_ADDRESSES

  return (
    <div className="pt-2 border-t border-gray-100 space-y-2">
      <div className="flex items-center justify-between">
        <label className="text-xs font-medium text-gray-600">Otras direcciones del {entityLabel}</label>
        <button
          type="button"
          disabled={!canAdd}
          onClick={() => onChange([...extras, newAddressRow()])}
          className="inline-flex items-center gap-1 text-xs font-medium text-[rgb(var(--p600))] hover:opacity-80 disabled:opacity-40"
        >
          <Plus size={14} />
          Agregar dirección
        </button>
      </div>
      {extras.length === 0 ? (
        <p className="text-xs text-gray-400">
          Opcional. Si el {entityLabel} tiene más de una dirección (sucursales, almacén), agrégalas aquí: al vender se elige con cuál.
        </p>
      ) : (
        <div className="space-y-3">
          {extras.map((r, idx) => (
            <div key={r.key} className="p-3 border border-gray-100 rounded-xl bg-gray-50/80 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-gray-500">Dirección {idx + 2}</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onMakePrimary(r.key)}
                    className="inline-flex items-center gap-1 px-2 py-1 text-xs text-gray-600 hover:text-[rgb(var(--p600))] rounded-lg"
                    title="Pasar a dirección principal"
                  >
                    <Star size={13} />
                    Hacer principal
                  </button>
                  <button
                    type="button"
                    onClick={() => onChange(extras.filter((x) => x.key !== r.key))}
                    className="p-1 text-gray-400 hover:text-red-500 rounded-lg"
                    title="Quitar"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
              <div>
                <label className="block text-xs text-gray-500 mb-0.5">Nombre de la dirección</label>
                <input
                  className="w-full border border-gray-200 rounded-lg px-2.5 py-1.5 text-sm"
                  value={r.label}
                  maxLength={60}
                  onChange={(e) => update(r.key, { label: e.target.value })}
                  placeholder="Ej. Almacén, Sucursal Norte"
                />
              </div>
              <UbigeoSelects
                regionId={r.regionId}
                provinciaId={r.provinciaId}
                distritoId={r.distritoId}
                onChange={(regionId, provinciaId, distritoId) => update(r.key, { regionId, provinciaId, distritoId })}
              />
              <div>
                <label className="block text-xs text-gray-500 mb-0.5">Dirección</label>
                <input
                  className="w-full border border-gray-200 rounded-lg px-2.5 py-1.5 text-sm"
                  value={r.address}
                  maxLength={255}
                  onChange={(e) => update(r.key, { address: e.target.value })}
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
