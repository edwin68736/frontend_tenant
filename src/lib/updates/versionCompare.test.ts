import { describe, expect, it } from 'vitest'
import { compareVersions, isNewerVersion } from './versionCompare'

describe('compareVersions', () => {
  it.each([
    ['2.10.0', '2.9.9', 1],
    ['2.5.0', '2.5.0', 0],
    ['1.9.0', '2.0.0', -1],
    ['v2.5.1', '2.5.0', 1],
    ['2.5', '2.5.0', 0],
    ['2.5.0-beta', '2.5.0', 0],
    ['', '0.0.1', -1],
    ['10.0.0', '9.99.99', 1],
  ])('%s vs %s = %i', (a, b, want) => {
    expect(compareVersions(a, b)).toBe(want)
  })
  it('isNewerVersion solo es true si es estrictamente mayor', () => {
    expect(isNewerVersion('2.6.0', '2.5.0')).toBe(true)
    expect(isNewerVersion('2.5.0', '2.5.0')).toBe(false)
    expect(isNewerVersion('2.4.9', '2.5.0')).toBe(false)
  })
})
