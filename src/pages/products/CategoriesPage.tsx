import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useCatalogAccess } from '@/hooks/useCatalogAccess'
import { toast } from 'sonner'
import { FolderTree, Plus, Pencil, Trash2, Search, ImagePlus } from 'lucide-react'
import RequireModule from '@/components/ui/RequireModule'
import { Modal } from '@/components/ui/Modal'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import {
  productsService,
  getProductImageUrl,
  type Category,
  type CreateCategoryInput,
} from '@/services/products.service'
import { companyService } from '@/services/company.service'
import { useBranch } from '@/contexts/BranchContext'
import { categoryBranchName } from '@/utils/categoryBranch'
import { formatCount } from '@/utils/formatNumber'

const FORM_INPUT =
  'w-full min-w-0 border border-gray-200 rounded-xl px-3 py-2.5 sm:py-2 text-base sm:text-sm outline-none focus:ring-2 focus:ring-[rgb(var(--p200))] focus:border-[rgb(var(--p400))]'

const MODAL_CLASS =
  'w-full max-w-none sm:max-w-lg max-h-[min(92dvh,640px)] !overflow-hidden flex flex-col gap-0 !p-0'

type CategoryFormState = {
  name: string
  description: string
  sort_order: string
  /** '' = todas las sucursales; id en texto = solo esa sucursal. */
  branch_id: string
}

function emptyForm(branchId = ''): CategoryFormState {
  return { name: '', description: '', sort_order: '', branch_id: branchId }
}

function formFromCategory(c: Category): CategoryFormState {
  return {
    name: c.name,
    description: c.description ?? '',
    sort_order: c.sort_order != null ? String(c.sort_order) : '',
    branch_id: c.branch_id != null ? String(c.branch_id) : '',
  }
}

export default function CategoriesPage() {
  return (
    <RequireModule moduleKey="products">
      <CategoriesContent />
    </RequireModule>
  )
}

