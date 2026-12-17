import { clsx } from 'clsx'

/** Bloque gris animado. Respeta prefers-reduced-motion (queda estático). */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={clsx('animate-pulse motion-reduce:animate-none rounded-md bg-stone-200/80', className)} />
}

/** Contenedor accesible: avisa «ocupado» a lectores de pantalla sin texto visible. */
export function SkeletonRegion({ label = 'Cargando…', className, children }: { label?: string; className?: string; children: React.ReactNode }) {
  return (
    <div role="status" aria-busy="true" aria-live="polite" className={className}>
      <span className="sr-only">{label}</span>
      {children}
    </div>
  )
}
