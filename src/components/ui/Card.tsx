import clsx from 'clsx'
import type { HTMLAttributes, ReactNode } from 'react'

export function Card({ className, children, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div {...rest} className={clsx('card p-4', className)}>{children}</div>
}

export function CardHeader({ title, subtitle, actions }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 mb-3">
      <h3 className="text-[17px] font-semibold">{title}</h3>
      {subtitle && <span className="text-sm text-mut">{subtitle}</span>}
      {actions && <div className="ms-auto flex gap-2">{actions}</div>}
    </div>
  )
}

export function Kpi({ label, value, hint, tone = 'default' }: { label: ReactNode; value: ReactNode; hint?: ReactNode; tone?: 'default' | 'hi' | 'warn' | 'acc' | 'ok' }) {
  return (
    <div className={clsx('rounded-xl border p-3.5',
      tone === 'hi' ? 'bg-pri text-white border-pri' : 'bg-panel border-line',
      tone === 'warn' && 'border-warn/40', tone === 'acc' && 'border-acc/40', tone === 'ok' && 'border-ok/40')}>
      <div className={clsx('text-[13px]', tone === 'hi' ? 'text-white/85' : 'text-mut')}>{label}</div>
      <div className={clsx('text-[26px] font-bold tabular leading-tight',
        tone === 'warn' && 'text-warn', tone === 'acc' && 'text-acc', tone === 'ok' && 'text-ok')}>{value}</div>
      {hint && <div className={clsx('text-xs mt-0.5', tone === 'hi' ? 'text-white/80' : 'text-mut')}>{hint}</div>}
    </div>
  )
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <div className="text-center text-mut py-8 px-3 text-sm">{children}</div>
}

export function Spinner({ className }: { className?: string }) {
  return <div className={clsx('flex justify-center py-8', className)}><span className="size-6 rounded-full border-[3px] border-pri border-t-transparent animate-spin" /></div>
}
