import { Skeleton, SkeletonRegion } from '@/components/ui/skeleton/Skeleton'

/** Misma grilla que el catálogo del POS (auto-fill + container query) para no saltar al cargar. */
export function PosProductGridSkeleton({ mode = 'grid' }: { mode?: 'grid' | 'list' }) {
  return (
    <SkeletonRegion label="Cargando productos…" className="w-full">
      <div className={mode === 'list' ? 'flex flex-col' : 'grid gap-2.5 justify-items-stretch'} style={mode === 'list' ? undefined : POS_GRID_STYLE}>
        <PosGridCells mode={mode} />
      </div>
    </SkeletonRegion>
  )
}

export const POS_GRID_STYLE = { gridTemplateColumns: 'repeat(auto-fill, minmax(max(100px, calc((100cqw - 70px) / 6)), 1fr))' } as const

/** Pantalla completa del POS mientras se comprueba la caja: categorías + buscador + grilla + carrito. */
export function PosPageSkeleton({ mode = 'grid' }: { mode?: 'grid' | 'list' }) {
  return (
    <SkeletonRegion
      label="Cargando punto de venta…"
      className="pos-layout -m-2 flex h-[calc(100%+1rem)] min-h-[28rem] flex-col overflow-hidden pt-2 sm:-m-3 sm:h-[calc(100%+1.5rem)] sm:pt-3 md:-m-4 md:h-[calc(100%+2rem)] md:pt-3"
    >
      <div className="flex w-full min-w-0 flex-1 flex-col min-h-0 overflow-hidden">
        <div className="mb-2 flex gap-1.5 overflow-hidden pb-2 pt-0.5">
          {["w-14", "w-24", "w-20", "w-28", "w-20", "w-24"].map((w, i) => <Skeleton key={i} className={`h-7 shrink-0 rounded-lg ${w}`} />)}
        </div>
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-stone-200/80 bg-white shadow-sm sm:rounded-2xl">
          <div className="shrink-0 border-b border-stone-100 px-2 py-1.5 sm:px-3 sm:py-2">
            <div className="flex items-center gap-2"><Skeleton className="h-9 flex-1" /><Skeleton className="h-9 w-24" /></div>
          </div>
          <div className="min-h-0 flex-1 overflow-hidden p-1.5 sm:p-3" style={{ containerType: 'inline-size' }}>
            <div className={mode === 'list' ? '' : 'grid gap-2.5'} style={mode === 'list' ? undefined : POS_GRID_STYLE}>
              <PosGridCells mode={mode} />
            </div>
          </div>
        </div>
      </div>
      <div className="hidden md:flex md:w-80 lg:w-[22rem] md:h-full md:flex-shrink-0 flex-col overflow-hidden rounded-2xl border border-stone-200/80 bg-white shadow-sm">
        <div className="border-b border-gray-100 px-4 py-3"><Skeleton className="h-5 w-28" /></div>
        <div className="flex-1 space-y-4 p-4">
          {[0, 1, 2].map(i => (
            <div key={i} className="flex items-center gap-3"><Skeleton className="h-10 w-10 rounded-lg" /><div className="flex-1 space-y-1.5"><Skeleton className="h-3.5 w-3/4" /><Skeleton className="h-3 w-1/3" /></div></div>
          ))}
        </div>
        <div className="space-y-2 border-t border-gray-100 p-4"><Skeleton className="h-4 w-full" /><Skeleton className="h-10 w-full rounded-xl" /></div>
      </div>
    </SkeletonRegion>
  )
}

function PosGridCells({ mode }: { mode: 'grid' | 'list' }) {
  return (
    <>
      {Array.from({ length: mode === 'list' ? 10 : 18 }).map((_, i) =>
        mode === 'list' ? (
          <div key={i} className="mb-1.5 flex items-center gap-3 rounded-xl border border-stone-200 p-2"><Skeleton className="h-12 w-12 rounded-lg" /><Skeleton className="h-4 flex-1" /></div>
        ) : (
          <div key={i} className="rounded-xl border border-stone-200 bg-stone-50/50 p-2"><Skeleton className="aspect-square w-full rounded-lg" /><Skeleton className="mt-2 h-3.5 w-4/5" /><Skeleton className="mt-1.5 h-4 w-1/2" /></div>
        ),
      )}
    </>
  )
}
