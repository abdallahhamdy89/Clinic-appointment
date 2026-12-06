import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react'
import clsx from 'clsx'

type Kind = 'ok' | 'error' | 'info'
interface Toast { id: number; text: string; kind: Kind }
interface ToastCtx { toast: (text: string, kind?: Kind) => void }
const Ctx = createContext<ToastCtx | null>(null)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([])
  const seq = useRef(0)
  const toast = useCallback((text: string, kind: Kind = 'ok') => {
    const id = ++seq.current
    setItems((xs) => [...xs, { id, text, kind }])
    setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== id)), kind === 'error' ? 5000 : 3200)
  }, [])
  return (
    <Ctx.Provider value={{ toast }}>
      {children}
      <div className="fixed bottom-4 inset-x-0 z-50 flex flex-col items-center gap-2 pointer-events-none px-3">
        {items.map((t) => (
          <div key={t.id} role="status"
            className={clsx('pointer-events-auto rounded-[10px] px-4 py-2.5 text-sm shadow-lg max-w-[92vw]',
              t.kind === 'error' ? 'bg-acc text-white' : t.kind === 'info' ? 'bg-info text-white' : 'bg-ink text-bg')}>
            {t.text}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  )
}
export function useToast() {
  const v = useContext(Ctx)
  if (!v) throw new Error('useToast outside ToastProvider')
  return v
}