function CategoriesContent() {
  const access = useCatalogAccess()
  const { activeBranchId } = useBranch()
  // Quien administra el catálogo global gestiona todas las categorías. Quien no, solo las de SU sucursal activa (el backend
  // lo exige igual): puede crearlas, y editar/eliminar las que son de su sucursal.
  const canCreate = access.canCreateGlobal || access.canCreateBranchData
  const canEditRow = (c: Category) =>
    access.canEditGlobal || (access.canEditBranchData && c.branch_id != null && c.branch_id === activeBranchId)
  const canDeleteRow = (c: Category) =>
    access.canDeleteGlobal || (access.canDeleteBranchData && c.branch_id != null && c.branch_id === activeBranchId)
  const [branches, setBranches] = useState<{ id: number; name: string }[]>([])
  const multiBranch = branches.length > 1

  const [categories, setCategories] = useState<Category[]>([])
  const [loading, setLoading] = useState(true)
  const [q, setQ] = useState('')
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<Category | null>(null)
  const [form, setForm] = useState<CategoryFormState>(emptyForm)
  const [saving, setSaving] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<Category | null>(null)
  const [deleting, setDeleting] = useState(false)
  // Imagen de la categoría: archivo elegido (se sube al guardar) y/o quitar la existente.
  const [imageFile, setImageFile] = useState<File | null>(null)
  const [imagePreview, setImagePreview] = useState<string | null>(null)
  const [removeImage, setRemoveImage] = useState(false)
  const imageInputRef = useRef<HTMLInputElement>(null)

  const resetImage = () => {
    setImagePreview((prev) => {
      if (prev?.startsWith('blob:')) URL.revokeObjectURL(prev)
      return null
    })
    setImageFile(null)
    setRemoveImage(false)
  }

  const onPickImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      toast.error('Formato no permitido. Usa JPG, PNG o WebP')
      return
    }
    if (file.size > 10 * 1024 * 1024) {
      toast.error('La imagen no debe superar 10 MB')
      return
    }
    setImagePreview((prev) => {
      if (prev?.startsWith('blob:')) URL.revokeObjectURL(prev)
      return URL.createObjectURL(file)
    })
    setImageFile(file)
    setRemoveImage(false)
  }

  const load = useCallback(() => {
    setLoading(true)
    productsService
      .listCategories({ withCounts: true })
      .then((list) => setCategories(Array.isArray(list) ? list : []))
      .catch(() => toast.error('Error al cargar categorías'))
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    companyService.listBranches().then((b) => setBranches(b ?? [])).catch(() => {})
  }, [])

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase()
    if (!term) return categories
    return categories.filter(
      (c) =>
        c.name.toLowerCase().includes(term) ||
        (c.description ?? '').toLowerCase().includes(term),
    )
  }, [categories, q])

  const openCreate = () => {
    resetImage()
    setEditing(null)
    // Quien no administra el catálogo global solo puede crear en su sucursal: la propone ya elegida.
    setForm(emptyForm(!access.canManageGlobal && activeBranchId > 0 ? String(activeBranchId) : ''))
    setModalOpen(true)
  }

  const openEdit = (c: Category) => {
    resetImage()
    setEditing(c)
    setForm(formFromCategory(c))
    setModalOpen(true)
  }

  const closeModal = () => {
    if (saving) return
    setModalOpen(false)
    setEditing(null)
    setForm(emptyForm())
    resetImage()
  }

  const handleSave = async () => {
    const name = form.name.trim()
    if (!name) {
      toast.error('Ingresa un nombre')
      return
    }
    const sortRaw = form.sort_order.trim()
    let sort_order: number | undefined
    if (sortRaw !== '') {
      const n = Number(sortRaw)
      if (!Number.isFinite(n) || n < 0) {
        toast.error('El orden debe ser un número válido')
        return
      }
      sort_order = Math.floor(n)
    }

    // Con una sola sucursal no hay ámbito que elegir (la categoría es de todas, como siempre).
    const branchId = multiBranch ? (form.branch_id === '' ? null : Number(form.branch_id)) : undefined
    const payload: CreateCategoryInput = {
      name,
      description: form.description.trim(),
      ...(sort_order != null ? { sort_order } : {}),
      ...(branchId !== undefined ? { branch_id: branchId } : {}),
    }

    setSaving(true)
    try {
      let categoryId = editing?.id
      if (editing) {
        await productsService.updateCategory(editing.id, {
          name: payload.name,
          description: payload.description,
          sort_order: sort_order ?? editing.sort_order ?? 0,
          // Solo quien administra el catálogo global puede cambiar el ámbito; el resto lo conserva.
          ...(access.canManageGlobal && branchId !== undefined ? { branch_id: branchId } : {}),
        })
      } else {
        const created = await productsService.createCategory(payload)
        categoryId = (created as { id?: number } | undefined)?.id
      }
      // La categoría ya quedó guardada: un fallo con la imagen no debe presentarse como fallo del guardado.
      let imageError = ''
      if (categoryId) {
        try {
          if (imageFile) await productsService.uploadCategoryImage(categoryId, imageFile)
          else if (removeImage && editing?.image_url) await productsService.deleteCategoryImage(categoryId)
        } catch (e: unknown) {
          imageError = (e as { response?: { data?: { error?: string } } }).response?.data?.error ?? 'No se pudo guardar la imagen'
        }
      }
      if (imageError) toast.error(`Categoría guardada, pero: ${imageError}`)
      else toast.success(editing ? 'Categoría actualizada' : 'Categoría creada')
      closeModal()
      load()
    } catch (e: unknown) {
      const err = e as { response?: { data?: { error?: string } } }
      toast.error(err.response?.data?.error ?? 'Error al guardar categoría')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await productsService.deleteCategory(deleteTarget.id)
      toast.success('Categoría eliminada')
      if (editing?.id === deleteTarget.id) closeModal()
      setDeleteTarget(null)
      load()
    } catch (e: unknown) {
      const err = e as { response?: { data?: { error?: string } } }
      toast.error(err.response?.data?.error ?? 'No se pudo eliminar la categoría')
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-lg font-bold text-gray-800 flex items-center gap-2">
            <FolderTree size={20} className="text-[rgb(var(--p600))]" />
            Categorías
          </h2>
          <p className="text-sm text-gray-500">
            Organiza tu catálogo de productos y servicios.
          </p>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={openCreate}
            className="flex items-center gap-1.5 px-4 py-2 bg-[rgb(var(--p600))] text-white rounded-xl text-sm font-medium hover:opacity-90"
          >
            <Plus size={15} />
            Nueva categoría
          </button>
        )}
      </div>

      <div className="relative flex-1 min-w-52 max-w-md">
        <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
        <input
          className="w-full border border-gray-200 rounded-xl pl-8 pr-3 py-2 text-sm"
          placeholder="Buscar categoría…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>

      <div className="bg-white rounded-2xl shadow-sm overflow-hidden relative min-h-[200px]">
        {loading && (
          <div
            className="absolute inset-0 z-10 bg-white/70 flex items-center justify-center"
            aria-busy="true"
          >
            <div className="w-8 h-8 border-2 border-gray-300 border-t-[rgb(var(--p600))] rounded-full animate-spin" />
          </div>
        )}
        <div className="w-full overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <thead className="bg-gray-50 border-b border-gray-100">
              <tr>
                {['Orden', 'Imagen', 'Nombre', ...(multiBranch ? ['Sucursal'] : []), 'Descripción', 'Productos', ''].map((h) => (
                  <th
                    key={h || 'actions'}
                    className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase"
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="cascade-rows">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={multiBranch ? 7 : 6} className="px-4 py-12 text-center text-gray-400 text-sm">
                    {loading
                      ? 'Cargando…'
                      : q.trim()
                        ? 'No hay categorías que coincidan con la búsqueda'
                        : 'No hay categorías registradas'}
                  </td>
                </tr>
              ) : (
                filtered.map((c) => (
                  <tr key={c.id} className="border-b border-gray-50 hover:bg-gray-50">
                    <td className="px-4 py-3 text-gray-500 tabular-nums w-20">
                      {c.sort_order ?? 0}
                    </td>
                    <td className="px-4 py-3 w-16">
                      {c.image_url ? (
                        <img src={getProductImageUrl(c.image_url)} alt="" className="w-9 h-9 rounded-full object-cover border border-gray-200" />
                      ) : (
                        <span className="flex w-9 h-9 items-center justify-center rounded-full bg-gray-100 text-gray-300">
                          <ImagePlus size={15} />
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-medium text-gray-800">{c.name}</td>
                    {multiBranch && (
                      <td className="px-4 py-3">
                        {c.branch_id == null ? (
                          <span className="text-xs text-gray-500">Todas</span>
                        ) : (
                          <span className="inline-flex px-2 py-0.5 rounded-full bg-[rgb(var(--p50))] text-[rgb(var(--p700))] text-xs font-medium">
                            {categoryBranchName(c, branches)}
                          </span>
                        )}
                      </td>
                    )}
                    <td className="px-4 py-3 text-gray-600 max-w-xs truncate">
                      {c.description?.trim() || '—'}
                    </td>
                    <td className="px-4 py-3 text-gray-600 tabular-nums w-24">
                      {formatCount(c.product_count ?? 0)}
                    </td>
                    <td className="px-4 py-3 w-24">
                      <div className="flex items-center justify-end gap-1">
                        {canEditRow(c) && (
                          <button
                            type="button"
                            onClick={() => openEdit(c)}
                            className="p-1.5 text-gray-500 hover:text-[rgb(var(--p600))] hover:bg-[rgb(var(--p50))] rounded-lg"
                            aria-label={`Editar ${c.name}`}
                          >
                            <Pencil size={15} />
                          </button>
                        )}
                        {canDeleteRow(c) && (
                          <button
                            type="button"
                            onClick={() => {
                              if ((c.product_count ?? 0) > 0) {
                                toast.error(
                                  `No se puede eliminar: hay ${formatCount(c.product_count)} producto(s) vinculados`,
                                )
                                return
                              }
                              setDeleteTarget(c)
                            }}
                            className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg"
                            aria-label={`Eliminar ${c.name}`}
                          >
                            <Trash2 size={15} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Modal open={modalOpen} onClose={closeModal} contentClassName={MODAL_CLASS} closeOnBackdropClick={!saving}>
        <div className="shrink-0 px-4 sm:px-6 pt-5 pb-3 border-b border-gray-100">
          <h3 className="font-bold text-gray-800">
            {editing ? 'Editar categoría' : 'Nueva categoría'}
          </h3>
          <p className="text-xs text-gray-500 mt-1">
            Las categorías agrupan productos y servicios en listados, POS y reportes.
          </p>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 py-4 space-y-3">
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Nombre *</label>
            <input
              className={FORM_INPUT}
              placeholder="Ej. Bebidas, Electrónica…"
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              onKeyDown={(e) => e.key === 'Enter' && void handleSave()}
              autoFocus
            />
          </div>
          {multiBranch && (
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Disponible en</label>
              <select
                className={FORM_INPUT}
                value={form.branch_id}
                onChange={(e) => setForm((f) => ({ ...f, branch_id: e.target.value }))}
                disabled={!access.canManageGlobal}
              >
                {access.canManageGlobal && <option value="">Todas las sucursales</option>}
                {branches
                  .filter((b) => access.canManageGlobal || b.id === activeBranchId)
                  .map((b) => (
                    <option key={b.id} value={String(b.id)}>
                      Solo {b.name}
                    </option>
                  ))}
              </select>
              <p className="text-xs text-gray-400 mt-1">
                {access.canManageGlobal
                  ? 'Una categoría de una sola sucursal solo admite productos que se vendan únicamente allí. Si ya tiene productos de otras sucursales no se podrá limitar.'
                  : 'Tu usuario administra las categorías de su sucursal.'}
              </p>
            </div>
          )}
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Descripción (opcional)</label>
            <textarea
              className={`${FORM_INPUT} resize-none min-h-[4.5rem]`}
              rows={2}
              placeholder="Detalle breve de la categoría"
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Imagen (tienda virtual)</label>
            <div className="flex items-center gap-3">
              <input ref={imageInputRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={onPickImage} />
              <button
                type="button"
                onClick={() => imageInputRef.current?.click()}
                disabled={saving}
                className="w-16 h-16 rounded-full overflow-hidden border border-gray-200 bg-gray-100 flex items-center justify-center text-[rgb(var(--p600))] hover:border-[rgb(var(--p300))] disabled:opacity-50"
                aria-label="Subir imagen de la categoría"
              >
                {imagePreview || (!removeImage && editing?.image_url) ? (
                  <img src={imagePreview ?? getProductImageUrl(editing?.image_url)} alt="" className="w-full h-full object-cover" />
                ) : (
                  <ImagePlus size={20} />
                )}
              </button>
              <div className="min-w-0 space-y-1">
                <button
                  type="button"
                  onClick={() => imageInputRef.current?.click()}
                  disabled={saving}
                  className="text-xs font-medium text-[rgb(var(--p700))] hover:underline disabled:opacity-50"
                >
                  {imagePreview || (!removeImage && editing?.image_url) ? 'Cambiar imagen' : 'Subir imagen'}
                </button>
                {(imagePreview || (!removeImage && editing?.image_url)) && (
                  <button
                    type="button"
                    onClick={() => {
                      resetImage()
                      if (editing?.image_url) setRemoveImage(true)
                    }}
                    disabled={saving}
                    className="block text-xs text-red-600 hover:underline disabled:opacity-50"
                  >
                    Quitar imagen
                  </button>
                )}
                <p className="text-[11px] text-gray-400">Se muestra en la tienda virtual. JPG, PNG o WebP · máx. 10 MB.</p>
              </div>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Orden (opcional)</label>
            <input
              className={FORM_INPUT}
              type="number"
              min={0}
              step={1}
              placeholder="Automático si se deja vacío"
              value={form.sort_order}
              onChange={(e) => setForm((f) => ({ ...f, sort_order: e.target.value }))}
            />
            <p className="text-xs text-gray-400 mt-1">Menor número = aparece primero en listados.</p>
          </div>
        </div>
        <div className="shrink-0 border-t border-gray-100 px-4 sm:px-6 py-3 bg-white flex flex-col-reverse sm:flex-row gap-2">
          <button
            type="button"
            onClick={closeModal}
            disabled={saving}
            className="flex-1 py-2.5 sm:py-2 border border-gray-200 rounded-xl text-sm text-gray-600 hover:bg-gray-50 font-medium disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving || !form.name.trim()}
            className="flex-1 py-2.5 sm:py-2 bg-[rgb(var(--p600))] text-white rounded-xl text-sm font-medium disabled:opacity-50"
          >
            {saving ? 'Guardando…' : editing ? 'Guardar cambios' : 'Crear categoría'}
          </button>
        </div>
      </Modal>

      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => !deleting && setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Eliminar categoría"
        message={
          deleteTarget ? (
            <>
              ¿Eliminar la categoría <strong>{deleteTarget.name}</strong>?
              {(deleteTarget.product_count ?? 0) > 0 && (
                <span className="block mt-2 text-red-700 text-sm">
                  Tiene {formatCount(deleteTarget.product_count)} producto(s) vinculados. Debes reasignarlos antes de eliminar.
                </span>
              )}
            </>
          ) : null
        }
        confirmLabel="Eliminar"
        variant="danger"
        loading={deleting}
      />
    </div>
  )
}
