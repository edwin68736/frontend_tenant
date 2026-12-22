import { useEffect, useMemo, useRef, useState } from 'react'
import { Modal } from '@/components/ui/Modal'
import { checkSerials, distributePasted, resizeSerials } from '@/utils/initialSerials'

type Props = {
  open: boolean
  productName: string
  /** Una casilla por unidad del stock inicial. */
  quantity: number
  serials: string[]
  onSave: (serials: string[]) => void
  onClose: () => void
}

/** Series del stock inicial de un producto nuevo: una casilla por unidad (Enter o el lector pasan a la siguiente). */
export function InitialSerialsModal({ open, productName, quantity, serials, onSave, onClose }: Props) {
  const [values, setValues] = useState<string[]>([])
  const refs = useRef<(HTMLInputElement | null)[]>([])

  useEffect(() => {
    if (!open) return
    const next = resizeSerials(serials, quantity)
    setValues(next)
    const firstEmpty = next.findIndex((s) => !s.trim())
    requestAnimationFrame(() => refs.current[firstEmpty >= 0 ? firstEmpty : 0]?.focus())
    // Solo al abrir: lo que se escribe después no debe reiniciar las casillas.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const check = useMemo(() => checkSerials(values, quantity), [values, quantity])

  const setAt = (i: number, v: string) => setValues((cur) => cur.map((x, j) => (j === i ? v : x)))

  const focusNext = (i: number) => {
    const target = refs.current[i + 1]
    if (target) target.focus()
    else (document.getElementById('initial-serials-save') as HTMLButtonElement | null)?.focus()
  }

  const submit = () => {
    if (!check.ok) return
    onSave(values.map((s) => s.trim()))
  }

  return (
    <Modal open={open} onClose={onClose} stacked closeOnBackdropClick={false} contentClassName="max-w-md">
      <div>
        <h3 className="text-lg font-semibold text-gray-900">Series del stock inicial</h3>
        <p className="mt-0.5 text-sm text-gray-500 truncate">{productName || 'Producto nuevo'}</p>
        <p className="mt-2 text-xs text-gray-500">
          Una serie por unidad. Con el lector, cada lectura pasa sola a la siguiente casilla.
        </p>
      </div>

      <div className="max-h-[50dvh] overflow-y-auto space-y-2 pr-1" data-testid="initial-serials-list">
        {values.map((v, i) => {
          const dup = check.duplicates.has(i)
          return (
            <div key={i} className="flex items-center gap-2">
              <span className="w-8 shrink-0 text-right text-xs tabular-nums text-gray-400">{i + 1}</span>
              <input
                ref={(el) => {
                  refs.current[i] = el
                }}
                type="text"
                value={v}
                aria-label={`Serie ${i + 1}`}
                placeholder={`Serie ${i + 1}`}
                autoComplete="off"
                maxLength={200}
                onChange={(e) => setAt(i, e.target.value)}
                onPaste={(e) => {
                  const text = e.clipboardData.getData('text')
                  if (/[\r\n,;\t]/.test(text)) {
                    e.preventDefault()
                    setValues((cur) => distributePasted(cur, i, text))
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    if (i === values.length - 1 && check.ok) submit()
                    else focusNext(i)
                  }
                }}
                className={`w-full rounded-lg border px-3 py-2 font-mono text-sm ${
                  dup ? 'border-red-400 bg-red-50' : 'border-gray-200'
                }`}
              />
            </div>
          )
        })}
      </div>

      <div className="flex items-center justify-between text-xs">
        <span className={check.ok ? 'text-green-700' : 'text-gray-500'}>
          {check.filled} de {quantity} series
        </span>
        {!check.ok && check.message && <span className="text-red-600">{check.message}</span>}
      </div>

      <div className="flex gap-2">
        <button type="button" onClick={onClose} className="flex-1 rounded-xl border border-gray-200 px-4 py-2.5 text-sm font-medium text-gray-700">
          Cancelar
        </button>
        <button
          id="initial-serials-save"
          type="button"
          onClick={submit}
          disabled={!check.ok}
          className="flex-1 rounded-xl bg-green-600 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
        >
          Guardar series
        </button>
      </div>
    </Modal>
  )
}
