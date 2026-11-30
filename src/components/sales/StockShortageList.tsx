import { AlertTriangle } from 'lucide-react'
import { shortageText, type StockShortage } from '@/utils/stockAvailability'

/** Faltantes de stock antes de convertir una cotización o un pedido web en venta. */
export function StockShortageList({ shortages, canViewStock }: { shortages: StockShortage[]; canViewStock: boolean }) {
  if (shortages.length === 0) return null
  return (
    <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
      <p className="flex items-center gap-1.5 font-semibold">
        <AlertTriangle size={14} className="shrink-0" /> Stock insuficiente
      </p>
      <ul className="mt-1 max-h-32 list-disc overflow-y-auto pl-5">
        {shortages.map((s, i) => (
          <li key={i}>{shortageText(s, canViewStock)}</li>
        ))}
      </ul>
    </div>
  )
}
