import clsx from 'clsx'
import { useTranslation } from 'react-i18next'
import type { AppointmentStatus } from '@/lib/types'

export const STATUS_STYLE: Record<AppointmentStatus, { chip: string; bar: string; text: string }> = {
  scheduled:            { chip: 'bg-pri-soft text-pri',   bar: 'bg-pri',   text: 'text-pri' },
  pending_confirmation: { chip: 'bg-warn-soft text-warn', bar: 'bg-warn',  text: 'text-warn' },
  confirmed:            { chip: 'bg-ok-soft text-ok',     bar: 'bg-ok',    text: 'text-ok' },
  completed:            { chip: 'bg-info-soft text-info', bar: 'bg-info',  text: 'text-info' },
  cancelled:            { chip: 'bg-bg text-mut line-through', bar: 'bg-mut', text: 'text-mut' },
  no_show:              { chip: 'bg-acc-soft text-acc',   bar: 'bg-acc',   text: 'text-acc' },
}

export function StatusBadge({ status, className }: { status: AppointmentStatus; className?: string }) {
  const { t } = useTranslation()
  return (
    <span className={clsx('inline-block rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap', STATUS_STYLE[status].chip, className)}>
      {t(`status.${status}`)}
    </span>
  )
}

export function Tag({ children, tone = 'pri', className }: { children: React.ReactNode; tone?: 'pri' | 'warn' | 'acc' | 'ok' | 'mut' | 'info'; className?: string }) {
  const map = { pri: 'bg-pri-soft text-pri', warn: 'bg-warn-soft text-warn', acc: 'bg-acc-soft text-acc', ok: 'bg-ok-soft text-ok', mut: 'bg-bg text-mut', info: 'bg-info-soft text-info' }
  return <span className={clsx('inline-block rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap', map[tone], className)}>{children}</span>
}
