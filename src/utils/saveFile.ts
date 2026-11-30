import { isCapacitorAndroid, isTauriDesktop } from '@/lib/platform/detect'
import { downloadViaAnchor, writeBlobToAndroidDocuments } from '@/utils/downloadBlob'
import { blobToBase64 } from '@/utils/receiptShare'

/** Dónde terminó el archivo, para poder decírselo al usuario. */
export type SaveResult =
  | { kind: 'cancelled' }
  /** App de Windows: ruta completa elegida en «Guardar como». */
  | { kind: 'desktop'; fileName: string; path: string }
  /** Navegador con «Guardar como»: no entrega la carpeta, solo el nombre elegido. */
  | { kind: 'picker'; fileName: string }
  /** Sin «Guardar como»: va a la carpeta de descargas del navegador. */
  | { kind: 'downloads'; fileName: string }
  /** Android: `location` es null si no se pudo escribir en Documentos (queda compartirlo). */
  | { kind: 'android'; fileName: string; location: string | null; blob: Blob }

type SaveFilePicker = (options: {
  suggestedName: string
  types?: { description: string; accept: Record<string, string[]> }[]
}) => Promise<{
  name: string
  createWritable: () => Promise<{ write: (data: Blob) => Promise<void>; close: () => Promise<void> }>
}>

function viaDownloads(blob: Blob, fileName: string): SaveResult {
  downloadViaAnchor(blob, fileName)
  return { kind: 'downloads', fileName }
}

/**
 * Guarda un PDF preguntando dónde, según la plataforma. Recibe el generador y no el blob porque el
 * navegador solo abre «Guardar como» justo después del clic: se pregunta antes de generar.
 */
export async function savePdfAskingWhere(fileName: string, makeBlob: () => Promise<Blob>): Promise<SaveResult> {
  if (isCapacitorAndroid()) {
    const blob = await makeBlob()
    try {
      return { kind: 'android', fileName, blob, location: await writeBlobToAndroidDocuments(blob, fileName) }
    } catch (e) {
      // Android 10 o anterior no deja escribir en Documentos sin permiso de almacenamiento.
      console.warn('[savePdfAskingWhere] Documentos', e)
      return { kind: 'android', fileName, blob, location: null }
    }
  }

  if (isTauriDesktop()) {
    const blob = await makeBlob()
    try {
      const { invoke } = await import('@tauri-apps/api/core')
      const path = await invoke<string | null>('save_file_as', { fileName, dataBase64: await blobToBase64(blob) })
      return path ? { kind: 'desktop', fileName, path } : { kind: 'cancelled' }
    } catch (e) {
      console.warn('[savePdfAskingWhere] save_file_as', e)
      return viaDownloads(blob, fileName)
    }
  }

  const picker = (window as unknown as { showSaveFilePicker?: SaveFilePicker }).showSaveFilePicker
  if (!picker) return viaDownloads(await makeBlob(), fileName)

  let handle: Awaited<ReturnType<SaveFilePicker>>
  try {
    handle = await picker.call(window, {
      suggestedName: fileName,
      types: [{ description: 'PDF', accept: { 'application/pdf': ['.pdf'] } }],
    })
  } catch (e) {
    if ((e as Error)?.name === 'AbortError') return { kind: 'cancelled' }
    // Bloqueado por el navegador (p. ej. dentro de un iframe): descarga normal.
    console.warn('[savePdfAskingWhere] showSaveFilePicker', e)
    return viaDownloads(await makeBlob(), fileName)
  }
  const writable = await handle.createWritable()
  await writable.write(await makeBlob())
  await writable.close()
  return { kind: 'picker', fileName: handle.name }
}
