import { useTranslation } from 'react-i18next'
import { RotateCcw } from 'lucide-react'
import clsx from 'clsx'
import { useClinic } from '@/features/auth/ClinicProvider'
import { useUsage } from '@/lib/queries'
import { fmtDate } from '@/lib/time'
import { Button } from '@/components/ui/Button'
import { Card, CardHeader, Kpi, Spinner } from '@/components/ui/Card'
import { Tag } from '@/components/ui/StatusBadge'
import { useToast } from '@/components/ui/Toast'
import { rpcErrorText, useResetDemo } from './api'

function UsageBar({ label, used, max }: { label: string; used: number; max: number }) {
  const { t } = useTranslation()
  const unlimited = max <= 0
  const pct = unlimited ? 0 : Math.min(100, Math.round((used / max) * 100))
  const tone = pct >= 100 ? 'bg-acc' : pct >= 80 ? 'bg-warn' : 'bg-pri'
  return (
    <div>
      <div className="flex items-baseline justify-between text-sm mb-1">
        <span className="font-medium">{label}</span>
        <span className="tabular text-mut" dir="ltr">{used.toLocaleString()} / {unlimited ? t('settings.unlimited') : max.toLocaleString()}</span>
      </div>
      <div className="h-2.5 rounded-full bg-bg overflow-hidden" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
        <div className={clsx('h-full rounded-full transition-[width]', tone)} style={{ width: `${pct}%` }} />
      </div>
    </div>
  )
}

export function PlanTab() {
  const { t } = useTranslation()
  const { clinic, clinicId, tz, locale, canManage } = useClinic()
  const { toast } = useToast()
  const usage = useUsage(clinicId)
  const resetDemo = useResetDemo(clinicId)

  if (usage.isLoading) return <Spinner />
  if (usage.isError || !usage.data) return <Card><p className="text-sm text-acc">{rpcErrorText(usage.error, t)}</p></Card>
  const u = usage.data
  const planName = locale === 'ar' ? (u.plan_name_ar || u.plan_name) : u.plan_name
  const subTone = u.subscription_status === 'active' ? 'ok' : u.subscription_status === 'trial' ? 'info' : u.subscription_status === 'past_due' ? 'warn' : 'mut'

  const doReset = () => {
    if (!window.confirm(t('whatsapp.sim.resetConfirm'))) return
    resetDemo.mutate(undefined, {
      onSuccess: () => toast(t('whatsapp.sim.resetDone')),
      onError: (e) => toast(rpcErrorText(e, t), 'error'),
    })
  }

  return (
    <div className="grid gap-4">
      <Card>
        <CardHeader title={t('settings.plan')} actions={<Tag tone={subTone}>{t(`settings.subscription.${u.subscription_status}`, { defaultValue: u.subscription_status })}</Tag>} />
        <div className="grid gap-3 sm:grid-cols-3">
          <Kpi label={t('settings.planName')} value={planName} hint={<span dir="ltr">{u.plan}</span>} tone="hi" />
          <Kpi label={t('settings.subscriptionStatus')} value={t(`settings.subscription.${u.subscription_status}`, { defaultValue: u.subscription_status })} />
          {u.trial_ends_at && u.subscription_status === 'trial' && (
            <Kpi label={t('settings.trialEnds')} value={<span className="text-[18px]">{fmtDate(u.trial_ends_at, tz, locale)}</span>} />
          )}
        </div>
      </Card>

      <Card>
        <CardHeader title={t('settings.planUsage')} />
        <div className="grid gap-4 sm:grid-cols-2">
          <UsageBar label={t('settings.messagesSent')} used={u.messages_sent_this_month} max={u.max_monthly_messages} />
          <UsageBar label={t('settings.doctorsUsed')} used={u.active_doctors} max={u.max_doctors} />
          <Kpi label={t('settings.messagesReceived')} value={u.messages_received_this_month.toLocaleString()} />
          <Kpi label={t('settings.aiCalls')} value={u.ai_classifications_this_month.toLocaleString()} />
        </div>
      </Card>

      <Card>
        <CardHeader title={t('settings.features')} />
        <div className="flex flex-wrap gap-2">
          {Object.entries(u.features ?? {}).map(([k, on]) => (
            <Tag key={k} tone={on ? 'ok' : 'mut'} className={clsx(!on && 'line-through')}>{t(`settings.feature.${k}`, { defaultValue: k })}</Tag>
          ))}
        </div>
        <p className="text-sm text-mut mt-4">{t('settings.billingSoon')}</p>
      </Card>

      {clinic?.is_demo && canManage && (
        <Card>
          <CardHeader title={t('settings.demo')} subtitle={t('settings.demoBadge')} />
          <Button variant="danger" onClick={doReset} loading={resetDemo.isPending}>
            <RotateCcw className="size-4" /> {t('settings.resetDemo')}
          </Button>
        </Card>
      )}
    </div>
  )
}
