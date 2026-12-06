import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import clsx from 'clsx'
import { ArrowUpRight, MessageSquareWarning, Plus } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Card, CardHeader, EmptyState, Kpi, Spinner } from '@/components/ui/Card'
import { StatusBadge, STATUS_STYLE, Tag } from '@/components/ui/StatusBadge'
import { useClinic } from '@/features/auth/ClinicProvider'
import { AppointmentModal } from '@/features/appointments/AppointmentModal'
import { useAppointments, useConversations, useDashboardStats } from '@/lib/queries'
import { addDaysISO, fmtDate, fmtTime, minutesBetween, todayISO, zonedToUtc } from '@/lib/time'
import { ACTIVE_STATUSES, APPOINTMENT_STATUSES, type AppointmentWithRefs } from '@/lib/types'

type ModalState = { mode: 'create' } | { mode: 'edit'; appointment: AppointmentWithRefs } | null

function pct(part: number, total: number) {
  if (!total) return 0
  return Math.round((part / total) * 100)
}

export function DashboardPage() {
  const { t } = useTranslation()
  const { clinicId, tz, locale, canOperate } = useClinic()
  const [modal, setModal] = useState<ModalState>(null)
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 60_000); return () => clearInterval(id) }, [])

  const today = todayISO(tz)
  const dayStart = useMemo(() => zonedToUtc(today, '00:00', tz).toISOString(), [today, tz])
  const dayEnd = useMemo(() => zonedToUtc(addDaysISO(today, 1), '00:00', tz).toISOString(), [today, tz])

  const stats = useDashboardStats(clinicId)
  const appts = useAppointments(clinicId, dayStart, dayEnd)
  const convs = useConversations(clinicId)

  const escalated = convs.data?.filter((c) => c.state === 'escalated').length ?? 0

  // Group today's appointments by doctor (reception day sheet)
  const groups = useMemo(() => {
    const map = new Map<string, { doctor: AppointmentWithRefs['doctor']; items: AppointmentWithRefs[] }>()
    for (const a of appts.data ?? []) {
      const g = map.get(a.doctor_id) ?? { doctor: a.doctor, items: [] }
      g.items.push(a)
      map.set(a.doctor_id, g)
    }
    return [...map.values()].sort((a, b) => (a.doctor?.full_name ?? '').localeCompare(b.doctor?.full_name ?? ''))
  }, [appts.data])

  // Next upcoming active appointment (today)
  const nextId = useMemo(() => {
    const next = (appts.data ?? [])
      .filter((a) => ACTIVE_STATUSES.includes(a.status) && new Date(a.starts_at).getTime() >= now)
      .sort((a, b) => a.starts_at.localeCompare(b.starts_at))[0]
    return next?.id ?? null
  }, [appts.data, now])

  const s = stats.data
  const by7 = s?.by_status_7d ?? {}
  const max7 = Math.max(1, ...APPOINTMENT_STATUSES.map((st) => by7[st] ?? 0))

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div>
          <h1 className="text-2xl font-bold">{t('dashboard.title')}</h1>
          <p className="text-sm text-mut">{fmtDate(new Date(now), tz, locale)}</p>
        </div>
        {canOperate && (
          <Button variant="primary" className="ms-auto" onClick={() => setModal({ mode: 'create' })}>
            <Plus className="size-4" />{t('appointments.new')}
          </Button>
        )}
      </div>

      {/* KPI tiles */}
      {stats.isLoading ? <Spinner /> : s && (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <Kpi tone="hi" label={t('dashboard.todayAppointments')} value={s.today_total} />
            <Kpi tone="ok" label={t('dashboard.confirmed')} value={s.today_confirmed} />
            <Kpi tone="warn" label={t('dashboard.pending')} value={s.today_pending} />
            <Kpi label={t('dashboard.completed')} value={s.today_completed} />
            <Kpi label={t('dashboard.cancelled')} value={s.today_cancelled} />
            <Kpi tone="acc" label={t('dashboard.noShow')} value={s.today_no_show} />
            <Kpi label={t('dashboard.upcoming7')} value={s.upcoming_7d} />
            <Kpi tone="warn" label={t('dashboard.pendingConfirmations')} value={s.pending_confirmations} />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <Kpi label={t('dashboard.last30')} value={s.last_30d_total} hint={`${t('dashboard.completed')}: ${s.last_30d_completed}`} />
            <Kpi label={t('dashboard.noShowRate')} value={`${pct(s.last_30d_no_show, s.last_30d_total)}%`} hint={s.last_30d_no_show} />
            <Kpi label={t('dashboard.cancelRate')} value={`${pct(s.last_30d_cancelled, s.last_30d_total)}%`} hint={s.last_30d_cancelled} />
          </div>
        </>
      )}

      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        {/* Today's schedule */}
        <Card>
          <CardHeader title={t('dashboard.todaySchedule')} subtitle={appts.data ? appts.data.length : undefined} />
          {appts.isLoading ? <Spinner /> : !groups.length ? (
            <EmptyState>{t('dashboard.noAppointmentsToday')}</EmptyState>
          ) : (
            <div className="space-y-4">
              {groups.map((g) => (
                <section key={g.doctor?.id ?? 'x'}>
                  <div className="flex items-center gap-2 mb-1.5">
                    <span className="inline-block w-1.5 h-5 rounded-full" style={{ background: g.doctor?.color ?? 'var(--pri)' }} />
                    <h4 className="font-semibold">{g.doctor?.full_name ?? t('common.doctor')}</h4>
                    {g.doctor?.specialty && <span className="text-xs text-mut">{g.doctor.specialty}</span>}
                    <span className="ms-auto text-xs text-mut tabular">{g.items.length}</span>
                  </div>
                  <ul className="divide-y divide-line border border-line rounded-xl overflow-hidden">
                    {g.items.map((a) => {
                      const isNext = a.id === nextId
                      const muted = a.status === 'cancelled' || a.status === 'no_show'
                      return (
                        <li key={a.id}>
                          <button type="button" onClick={() => setModal({ mode: 'edit', appointment: a })}
                            className={clsx('w-full text-start flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 cursor-pointer hover:bg-bg transition-colors',
                              isNext && 'bg-pri-soft/60', muted && 'opacity-60')}>
                            <span className="tabular font-semibold min-w-[72px]">{fmtTime(a.starts_at, tz, locale)}</span>
                            <span className="text-xs text-mut tabular">{minutesBetween(a.starts_at, a.ends_at)} {t('common.minutesShort')}</span>
                            <span className="flex-1 min-w-[140px]">
                              <span className="font-medium">{a.patient?.full_name ?? t('common.patient')}</span>
                              {a.patient?.phone && <span className="text-xs text-mut ms-2" dir="ltr">{a.patient.phone}</span>}
                            </span>
                            {isNext && <Tag tone="pri">{t('dashboard.nextUp')}</Tag>}
                            <StatusBadge status={a.status} />
                            {a.notes && <span className="basis-full text-xs text-mut truncate">{a.notes}</span>}
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                </section>
              ))}
            </div>
          )}
        </Card>

        <div className="space-y-4">
          {/* Escalated conversations */}
          <Card className={clsx(escalated > 0 && 'border-acc/40')}>
            <div className="flex items-start gap-3">
              <span className={clsx('grid place-items-center size-10 rounded-xl', escalated > 0 ? 'bg-acc-soft text-acc' : 'bg-bg text-mut')}>
                <MessageSquareWarning className="size-5" />
              </span>
              <div className="flex-1">
                <div className="text-[13px] text-mut">{t('dashboard.escalated')}</div>
                <div className={clsx('text-[26px] font-bold tabular leading-tight', escalated > 0 && 'text-acc')}>
                  {convs.isLoading ? '…' : escalated}
                </div>
              </div>
            </div>
            <Link to="/whatsapp" className="mt-3 inline-flex items-center gap-1 text-sm text-pri font-semibold hover:underline">
              {t('dashboard.viewInbox')} <ArrowUpRight className="size-4 rtl:-scale-x-100" />
            </Link>
          </Card>

          {/* Status breakdown next 7 days */}
          <Card>
            <CardHeader title={t('dashboard.statusBreakdown')} />
            {stats.isLoading ? <Spinner className="py-3" /> : (
              <ul className="space-y-2">
                {APPOINTMENT_STATUSES.map((st) => {
                  const n = by7[st] ?? 0
                  return (
                    <li key={st} className="text-sm">
                      <div className="flex items-center justify-between gap-2 mb-0.5">
                        <span className={STATUS_STYLE[st].text}>{t(`status.${st}`)}</span>
                        <span className="tabular text-mut">{n}</span>
                      </div>
                      <div className="h-2 rounded-full bg-bg overflow-hidden">
                        <div className={clsx('h-full rounded-full', STATUS_STYLE[st].bar)} style={{ width: `${(n / max7) * 100}%` }} />
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </Card>
        </div>
      </div>

      {modal?.mode === 'create' && <AppointmentModal mode="create" defaults={{ dateISO: today }} onClose={() => setModal(null)} />}
      {modal?.mode === 'edit' && <AppointmentModal mode="edit" appointment={modal.appointment} onClose={() => setModal(null)} />}
    </div>
  )
}
