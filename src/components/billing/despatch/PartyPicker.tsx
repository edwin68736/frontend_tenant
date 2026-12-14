import { useEffect, useRef, useState } from 'react'
import { Loader2, Search, UserRound, X, SearchCheck } from 'lucide-react'
import { toast } from 'sonner'
import { contactsService, type Contact, type ContactAddress } from '@/services/contacts.service'
import { addressOptionText } from '@/components/contacts/ContactAddressPicker'
import { consultaService } from '@/services/consulta.service'
import { ubigeoToIds } from '@/services/ubigeo.service'
import { UbigeoSelects } from '@/components/UbigeoSelects'
import { formatTipoDocIdentidadDisplay, toTipoDocIdentidadCode } from '@/constants/sunat'
import { emptyParty, type PartyData } from './despatchModel'
import { Field, inputCls } from './ui'

function contactToParty(c: Contact): PartyData {
  return {
    tipo_doc: toTipoDocIdentidadCode(c.doc_type),
    num_doc: c.doc_number ?? '',
    rzn_social: c.business_name ?? '',
    address: c.address ?? '',
    ubigeo: c.ubigeo ?? '',
  }
}

/**
 * Busca a la otra parte del traslado por RUC, DNI o nombre entre los contactos y, si no está,
 * la consulta en SUNAT/RENIEC. Una vez elegida deja editar la dirección y el distrito ahí mismo
 * (antes obligaba a corregir el contacto en otra pantalla).
 */
