import { describe, expect, it } from 'vitest'
import { writeXlsx } from 'hucre'
import { CONTACT_IMPORT_COLUMNS, validateContactExcel } from './contactImport'

async function fileFrom(rows: (string | number)[][]) {
  const bytes = await writeXlsx({ sheets: [{ name: 'Clientes', rows }] })
  return new File([bytes as unknown as BlobPart], 'c.xlsx')
}

describe('validateContactExcel – país', () => {
  it('la plantilla incluye la columna pais', () => {
    expect(CONTACT_IMPORT_COLUMNS).toContain('pais')
  })

  it('lee pais en mayúsculas y vacío si falta la celda', async () => {
    const f = await fileFrom([
      ['tipo', 'numero_documento', 'nombre', 'direccion', 'ubigeo', 'pais'],
      ['cliente', '20123456789', 'Hotel', 'Av. Sol 1', '080101', 'us'],
      ['cliente', '20987654321', 'Otro', 'Jr. Lima', '', ''],
    ])
    const v = await validateContactExcel(f)
    expect(v.errors).toEqual([])
    expect(v.rows.map((r) => r.country)).toEqual(['US', ''])
  })

  it('un archivo antiguo sin columna pais sigue funcionando', async () => {
    const f = await fileFrom([
      ['numero_documento', 'nombre'],
      ['20123456789', 'Hotel'],
    ])
    const v = await validateContactExcel(f)
    expect(v.errors).toEqual([])
    expect(v.rows[0].country).toBe('')
  })

  it('rechaza pais de más de 2 letras', async () => {
    const f = await fileFrom([
      ['numero_documento', 'nombre', 'pais'],
      ['20123456789', 'Hotel', 'PERU'],
    ])
    const v = await validateContactExcel(f)
    expect(v.errors.length).toBeGreaterThan(0)
  })
})
