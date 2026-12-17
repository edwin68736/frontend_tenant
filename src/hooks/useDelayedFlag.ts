import { useEffect, useRef, useState } from 'react'

/**
 * Anti-parpadeo para skeletons: devuelve true solo si `active` dura más de `delayMs`,
 * y una vez mostrado lo mantiene al menos `minShowMs` (para no "destellar").
 * Con cargas rápidas (< delayMs) nunca se ve el skeleton.
 */
export function useDelayedFlag(active: boolean, delayMs = 150, minShowMs = 350): boolean {
  const [shown, setShown] = useState(false)
  const shownAt = useRef(0)

  useEffect(() => {
    if (active) {
      const t = window.setTimeout(() => {
        shownAt.current = Date.now()
        setShown(true)
      }, delayMs)
      return () => window.clearTimeout(t)
    }
    if (!shown) return
    const left = Math.max(0, minShowMs - (Date.now() - shownAt.current))
    const t = window.setTimeout(() => setShown(false), left)
    return () => window.clearTimeout(t)
  }, [active, delayMs, minShowMs, shown])

  return shown
}
