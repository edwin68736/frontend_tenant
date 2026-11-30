import { useEffect, useRef, useState } from 'react'
import { ChevronDown, Download, FileText, FolderOpen, Loader2, Receipt, Share2 } from 'lucide-react'
import { clsx } from 'clsx'
import { toast } from 'sonner'
import { savePdfAskingWhere, type SaveResult } from '@/utils/saveFile'
import { shareBlobFile } from '@/utils/receiptShare'

export type DownloadFormat = 'ticket' | 'a4'

const FORMATS = [
  { id: 'ticket', label: 'Ticket', icon: Receipt, color: 'text-amber-600' },
  { id: 'a4', label: 'A4', icon: FileText, color: 'text-[#E4002B]' },
] as const

type Saved = Exclude<SaveResult, { kind: 'cancelled' }>

interface Props {
  disabled?: boolean
  fileName: (format: DownloadFormat) => string
  makeBlob: (format: DownloadFormat) => Promise<Blob>
  /** Estilos de los botones de acción del modal que lo contiene (grid de 2 columnas). */
  buttonClassName: string
  iconClassName: string
  labelClassName: string
  /** Celdas que ocupa en la grilla (p. ej. `col-span-2`). */
  className?: string
}

async function share(saved: Extract<Saved, { kind: 'android' }>) {
  try {
    await shareBlobFile(saved.blob, saved.fileName, { title: saved.fileName, mimeType: 'application/pdf' })
  } catch (e) {
    // Cerrar el selector sin elegir app no es un error.
    if (/cancel/i.test((e as Error)?.message ?? '')) return
    console.error(e)
    toast.error('No se pudo compartir el archivo')
  }
}

async function showInFolder(path: string) {
  try {
    const { revealItemInDir } = await import('@tauri-apps/plugin-opener')
    await revealItemInDir(path)
  } catch (e) {
    console.error(e)
    toast.error('No se pudo abrir la carpeta')
  }
}

function savedText(saved: Saved): string {
  switch (saved.kind) {
    case 'desktop':
      return `Guardado en ${saved.path}`
    case 'picker':
      return `${saved.fileName} guardado en la carpeta que elegiste.`
    case 'downloads':
      return `Aquí no se puede elegir carpeta: ${saved.fileName} quedó en Descargas.`
    case 'android':
      return saved.location
        ? `Guardado en ${saved.location}`
        : 'No se pudo guardar en Documentos. Usa «Compartir» para guardarlo o enviarlo.'
  }
}

/**
 * Botón «Descargar» de los modales de recibo: elige Ticket o A4, guarda preguntando dónde y deja
 * a la vista dónde quedó (con «Compartir» en Android y «Mostrar en carpeta» en la app de Windows).
 * El formato se elige en un menú desplegable; el aviso de dónde quedó va como fila de la grilla.
 */
export function DownloadFormatAction({ disabled, fileName, makeBlob, buttonClassName, iconClassName, labelClassName, className }: Props) {
  const [choosing, setChoosing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState<Saved | null>(null)

  const rootRef = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  // El menú flota sobre el modal: se cierra al tocar fuera o con Escape, y si quedó bajo el borde
  // del área desplazable se desplaza hasta verse.
  useEffect(() => {
    if (!choosing) return
    menuRef.current?.scrollIntoView?.({ block: 'nearest' })
    const outside = (e: Event) => {
      if (!rootRef.current?.contains(e.target as Node)) setChoosing(false)
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setChoosing(false)
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [choosing])

  const download = async (format: DownloadFormat) => {
    setChoosing(false)
    setSaved(null)
    setBusy(true)
    try {
      const result = await savePdfAskingWhere(fileName(format), () => makeBlob(format))
      if (result.kind !== 'cancelled') setSaved(result)
    } catch (e) {
      console.error(e)
      toast.error('No se pudo descargar el PDF')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div ref={rootRef} className={clsx('relative min-w-0', className)}>
        <button
          type="button"
          disabled={disabled || busy}
          onClick={() => setChoosing((v) => !v)}
          title="Descargar en PDF (ticket o A4)"
          aria-label="Descargar"
          aria-haspopup="menu"
          aria-expanded={choosing}
          className={clsx(buttonClassName, 'bg-amber-600')}
        >
          {busy ? (
            <Loader2 className={clsx(iconClassName, 'animate-spin')} />
          ) : (
            <Download className={iconClassName} strokeWidth={2.25} />
          )}
          <span className={labelClassName}>Descargar</span>
          <ChevronDown className={clsx('h-3.5 w-3.5 shrink-0 transition-transform', choosing && 'rotate-180')} />
        </button>

        {choosing && (
          <div
            ref={menuRef}
            role="menu"
            aria-label="Formato de descarga"
            className="absolute right-0 top-full z-30 mt-1 w-full min-w-[9rem] overflow-hidden rounded-xl border border-stone-200 bg-white py-1 shadow-xl"
          >
            {FORMATS.map(({ id, label, icon: Icon, color }) => (
              <button
                key={id}
                type="button"
                role="menuitem"
                disabled={disabled || busy}
                onClick={() => void download(id)}
                aria-label={`Descargar PDF ${label}`}
                className="flex min-h-[44px] w-full items-center gap-2 px-3 text-sm font-semibold text-stone-700 hover:bg-stone-100 disabled:opacity-50"
              >
                <Icon className={clsx('h-4 w-4 shrink-0', color)} strokeWidth={2.25} />
                {label}
              </button>
            ))}
          </div>
        )}
      </div>

      {saved && (
        <div role="status" className="col-span-2 flex flex-wrap items-center gap-2 rounded-xl border border-green-200 bg-green-50 px-3 py-2">
          <p className="min-w-0 flex-1 basis-40 text-xs [overflow-wrap:anywhere] text-green-900">{savedText(saved)}</p>
          {saved.kind === 'android' && (
            <button
              type="button"
              onClick={() => void share(saved)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary-600 px-3 py-2 text-xs font-semibold text-white"
            >
              <Share2 size={14} aria-hidden />
              Compartir
            </button>
          )}
          {saved.kind === 'desktop' && (
            <button
              type="button"
              onClick={() => void showInFolder(saved.path)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-50"
            >
              <FolderOpen size={14} aria-hidden />
              Mostrar en carpeta
            </button>
          )}
        </div>
      )}
    </>
  )
}
