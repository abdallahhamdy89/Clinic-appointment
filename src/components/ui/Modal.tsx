import { useEffect, type ReactNode } from 'react'
import { X } from 'lucide-react'
import clsx from 'clsx'

export function Modal({ title, onClose, children, footer, wide }: { title: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = '' }
  }, [onClose])
  return (
    <div className="fixed inset-0 z-40 bg-[rgba(5,15,20,.5)] grid place-items-center p-3" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div role="dialog" aria-modal="true" className={clsx('dlg-enter bg-panel rounded-2xl w-full max-h-[92vh] flex flex-col shadow-2xl', wide ? 'max-w-4xl' : 'max-w-2xl')}>
        <div className="flex items-center justify-between px-4 py-3 border-b border-line">
          <h3 className="text-[17px] font-semibold">{title}</h3>
          <button type="button" onClick={onClose} aria-label="close" className="size-10 grid place-items-center rounded-lg text-mut hover:bg-bg cursor-pointer"><X className="size-5" /></button>
        </div>
        <div className="p-4 overflow-auto">{children}</div>
        {footer && <div className="flex flex-wrap gap-2 px-4 py-3 border-t border-line">{footer}</div>}
      </div>
    </div>
  )
}