export function PartyPicker({
  value,
  onChange,
  contactType,
  companyRuc,
  placeholder = 'Escribe un RUC, DNI o nombre',
  requireAddress,
  addressLabel = 'Dirección',
  allowForeign,
}: {
  value: PartyData
  onChange: (p: PartyData) => void
  contactType: 'customer' | 'supplier' | ''
  companyRuc: string
  placeholder?: string
  requireAddress?: boolean
  addressLabel?: string
  /** Exportación: permite ingresar a mano a un cliente del exterior (sin RUC ni DNI peruanos). */
  allowForeign?: boolean
}) {
  const [foreign, setForeign] = useState(false)
  const [fDraft, setFDraft] = useState({ tipo: '0', num: '', name: '' })
  const [q, setQ] = useState('')
  const [results, setResults] = useState<Contact[]>([])
  const [loading, setLoading] = useState(false)
  const [consulting, setConsulting] = useState(false)
  const [ubi, setUbi] = useState(() => ubigeoToIds(value.ubigeo))
  const [contactId, setContactId] = useState<number | null>(null)
  const [saved, setSaved] = useState<ContactAddress[]>([])
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const selected = Boolean(value.num_doc.trim())

  useEffect(() => {
    setUbi(ubigeoToIds(value.ubigeo))
  }, [value.ubigeo])

  // Direcciones guardadas del contacto: solo se ofrece elegir cuando tiene MÁS de una. El contacto se conoce
  // si se eligió de la lista; si la parte vino precargada (p. ej. desde una venta) se busca por su documento.
  useEffect(() => {
    let cancelled = false
    setSaved([])
    if (!selected) return
    const load = async () => {
      let id = contactId
      if (!id) {
        const rows = await contactsService.list(value.num_doc.trim(), contactType)
        const hit = (Array.isArray(rows) ? rows : []).filter((c) => (c.doc_number ?? '') === value.num_doc.trim())
        id = hit.length === 1 ? hit[0].id : null
      }
      if (!id) return
      const c = await contactsService.get(id)
      if (!cancelled) setSaved((c.addresses ?? []).filter((a) => a.id))
    }
    load().catch(() => {})
    return () => {
      cancelled = true
    }
  }, [selected, contactId, value.num_doc, contactType])

  useEffect(() => {
    if (selected) return
    if (timer.current) clearTimeout(timer.current)
    if (q.trim().length < 2) {
      setResults([])
      return
    }
    timer.current = setTimeout(() => {
      setLoading(true)
      contactsService
        .list(q.trim(), contactType)
        .then((rows) => setResults(Array.isArray(rows) ? rows.slice(0, 8) : []))
        .catch(() => setResults([]))
        .finally(() => setLoading(false))
    }, 250)
    return () => {
      if (timer.current) clearTimeout(timer.current)
    }
  }, [q, contactType, selected])

  const digits = q.replace(/\D/g, '')
  const canConsult = (digits.length === 11 || digits.length === 8) && digits === q.trim().replace(/-/g, '')

  const consult = async () => {
    if (!companyRuc) {
      toast.error('Configura primero el RUC de tu empresa')
      return
    }
    setConsulting(true)
    try {
      if (digits.length === 11) {
        const res = await consultaService.ruc(companyRuc, digits)
        if (!res.success || !res.razon_social) {
          toast.error('No encontramos ese RUC en SUNAT')
          return
        }
        onChange({
          tipo_doc: '6',
          num_doc: digits,
          rzn_social: res.razon_social,
          address: res.direccion ?? res.direccion_completa ?? '',
          ubigeo: res.ubigeo ?? '',
        })
      } else {
        const res = await consultaService.dni(companyRuc, digits)
        if (!res.success || !res.nombre_completo) {
          toast.error('No encontramos ese DNI en RENIEC')
          return
        }
        onChange({ tipo_doc: '1', num_doc: digits, rzn_social: res.nombre_completo, address: '', ubigeo: '' })
      }
      setQ('')
    } catch {
      toast.error('No se pudo consultar el documento')
    } finally {
      setConsulting(false)
    }
  }

  if (!selected && foreign) {
    const ok = fDraft.num.trim().length >= 3 && fDraft.name.trim().length >= 2
    return (
      <div className="space-y-2">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <select className={inputCls} aria-label="Tipo de documento" value={fDraft.tipo} onChange={(e) => setFDraft({ ...fDraft, tipo: e.target.value })}>
            <option value="0">Doc. trib. no domiciliado sin RUC</option>
            <option value="7">Pasaporte</option>
            <option value="4">Carnet de extranjería</option>
            <option value="A">Cédula diplomática</option>
            <option value="6">RUC</option>
          </select>
          <input className={inputCls} aria-label="Número de documento" placeholder="Número de documento" value={fDraft.num} onChange={(e) => setFDraft({ ...fDraft, num: e.target.value.toUpperCase() })} />
          <input className={inputCls} aria-label="Nombre o razón social" placeholder="Nombre o razón social" value={fDraft.name} onChange={(e) => setFDraft({ ...fDraft, name: e.target.value })} />
        </div>
        <div className="flex gap-3 text-xs">
          <button
            type="button"
            disabled={!ok}
            className="font-medium text-[rgb(var(--p700))] hover:underline disabled:opacity-50"
            onClick={() => {
              onChange({ tipo_doc: fDraft.tipo, num_doc: fDraft.num.trim(), rzn_social: fDraft.name.trim(), address: '', ubigeo: '' })
              setForeign(false)
            }}
          >
            Usar este cliente
          </button>
          <button type="button" className="text-gray-500 hover:underline" onClick={() => setForeign(false)}>
            Volver a buscar
          </button>
        </div>
      </div>
    )
  }

  if (!selected) {
    return (
      <div className="space-y-2">
        <div className="relative">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            className={`${inputCls} pl-9`}
            value={q}
            placeholder={placeholder}
            onChange={(e) => setQ(e.target.value)}
            aria-label={placeholder}
          />
          {loading && <Loader2 size={14} className="absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-gray-400" />}
        </div>
        {results.length > 0 && (
          <ul className="rounded-xl border border-gray-200 divide-y divide-gray-100 overflow-hidden bg-white">
            {results.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  className="w-full text-left px-3 py-2 hover:bg-gray-50 flex items-center gap-2"
                  onClick={() => {
                    setContactId(c.id)
                    onChange(contactToParty(c))
                    setQ('')
                  }}
                >
                  <UserRound size={14} className="text-gray-400 shrink-0" />
                  <span className="min-w-0">
                    <span className="block text-sm text-gray-900 truncate">{c.business_name}</span>
                    <span className="block text-[11px] text-gray-500">{formatTipoDocIdentidadDisplay(c.doc_type, c.doc_number)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {canConsult && (
          <button
            type="button"
            onClick={() => void consult()}
            disabled={consulting}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[rgb(var(--p700))] hover:underline disabled:opacity-60"
          >
            {consulting ? <Loader2 size={13} className="animate-spin" /> : <SearchCheck size={13} />}
            {digits.length === 11 ? 'Buscar este RUC en SUNAT' : 'Buscar este DNI en RENIEC'}
          </button>
        )}
        {allowForeign && (
          <button type="button" onClick={() => setForeign(true)} className="text-xs font-medium text-[rgb(var(--p700))] hover:underline">
            Cliente del exterior: ingresar a mano
          </button>
        )}
        {q.trim().length >= 2 && !loading && results.length === 0 && !canConsult && (
          <p className="text-[11px] text-gray-500">Sin coincidencias. Escribe el RUC (11 dígitos) o DNI (8) completo para buscarlo en SUNAT/RENIEC.</p>
        )}
      </div>
    )
  }

  return (
    <div className="space-y-3">
      <div className="flex items-start gap-2 rounded-xl bg-gray-50 border border-gray-200 px-3 py-2.5">
        <UserRound size={16} className="text-gray-400 mt-0.5 shrink-0" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-gray-900 truncate">{value.rzn_social}</p>
          <p className="text-[11px] text-gray-500">{formatTipoDocIdentidadDisplay(value.tipo_doc, value.num_doc)}</p>
        </div>
        <button
          type="button"
          onClick={() => {
            setContactId(null)
            onChange(emptyParty())
          }}
          className="text-xs text-gray-500 hover:text-gray-800 inline-flex items-center gap-1"
        >
          <X size={13} /> Cambiar
        </button>
      </div>
      {saved.length > 1 && (
        <Field label="Dirección guardada del cliente">
          <select
            className={inputCls}
            aria-label="Dirección guardada del cliente"
            value={saved.find((a) => (a.address ?? '').trim() === value.address.trim() && (a.ubigeo ?? '') === value.ubigeo)?.id ?? ''}
            onChange={(e) => {
              const a = saved.find((x) => x.id === Number(e.target.value))
              if (a) onChange({ ...value, address: a.address ?? '', ubigeo: a.ubigeo ?? '' })
            }}
          >
            <option value="">Otra / editada a mano</option>
            {saved.map((a) => (
              <option key={a.id} value={a.id}>
                {addressOptionText(a)}
              </option>
            ))}
          </select>
        </Field>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label={`${addressLabel}${requireAddress ? ' *' : ''}`}>
          <input
            className={inputCls}
            value={value.address}
            onChange={(e) => onChange({ ...value, address: e.target.value })}
            placeholder="Calle, número, urbanización"
          />
        </Field>
        <div>
          <span className="block text-xs font-medium text-gray-600 mb-1">Distrito{requireAddress ? ' *' : ''}</span>
          <UbigeoSelects
            regionId={ubi.regionId}
            provinciaId={ubi.provinciaId}
            distritoId={ubi.distritoId}
            onChange={(r, p, d) => {
              setUbi({ regionId: r, provinciaId: p, distritoId: d })
              onChange({ ...value, ubigeo: d })
            }}
          />
        </div>
      </div>
    </div>
  )
}
