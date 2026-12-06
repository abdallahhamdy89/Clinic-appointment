import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import clsx from 'clsx'
import { Check, CheckCheck, Plus, Search, UserX, X } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Card, EmptyState, Spinner } from '@/components/ui/Card'
import { Field, Input, Select } from '@/components/ui/Field'
import { StatusBadge, STATUS_STYLE } from '@/components/ui/StatusBadge'
import { Table, Td, Th } from '@/components/ui/Table'
import { useToast } from '@/components/ui/Toast'
import { useClinic } from '@/features/auth/ClinicProvider'
import { useAppointments, useCancelAppointment, useDoctors, useSetAppointmentStatus } from '@/lib/queries'
import { errorCode, errorMessage } from '@/lib/supabase'
import { addDaysISO, fmt, fmtDateShort, fmtTime, minutesBetween, todayISO, zonedToUtc } from '@/lib/time'
import { ACTIVE_STATUSES, APPOINTMENT_STATUSES, type AppointmentStatus, type AppointmentWithRefs } from '@/lib/types'
import { AppointmentModal } from './AppointmentModal'
import './locales'

type Range = 'upcoming' | 'past' | 'custom'
type ModalState = { mode: 'create' } | { mode: 'edit'; appointment: AppointmentWithRefs } | null

const KNOWN_ERRORS = ['slot_taken', 'outside_working_hours', 'forbidden', 'plan_limit', 'whatsapp_not_configured']

