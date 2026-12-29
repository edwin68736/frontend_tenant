import { downloadXlsxBytes } from '@/utils/downloadXlsx'
import { writeXlsx, type CellValue } from 'hucre'
import {  } from '@/utils/formatNumber'

export interface ExportColumn<T = Record<string, unknown>> {
  key: keyof T | string
  label: string
  format?: (val: unknown, row: T) => string | number
  /** Si true, Excel recibe el valor numérico en bruto (útil para columnas monetarias). */
  excelNumber?: boolean
  /** Valor de la celda de Excel cuando no sale directo de `row[key]` (calculado o con texto de respaldo).
   *  `format` es para pantalla y PDF (lleva coma de miles); aquí va el número sin formatear. */
  excelValue?: (val: unknown, row: T) => number | string
}

export async function exportTableToExcel<T extends object>(
  sheetName: string,
  columns: ExportColumn<T>[],
  data: T[],
  filename?: string,
  /** Fila extra al final (ej. totales). Opt-in: quien no la pase mantiene el export de siempre
   *  sin fila agregada — Kardex, Productos, etc. no la necesitan (o directamente no tendría
   *  sentido sumar sus columnas, como un saldo corriente). */
  footerRow?: CellValue[] | CellValue[][],
): Promise<void> {
  const headers: CellValue[] = columns.map(c => c.label)
  const body: CellValue[][] = data.map(row =>
    columns.map(col => {
      const raw = row[col.key as keyof T]
      if (col.excelValue) return col.excelValue(raw, row)
      if (col.excelNumber) {
        const n = Number(raw)
        return Number.isFinite(n) ? n : ''
      }
      if (col.format) return col.format(raw, row) as CellValue
      return raw != null ? String(raw) : ''
    })
  )
  const rows: CellValue[][] = [headers, ...body]
  if (footerRow) {
    // Una sola fila (CellValue[]) o varias (p. ej. una por moneda).
    if (Array.isArray(footerRow[0])) rows.push(...(footerRow as CellValue[][]))
    else rows.push(footerRow as CellValue[])
  }
  const bytes = await writeXlsx({
    sheets: [{ name: sheetName.slice(0, 31), rows }],
  })
  await downloadXlsxBytes(bytes, filename ?? `${sheetName.replace(/\s+/g, '-')}.xlsx`)
}
