/** Compara versiones x.y.z (ignora prefijo «v» y sufijos como «-beta»). -1 si a<b, 0 si iguales, 1 si a>b. */
export function compareVersions(a: string, b: string): number {
  const parse = (v: string): number[] =>
    String(v ?? '')
      .trim()
      .replace(/^v/i, '')
      .split('.')
      .slice(0, 3)
      .map((p) => {
        const n = parseInt(p, 10)
        return Number.isFinite(n) ? n : 0
      })
  const x = parse(a)
  const y = parse(b)
  for (let i = 0; i < 3; i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0)
    if (d !== 0) return d < 0 ? -1 : 1
  }
  return 0
}

export function isNewerVersion(candidate: string, current: string): boolean {
  return compareVersions(candidate, current) > 0
}
