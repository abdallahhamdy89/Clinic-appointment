import clsx from 'clsx'
import type { ButtonHTMLAttributes } from 'react'

type Variant = 'primary' | 'default' | 'danger' | 'ghost' | 'ok'
type Size = 'md' | 'sm' | 'xs'

export function Button({ variant = 'default', size = 'md', className, loading, children, disabled, ...rest }:
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size; loading?: boolean }) {
  return (
    <button
      {...rest}
      disabled={disabled || loading}
      className={clsx(
        'inline-flex items-center justify-center gap-1.5 font-semibold rounded-[10px] border whitespace-nowrap transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed',
        size === 'md' && 'min-h-11 px-4 text-[15px]',
        size === 'sm' && 'min-h-9 px-3 text-sm rounded-lg',
        size === 'xs' && 'min-h-7 px-2 text-xs rounded-md',
        variant === 'primary' && 'bg-pri text-white border-pri hover:bg-[#085a60]',
        variant === 'ok' && 'bg-ok text-white border-ok hover:opacity-90',
        variant === 'default' && 'bg-panel text-ink border-line hover:bg-bg',
        variant === 'danger' && 'bg-panel text-acc border-line hover:bg-acc-soft',
        variant === 'ghost' && 'bg-transparent text-ink border-transparent hover:bg-bg',
        className,
      )}
    >
      {loading && <span className="inline-block size-3.5 rounded-full border-2 border-current border-t-transparent animate-spin" />}
      {children}
    </button>
  )
}
