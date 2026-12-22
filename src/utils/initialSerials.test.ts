import { describe, expect, it } from 'vitest'
import { MAX_INITIAL_SERIALS, checkSerials, distributePasted, resizeSerials } from './initialSerials'

describe('series iniciales', () => {
  it('resizeSerials conserva lo escrito, agrega vacías y recorta', () => {
    expect(resizeSerials(['A'], 3)).toEqual(['A', '', ''])
    expect(resizeSerials(['A', 'B', 'C'], 2)).toEqual(['A', 'B'])
    expect(resizeSerials(undefined, 0)).toEqual([])
    expect(resizeSerials(['A'], 2.9)).toEqual(['A', ''])
    expect(resizeSerials([], 10_000)).toHaveLength(MAX_INITIAL_SERIALS)
  })

  it('checkSerials exige una serie por unidad', () => {
    expect(checkSerials(['A', ''], 2)).toMatchObject({ ok: false, filled: 1 })
    expect(checkSerials(['A', 'B'], 2).ok).toBe(true)
    expect(checkSerials([], 0).ok).toBe(true)
  })

  it('checkSerials marca repetidas sin distinguir mayúsculas ni espacios', () => {
    const r = checkSerials(['ab1', 'X', ' AB1 '], 3)
    expect(r.ok).toBe(false)
    expect([...r.duplicates].sort()).toEqual([0, 2])
    expect(r.message).toMatch(/repetidas/)
  })

  it('distributePasted reparte líneas/comas desde la casilla actual sin pasarse', () => {
    expect(distributePasted(['', '', ''], 0, 'A\nB\nC')).toEqual(['A', 'B', 'C'])
    expect(distributePasted(['', '', ''], 1, 'A, B, C')).toEqual(['', 'A', 'B'])
    expect(distributePasted(['x', ''], 0, '  ')).toEqual(['x', ''])
  })
})
