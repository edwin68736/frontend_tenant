import { useEffect, useState, type ReactNode } from 'react'
import { clsx } from 'clsx'
import { useDelayedFlag } from '@/hooks/useDelayedFlag'

/** Bloque gris animado. Respeta prefers-reduced-motion (queda estático). */
export function Skeleton({ className, style }: { className?: string; style?: React.CSSProperties }) {
  return <div aria-hidden style={style} className={clsx('animate-pulse motion-reduce:animate-none rounded-md bg-stone-200/80', className)} />
}

/** Contenedor accesible: avisa «ocupado» a lectores de pantalla sin texto visible. */
export function SkeletonRegion({ label = 'Cargando…', className, children }: { label?: string; className?: string; children: ReactNode }) {
  return (
    <div role="status" aria-busy="true" aria-live="polite" className={className}>
      <span className="sr-only">{label}</span>
      {children}
    </div>
  )
}

/** No pinta nada hasta pasados `delayMs`: con cargas rápidas el skeleton nunca llega a verse. */
export function Deferred({ delayMs = 120, children }: { delayMs?: number; children: ReactNode }) {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    const t = window.setTimeout(() => setReady(true), delayMs)
    return () => window.clearTimeout(t)
  }, [delayMs])
  return ready ? <>{children}</> : null
}

const LINE_WIDTHS = ['w-11/12', 'w-4/5', 'w-full', 'w-3/4', 'w-5/6', 'w-2/3']

/** Filas de tabla/lista genéricas (div). */
export function SkeletonRows({ rows = 6, className, label }: { rows?: number; className?: string; label?: string }) {
  return (
    <Deferred>
      <SkeletonRegion label={label} className={clsx('space-y-3 p-4', className)}>
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="flex items-center gap-4">
            <Skeleton className="h-4 w-10 shrink-0" />
            <Skeleton className={clsx('h-4', LINE_WIDTHS[i % LINE_WIDTHS.length])} />
            <Skeleton className="hidden h-4 w-20 shrink-0 sm:block" />
          </div>
        ))}
      </SkeletonRegion>
    </Deferred>
  )
}

/** Filas `<tr>` para poner dentro de un <tbody> existente (mantiene las columnas de la tabla). */
export function SkeletonTableRows({ rows = 6, cols, label = 'Cargando…' }: { rows?: number; cols: number; label?: string }) {
  return (
    <Deferred>
      {Array.from({ length: rows }).map((_, r) => (
        <tr key={r} className="border-b border-gray-50" aria-hidden={r > 0 ? true : undefined}>
          {Array.from({ length: cols }).map((__, c) => (
            <td key={c} className="px-4 py-3">
              {r === 0 && c === 0 && <span className="sr-only" role="status">{label}</span>}
              <Skeleton className={clsx('h-4', c === 0 ? 'w-12' : LINE_WIDTHS[(r + c) % LINE_WIDTHS.length])} />
            </td>
          ))}
        </tr>
      ))}
    </Deferred>
  )
}

/** Grilla de tarjetas (productos, métricas…). */
export function SkeletonCards({ count = 8, className }: { count?: number; className?: string }) {
  return (
    <Deferred>
      <SkeletonRegion className={clsx('grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4', className)}>
        {Array.from({ length: count }).map((_, i) => (
          <div key={i} className="rounded-xl border border-stone-200 bg-white p-3">
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="mt-3 h-7 w-3/4" />
          </div>
        ))}
      </SkeletonRegion>
    </Deferred>
  )
}

/** Lista con avatar + dos líneas (modales, perfiles). */
export function SkeletonList({ rows = 4, className }: { rows?: number; className?: string }) {
  return (
    <Deferred>
      <SkeletonRegion className={clsx('space-y-4 py-2', className)}>
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="flex items-center gap-3">
            <Skeleton className="h-10 w-10 shrink-0 rounded-lg" />
            <div className="flex-1 space-y-1.5"><Skeleton className="h-3.5 w-2/3" /><Skeleton className="h-3 w-1/3" /></div>
          </div>
        ))}
      </SkeletonRegion>
    </Deferred>
  )
}

/** Formulario: etiqueta + input por campo. */
export function SkeletonForm({ fields = 4, className }: { fields?: number; className?: string }) {
  return (
    <Deferred>
      <SkeletonRegion className={clsx('space-y-4 py-2', className)}>
        {Array.from({ length: fields }).map((_, i) => (
          <div key={i}><Skeleton className="h-3 w-24" /><Skeleton className="mt-2 h-10 w-full" /></div>
        ))}
      </SkeletonRegion>
    </Deferred>
  )
}

/** Gráfico: altura fija para que el layout no salte. */
export function SkeletonChart({ className }: { className?: string }) {
  return (
    <Deferred>
      <SkeletonRegion className={clsx('flex h-full min-h-[10rem] items-end gap-2 p-2', className)}>
        {[40, 65, 50, 80, 55, 70, 45, 60].map((h, i) => (
          <Skeleton key={i} className="flex-1 rounded-t-md rounded-b-none" style={{ height: `${h}%` }} />
        ))}
      </SkeletonRegion>
    </Deferred>
  )
}

/** Skeleton de página completa (fallback de rutas): título, filtros y tabla. */
export function PageSkeleton() {
  return (
    <Deferred delayMs={150}>
      <SkeletonRegion label="Cargando página…" className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <Skeleton className="h-7 w-48" />
          <Skeleton className="h-9 w-32" />
        </div>
        <div className="flex gap-2"><Skeleton className="h-9 w-44" /><Skeleton className="h-9 w-32" /><Skeleton className="h-9 w-32" /></div>
        <div className="rounded-2xl bg-white p-2 shadow-sm">
          <div className="space-y-3 p-3">
            <Skeleton className="h-8 w-full" />
            {Array.from({ length: 7 }).map((_, i) => <Skeleton key={i} className={clsx('h-5', LINE_WIDTHS[i % LINE_WIDTHS.length])} />)}
          </div>
        </div>
      </SkeletonRegion>
    </Deferred>
  )
}

/**
 * Capa de carga sobre una tabla (el contenedor padre debe ser `relative`).
 * - Sin datos (carga inicial): skeleton de filas.
 * - Con datos previos (refiltrado/paginación): datos atenuados + barra fina arriba.
 */
export function LoadingVeil({ loading, empty = false, rows = 6 }: { loading: boolean; empty?: boolean; rows?: number }) {
  const show = useDelayedFlag(loading, 120)
  if (!show) return null
  if (empty) {
    return (
      <div className="absolute inset-0 z-10 overflow-hidden bg-white">
        <SkeletonRows rows={rows} />
      </div>
    )
  }
  return (
    <div className="absolute inset-0 z-10 bg-white/60" role="status" aria-busy="true" aria-live="polite">
      <span className="sr-only">Cargando…</span>
      <div className="h-0.5 w-full animate-pulse motion-reduce:animate-none bg-[rgb(var(--p600))]" />
    </div>
  )
}

/** `<LoadingBoundary loading skeleton>`: muestra el skeleton mientras carga y el contenido después. */
export function LoadingBoundary({ loading, skeleton, children }: { loading: boolean; skeleton?: ReactNode; children: ReactNode }) {
  if (loading) return <>{skeleton ?? <SkeletonRows />}</>
  return <>{children}</>
}
