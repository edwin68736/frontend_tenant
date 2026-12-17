import { useLayoutEffect, useState } from 'react'

/**
 * true durante `ms` justo después de que `open` pasa a true (o al montar abierto).
 * Sirve para aplicar la clase `cascade-form` solo en la entrada del modal/formulario y no
 * retrasar campos que aparecen después (p. ej. al cambiar un selector).
 * useLayoutEffect: la clase entra antes del primer pintado, sin destello.
 */
export function useIntroCascade(open: boolean, ms = 700): boolean {
  const [intro, setIntro] = useState(open)
  useLayoutEffect(() => {
    if (!open) {
      setIntro(false)
      return
    }
    setIntro(true)
    const t = window.setTimeout(() => setIntro(false), ms)
    return () => window.clearTimeout(t)
  }, [open, ms])
  return open && intro
}
