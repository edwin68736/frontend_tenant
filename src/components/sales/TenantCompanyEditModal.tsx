import { useEffect, useState } from 'react'
import { Building2, Loader2, X } from 'lucide-react'
import { toast } from 'sonner'
import { Link } from 'react-router-dom'
import { Modal } from '@/components/ui/Modal'
import { companyService, type CompanyConfig } from '@/services/company.service'

interface TenantCompanyEditModalProps {
  open: boolean
  onClose: () => void
  company: CompanyConfig | null
  /** Datos propios de la sucursal activa: ganan sobre los de la empresa que se editan aquí. */
  branch?: { ownTradeName: string; hasOwnAddress: boolean; hasOwnPhone: boolean }
  onSaved: (patch: Partial<CompanyConfig>) => void
}

export function TenantCompanyEditModal({
  open,
  onClose,
  company,
  branch,
  onSaved,
}: TenantCompanyEditModalProps) {
  const [draft, setDraft] = useState({
    trade_name: '',
    phone: '',
    address: '',
    email: '',
    additional_notes: '',
  })
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open || !company) return
    setDraft({
      trade_name: company.trade_name?.trim() ?? '',
      phone: company.phone?.trim() ?? '',
      address: company.address?.trim() ?? '',
      email: company.email?.trim() ?? '',
      additional_notes: company.additional_notes?.trim() ?? '',
    })
  }, [open, company])

  const setField = (key: keyof typeof draft, value: string) => {
    setDraft((prev) => ({ ...prev, [key]: value }))
  }

  const branchOverrides = [
    branch?.ownTradeName ? `el nombre comercial («${branch.ownTradeName}»)` : '',
    branch?.hasOwnAddress ? 'la dirección' : '',
    branch?.hasOwnPhone ? 'el teléfono' : '',
  ].filter(Boolean)

  const handleSave = async () => {
    setSaving(true)
    try {
      const saved = await companyService.updateConfig({
        trade_name: draft.trade_name.trim(),
        phone: draft.phone.trim(),
        address: draft.address.trim(),
        email: draft.email.trim(),
        additional_notes: draft.additional_notes.trim(),
      })
      // Reemplazar estado con lo persistido en servidor (no solo el patch local).
      onSaved({
        trade_name: saved.trade_name ?? draft.trade_name.trim(),
        phone: saved.phone ?? draft.phone.trim(),
        address: saved.address ?? draft.address.trim(),
        email: saved.email ?? draft.email.trim(),
        additional_notes: saved.additional_notes ?? draft.additional_notes.trim(),
      })
      toast.success('Datos de la empresa actualizados')
      onClose()
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { error?: string } } })?.response?.data?.error
      toast.error(msg ?? 'No se pudo guardar')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal open={open} onClose={onClose} contentClassName="max-w-lg">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <Building2 size={18} className="text-gray-400 shrink-0" />
          <div className="min-w-0">
            <h3 className="font-bold text-gray-800">Datos en el comprobante</h3>
            <p className="text-xs text-gray-500">Datos generales de la empresa (valen para las sucursales sin datos propios)</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          disabled={saving}
          className="p-1.5 rounded-lg hover:bg-gray-100 disabled:opacity-50"
          aria-label="Cerrar"
        >
          <X size={18} />
        </button>
      </div>

      <div className="space-y-3">
        {branchOverrides.length > 0 && (
          <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
            La sucursal activa tiene datos propios: {branchOverrides.join(', ')}. Sus comprobantes usan esos, no los de
            aquí.{' '}
            <Link to="/company/branches" className="font-semibold underline">
              Editar la sucursal
            </Link>
          </p>
        )}
        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1">Nombre comercial de la empresa</label>
          <input
            type="text"
            className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm"
            value={draft.trade_name}
            onChange={(e) => setField('trade_name', e.target.value)}
            placeholder="Nombre comercial"
            disabled={saving}
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1">Teléfono</label>
          <input
            type="text"
            className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm"
            value={draft.phone}
            onChange={(e) => setField('phone', e.target.value)}
            placeholder="Teléfono"
            disabled={saving}
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1">Dirección</label>
          <textarea
            rows={2}
            className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm resize-none"
            value={draft.address}
            onChange={(e) => setField('address', e.target.value)}
            placeholder="Dirección fiscal / comercial"
            disabled={saving}
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1">Correo</label>
          <input
            type="email"
            className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm"
            value={draft.email}
            onChange={(e) => setField('email', e.target.value)}
            placeholder="correo@empresa.com"
            disabled={saving}
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1">Información adicional</label>
          <textarea
            rows={4}
            className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm resize-y min-h-[96px]"
            value={draft.additional_notes}
            onChange={(e) => setField('additional_notes', e.target.value)}
            placeholder="Horarios, leyendas en tickets, datos bancarios, políticas, etc."
            disabled={saving}
          />
          <p className="text-[11px] text-gray-400 mt-1">
            Se imprime en tickets y comprobantes térmicos. No se muestra en el encabezado de esta pantalla.
          </p>
        </div>
      </div>

      <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
        <button
          type="button"
          onClick={onClose}
          disabled={saving}
          className="px-4 py-2.5 rounded-xl border border-gray-200 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-50"
        >
          Cancelar
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={() => void handleSave()}
          className="px-4 py-2.5 rounded-xl bg-primary-600 text-sm font-semibold text-white hover:bg-primary-700 disabled:opacity-50 inline-flex items-center justify-center gap-2"
        >
          {saving ? <Loader2 size={16} className="animate-spin" /> : null}
          Guardar
        </button>
      </div>
    </Modal>
  )
}