export function AppointmentsPage() {
  const { t } = useTranslation()
  const { clinicId, tz, locale, canOperate } = useClinic()
  const { toast } = useToast()
  const today = todayISO(tz)

  const [range, setRange] = useState<Range>('upcoming')
  const [from, setFrom] = useState(today)
  const [to, setTo] = useState(addDaysISO(today, 7))
  const [statuses, setStatuses] = useState<AppointmentStatus[]>([])
  const [doctorId, setDoctorId] = useState('')
  const [search, setSearch] = useState('')
  const [modal, setModal] = useState<ModalState>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [nowISO] = useState(() => new Date(Math.ceil(Date.now() / 60_000) * 60_000).toISOString())

  const doctors = useDoctors(clinicId, true)
  const setStatus = useSetAppointmentStatus(clinicId)
  const cancel = useCancelAppointment(clinicId)

  // Query window (UTC ISO) derived from the selected range
  const [fromISO, toISO] = useMemo(() => {
    if (range === 'upcoming') return [zonedToUtc(today, '00:00', tz).toISOString(), zonedToUtc(addDaysISO(today, 30), '00:00', tz).toISOString()]
    if (range === 'past') return [zonedToUtc(addDaysISO(today, -30), '00:00', tz).toISOString(), nowISO]
    const f = from || today
    const tt = to && to >= f ? to : f
    return [zonedToUtc(f, '00:00', tz).toISOString(), zonedToUtc(addDaysISO(tt, 1), '00:00', tz).toISOString()]
  }, [range, from, to, today, tz, nowISO])

  const sortedStatuses = useMemo(() => APPOINTMENT_STATUSES.filter((s) => statuses.includes(s)), [statuses])
  const appts = useAppointments(clinicId, fromISO, toISO, {
    doctorId: doctorId || undefined,
    statuses: sortedStatuses.length ? sortedStatuses : undefined,
  })

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase()
    const digits = q.replace(/\D/g, '')
    let list = appts.data ?? []
    if (q) {
      list = list.filter((a) =>
        (a.patient?.full_name ?? '').toLowerCase().includes(q) ||
        (digits.length > 0 && (a.patient?.phone ?? '').replace(/\D/g, '').includes(digits)))
    }
    return range === 'past' ? [...list].reverse() : list
  }, [appts.data, search, range])

  const toggleStatus = (s: AppointmentStatus) => setStatuses((xs) => (xs.includes(s) ? xs.filter((x) => x !== s) : [...xs, s]))

  const showError = (e: unknown) => {
    const code = errorCode(e)
    toast(KNOWN_ERRORS.includes(code) ? t(`errors.${code}`) : errorMessage(e) || t('errors.generic'), 'error')
  }

  async function quickStatus(a: AppointmentWithRefs, status: AppointmentStatus) {
    setBusyId(a.id)
    try { await setStatus.mutateAsync({ id: a.id, status }); toast(t('appointments.updated')) } catch (e) { showError(e) } finally { setBusyId(null) }
  }
  async function quickCancel(a: AppointmentWithRefs) {
    if (!window.confirm(t('appointments.cancelConfirm'))) return
    setBusyId(a.id)
    try { await cancel.mutateAsync({ id: a.id }); toast(t('appointments.cancelled')) } catch (e) { showError(e) } finally { setBusyId(null) }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold">{t('appointments.title')}</h1>
        {appts.data && <span className="text-sm text-mut tabular">{t('appointments.resultsCount', { count: rows.length })}</span>}
        {canOperate && (
          <Button variant="primary" className="ms-auto" onClick={() => setModal({ mode: 'create' })}>
            <Plus className="size-4" />{t('appointments.new')}
          </Button>
        )}
      </div>

      {/* Filters */}
      <Card className="space-y-3">
        <div className="flex flex-wrap gap-3 [&>label]:flex-1 [&>label]:min-w-[180px]">
          <Field label={t('appointments.range')}>
            <Select value={range} onChange={(e) => setRange(e.target.value as Range)}>
              <option value="upcoming">{t('appointments.upcoming')}</option>
              <option value="past">{t('appointments.past')}</option>
              <option value="custom">{t('appointments.rangeCustom')}</option>
            </Select>
          </Field>
          {range === 'custom' && (
            <>
              <Field label={t('common.from')}><Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
              <Field label={t('common.to')}><Input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} /></Field>
            </>
          )}
          <Field label={t('appointments.filterDoctor')}>
            <Select value={doctorId} onChange={(e) => setDoctorId(e.target.value)}>
              <option value="">{t('calendar.allDoctors')}</option>
              {doctors.data?.map((d) => <option key={d.id} value={d.id}>{d.full_name}{d.is_active ? '' : ` (${t('common.inactive')})`}</option>)}
            </Select>
          </Field>
          <Field label={t('common.search')} className="basis-[260px]">
            <div className="relative">
              <Search className="size-4 text-mut absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
              <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('appointments.searchPlaceholder')} className="ps-9" />
            </div>
          </Field>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-sm text-mut me-1">{t('appointments.filterStatus')}:</span>
          <button type="button" onClick={() => setStatuses([])}
            className={clsx('rounded-full px-2.5 py-0.5 text-xs font-semibold border cursor-pointer transition-colors',
              statuses.length === 0 ? 'bg-ink text-bg border-ink' : 'bg-panel text-mut border-line hover:bg-bg')}>
            {t('common.all')}
          </button>
          {APPOINTMENT_STATUSES.map((s) => {
            const on = statuses.includes(s)
            return (
              <button key={s} type="button" role="checkbox" aria-checked={on} onClick={() => toggleStatus(s)}
                className={clsx('rounded-full px-2.5 py-0.5 text-xs font-semibold border cursor-pointer transition-colors inline-flex items-center gap-1',
                  on ? clsx(STATUS_STYLE[s].chip, 'border-current no-underline') : 'bg-panel text-mut border-line hover:bg-bg')}>
                {on && <Check className="size-3" />}{t(`status.${s}`)}
              </button>
            )
          })}
        </div>
      </Card>

      {/* Table */}
      <Card className="p-0 overflow-hidden">
        {appts.isLoading ? <Spinner /> : !rows.length ? (
          <EmptyState>{t('appointments.noAppointments')}</EmptyState>
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>{t('common.date')}</Th>
                <Th>{t('common.time')}</Th>
                <Th>{t('common.patient')}</Th>
                <Th className="hidden sm:table-cell">{t('common.doctor')}</Th>
                <Th className="hidden md:table-cell" numeric>{t('common.duration')}</Th>
                <Th>{t('common.status')}</Th>
                <Th className="hidden lg:table-cell">{t('appointments.sourceLabel')}</Th>
                <Th className="hidden md:table-cell">{t('common.notes')}</Th>
                {canOperate && <Th className="text-end">{t('common.actions')}</Th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((a) => {
                const active = ACTIVE_STATUSES.includes(a.status)
                const muted = a.status === 'cancelled' || a.status === 'no_show'
                const busy = busyId === a.id
                const open = () => setModal({ mode: 'edit', appointment: a })
                return (
                  <tr key={a.id} onClick={open}
                    className={clsx('cursor-pointer hover:bg-bg/70 transition-colors', muted && 'text-mut')}>
                    <Td className="whitespace-nowrap">
                      <span className="tabular font-medium">{fmtDateShort(a.starts_at, tz, locale)}</span>
                      <span className="text-xs text-mut ms-1.5">{fmt(a.starts_at, 'EEE', tz, locale)}</span>
                    </Td>
                    <Td className="tabular whitespace-nowrap">{fmtTime(a.starts_at, tz, locale)}</Td>
                    <Td>
                      <div className="font-medium">{a.patient?.full_name ?? t('common.none')}</div>
                      {a.patient?.phone && <div className="text-xs text-mut" dir="ltr">{a.patient.phone}</div>}
                      <div className="sm:hidden text-xs text-mut flex items-center gap-1 mt-0.5">
                        <span className="inline-block size-2 rounded-full" style={{ background: a.doctor?.color ?? 'var(--pri)' }} />{a.doctor?.full_name}
                      </div>
                    </Td>
                    <Td className="hidden sm:table-cell">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="inline-block size-2.5 rounded-full shrink-0" style={{ background: a.doctor?.color ?? 'var(--pri)' }} />
                        {a.doctor?.full_name ?? t('common.none')}
                      </span>
                    </Td>
                    <Td className="hidden md:table-cell" numeric>{minutesBetween(a.starts_at, a.ends_at)} {t('common.minutesShort')}</Td>
                    <Td><StatusBadge status={a.status} /></Td>
                    <Td className="hidden lg:table-cell text-sm text-mut">{t(`appointments.source.${a.source}`)}</Td>
                    <Td className="hidden md:table-cell text-sm text-mut max-w-[220px]"><span className="block truncate" title={a.notes ?? ''}>{a.notes ?? ''}</span></Td>
                    {canOperate && (
                      <Td className="text-end" onClick={(e) => e.stopPropagation()}>
                        <div className="inline-flex flex-wrap justify-end gap-1">
                          {active && a.status !== 'confirmed' && (
                            <Button size="xs" variant="ok" disabled={busy} title={t('appointments.markConfirmed')} onClick={() => quickStatus(a, 'confirmed')}>
                              <Check className="size-3.5" />{t('appointments.markConfirmed')}
                            </Button>
                          )}
                          {active && (
                            <Button size="xs" disabled={busy} title={t('appointments.markCompleted')} onClick={() => quickStatus(a, 'completed')}>
                              <CheckCheck className="size-3.5" />{t('appointments.markCompleted')}
                            </Button>
                          )}
                          {active && (
                            <Button size="xs" disabled={busy} title={t('appointments.markNoShow')} onClick={() => quickStatus(a, 'no_show')}>
                              <UserX className="size-3.5" />{t('appointments.markNoShow')}
                            </Button>
                          )}
                          {active && (
                            <Button size="xs" variant="danger" disabled={busy} title={t('appointments.cancel')} onClick={() => quickCancel(a)}>
                              <X className="size-3.5" />{t('common.cancel')}
                            </Button>
                          )}
                          {!active && a.status !== 'completed' && (
                            <Button size="xs" disabled={busy} onClick={() => quickStatus(a, 'scheduled')}>{t('appointments.markScheduled')}</Button>
                          )}
                        </div>
                      </Td>
                    )}
                  </tr>
                )
              })}
            </tbody>
          </Table>
        )}
      </Card>

      {modal?.mode === 'create' && <AppointmentModal mode="create" defaults={{ doctorId: doctorId || undefined }} onClose={() => setModal(null)} />}
      {modal?.mode === 'edit' && <AppointmentModal mode="edit" appointment={modal.appointment} onClose={() => setModal(null)} />}
    </div>
  )
}
