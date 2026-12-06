import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import clsx from 'clsx'
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Card, EmptyState, Spinner } from '@/components/ui/Card'
import { Input, Select } from '@/components/ui/Field'
import { STATUS_STYLE } from '@/components/ui/StatusBadge'
import { useClinic } from '@/features/auth/ClinicProvider'
import { AppointmentModal } from '@/features/appointments/AppointmentModal'
import { useAppointments, useBusinessHours, useClinicSettings, useDoctors, useWorkingHours } from '@/lib/queries'
import { addDaysISO, fmt, fmtTime, minutesBetween, timeLabel, todayISO, utcToZonedParts, weekDaysISO, weekdayOf, zonedToUtc } from '@/lib/time'
import type { AppointmentWithRefs, Doctor } from '@/lib/types'

type View = 'day' | 'week'
type ModalState =
  | { mode: 'create'; defaults?: { doctorId?: string; dateISO?: string; time?: string } }
  | { mode: 'edit'; appointment: AppointmentWithRefs }
  | null

const HOUR_PX = 96 // pixel height of one hour in the day grid
const DEFAULT_START = 8 * 60
const DEFAULT_END = 22 * 60

/** "HH:mm[:ss]" → minutes since midnight */
function toMin(t: string) {
  const [h, m] = t.split(':').map(Number)
  return h * 60 + (m || 0)
}
function minToHHmm(min: number) {
  return `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`
}
const isMuted = (a: AppointmentWithRefs) => a.status === 'cancelled' || a.status === 'no_show'

/** Assign overlapping appointments to side-by-side lanes */
function layoutLanes(items: AppointmentWithRefs[]) {
  const sorted = [...items].sort((a, b) => a.starts_at.localeCompare(b.starts_at))
  const out: { a: AppointmentWithRefs; lane: number; lanes: number }[] = []
  let cluster: typeof out = []
  let laneEnds: number[] = []
  let clusterEnd = -Infinity
  const flush = () => {
    const lanes = laneEnds.length || 1
    for (const c of cluster) c.lanes = lanes
    out.push(...cluster)
    cluster = []; laneEnds = []; clusterEnd = -Infinity
  }
  for (const a of sorted) {
    const s = new Date(a.starts_at).getTime(), e = new Date(a.ends_at).getTime()
    if (s >= clusterEnd && cluster.length) flush()
    let lane = laneEnds.findIndex((end) => end <= s)
    if (lane === -1) { lane = laneEnds.length; laneEnds.push(e) } else laneEnds[lane] = e
    cluster.push({ a, lane, lanes: 1 })
    clusterEnd = Math.max(clusterEnd, e)
  }
  if (cluster.length) flush()
  return out
}

export function CalendarPage() {
  const { t } = useTranslation()
  const { clinicId, tz, locale, canOperate } = useClinic()
  const today = todayISO(tz)

  const [view, setView] = useState<View>('day')
  const [day, setDay] = useState(today)
  const [doctorId, setDoctorId] = useState('')
  const [modal, setModal] = useState<ModalState>(null)
  const [nowTick, setNowTick] = useState(() => Date.now())
  useEffect(() => { const id = setInterval(() => setNowTick(Date.now()), 60_000); return () => clearInterval(id) }, [])

  const doctors = useDoctors(clinicId)
  const hours = useWorkingHours(clinicId)
  const business = useBusinessHours(clinicId)
  const settings = useClinicSettings(clinicId)
  const step = settings.data?.slot_step_minutes ?? 15

  const week = useMemo(() => weekDaysISO(day), [day])
  const rangeFrom = view === 'day' ? day : week[0]
  const rangeTo = addDaysISO(view === 'day' ? day : week[6], 1)
  const fromISO = useMemo(() => zonedToUtc(rangeFrom, '00:00', tz).toISOString(), [rangeFrom, tz])
  const toISO = useMemo(() => zonedToUtc(rangeTo, '00:00', tz).toISOString(), [rangeTo, tz])
  const appts = useAppointments(clinicId, fromISO, toISO, doctorId ? { doctorId } : undefined)

  const visibleDoctors = useMemo(() => {
    const all = doctors.data ?? []
    return doctorId ? all.filter((d) => d.id === doctorId) : all
  }, [doctors.data, doctorId])

  const shift = (n: number) => setDay((d) => addDaysISO(d, view === 'day' ? n : 7 * n))

  const openCreate = (defaults?: { doctorId?: string; dateISO?: string; time?: string }) => {
    if (!canOperate) return
    setModal({ mode: 'create', defaults })
  }
  const openEdit = (a: AppointmentWithRefs) => setModal({ mode: 'edit', appointment: a })

  const title = view === 'day'
    ? fmt(zonedToUtc(day, '12:00', tz), 'EEEE d MMMM yyyy', tz, locale)
    : `${fmt(zonedToUtc(week[0], '12:00', tz), 'd MMM', tz, locale)} – ${fmt(zonedToUtc(week[6], '12:00', tz), 'd MMM yyyy', tz, locale)}`

  return (
    <div className="space-y-3">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-2xl font-bold me-2">{t('calendar.title')}</h1>
        <div className="inline-flex rounded-[10px] border border-line bg-panel overflow-hidden">
          <button type="button" aria-label={t('common.prev')} onClick={() => shift(-1)} className="size-11 grid place-items-center hover:bg-bg cursor-pointer">
            <ChevronRight className="size-5 ltr:hidden" /><ChevronLeft className="size-5 rtl:hidden" />
          </button>
          <button type="button" onClick={() => setDay(today)} className="px-3 text-sm font-semibold border-x border-line hover:bg-bg cursor-pointer">{t('common.today')}</button>
          <button type="button" aria-label={t('common.next')} onClick={() => shift(1)} className="size-11 grid place-items-center hover:bg-bg cursor-pointer">
            <ChevronLeft className="size-5 ltr:hidden" /><ChevronRight className="size-5 rtl:hidden" />
          </button>
        </div>
        <Input type="date" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} className="w-auto" />
        <div className="inline-flex rounded-[10px] border border-line bg-panel overflow-hidden">
          {(['day', 'week'] as View[]).map((v) => (
            <button key={v} type="button" onClick={() => setView(v)}
              className={clsx('px-3 min-h-11 text-sm font-semibold cursor-pointer', view === v ? 'bg-pri text-white' : 'hover:bg-bg')}>
              {t(`calendar.${v}`)}
            </button>
          ))}
        </div>
        <Select value={doctorId} onChange={(e) => setDoctorId(e.target.value)} className="w-auto max-w-[220px]" aria-label={t('appointments.filterDoctor')}>
          <option value="">{t('calendar.allDoctors')}</option>
          {doctors.data?.map((d) => <option key={d.id} value={d.id}>{d.full_name}</option>)}
        </Select>
        {canOperate && (
          <Button variant="primary" className="ms-auto" onClick={() => openCreate({ dateISO: day, doctorId: doctorId || undefined })}>
            <Plus className="size-4" />{t('appointments.new')}
          </Button>
        )}
      </div>

      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
        <h2 className="text-lg font-semibold">{title}</h2>
        <span className="text-xs text-mut">{canOperate ? t('calendar.clickToBook') : t('calendar.dragHint')}</span>
      </div>

      {doctors.isLoading || hours.isLoading || business.isLoading ? <Spinner /> : !visibleDoctors.length ? (
        <Card><EmptyState>{t('doctors.noDoctors')}</EmptyState></Card>
      ) : view === 'day' ? (
        <DayGrid
          day={day} today={today} tz={tz} locale={locale} step={step} now={nowTick}
          doctors={visibleDoctors} hours={hours.data ?? []} business={business.data ?? []}
          appts={appts.data ?? []} loading={appts.isLoading} canOperate={canOperate}
          onCreate={openCreate} onEdit={openEdit}
        />
      ) : (
        <WeekGrid
          week={week} today={today} tz={tz} locale={locale}
          appts={appts.data ?? []} loading={appts.isLoading} canOperate={canOperate}
          onDay={(d) => { setDay(d); setView('day') }} onCreate={openCreate} onEdit={openEdit}
        />
      )}

      {modal?.mode === 'create' && <AppointmentModal mode="create" defaults={modal.defaults} onClose={() => setModal(null)} />}
      {modal?.mode === 'edit' && <AppointmentModal mode="edit" appointment={modal.appointment} onClose={() => setModal(null)} />}
    </div>
  )
}

// ------------------------------------------------------------------ Day view
interface DayGridProps {
  day: string; today: string; tz: string; locale: 'ar' | 'en'; step: number; now: number
  doctors: Doctor[]
  hours: { doctor_id: string; weekday: number; starts_at: string; ends_at: string }[]
  business: { weekday: number; opens_at: string; closes_at: string; is_closed: boolean }[]
  appts: AppointmentWithRefs[]; loading: boolean; canOperate: boolean
  onCreate: (d: { doctorId?: string; dateISO?: string; time?: string }) => void
  onEdit: (a: AppointmentWithRefs) => void
}

function DayGrid({ day, today, tz, locale, step, now, doctors, hours, business, appts, loading, canOperate, onCreate, onEdit }: DayGridProps) {
  const { t } = useTranslation()
  const wd = weekdayOf(day)
  const bh = business.find((b) => b.weekday === wd)
  const clinicClosed = bh?.is_closed ?? false

  // Working windows per doctor for this weekday, clipped to business hours
  const windows = useMemo(() => {
    const map = new Map<string, [number, number][]>()
    for (const d of doctors) {
      const ws = hours.filter((h) => h.doctor_id === d.id && h.weekday === wd).map((h) => {
        let s = toMin(h.starts_at), e = toMin(h.ends_at)
        if (bh && !bh.is_closed) { s = Math.max(s, toMin(bh.opens_at)); e = Math.min(e, toMin(bh.closes_at)) }
        return [s, e] as [number, number]
      }).filter(([s, e]) => e > s)
      map.set(d.id, clinicClosed ? [] : ws)
    }
    return map
  }, [doctors, hours, wd, bh, clinicClosed])

  // Visible range: earliest start → latest end among business + working hours (fallback 08–22), expanded to hour boundaries
  const [rangeStart, rangeEnd] = useMemo(() => {
    const starts: number[] = [], ends: number[] = []
    if (bh && !bh.is_closed) { starts.push(toMin(bh.opens_at)); ends.push(toMin(bh.closes_at)) }
    for (const ws of windows.values()) for (const [s, e] of ws) { starts.push(s); ends.push(e) }
    for (const a of appts) {
      const p = utcToZonedParts(a.starts_at, tz)
      if (p.date === day) { const s = toMin(p.time); starts.push(s); ends.push(s + minutesBetween(a.starts_at, a.ends_at)) }
    }
    let s = starts.length ? Math.min(...starts) : DEFAULT_START
    let e = ends.length ? Math.max(...ends) : DEFAULT_END
    if (!starts.length && !ends.length) { s = DEFAULT_START; e = DEFAULT_END }
    s = Math.floor(s / 60) * 60
    e = Math.min(24 * 60, Math.ceil(e / 60) * 60)
    if (e - s < 60) e = Math.min(24 * 60, s + 60)
    return [s, e]
  }, [bh, windows, appts, tz, day])

  const totalMin = rangeEnd - rangeStart
  const heightPx = (totalMin / 60) * HOUR_PX
  const stepPx = (step / 60) * HOUR_PX
  const stepsCount = Math.ceil(totalMin / step)
  const hoursList = Array.from({ length: totalMin / 60 }, (_, i) => rangeStart + i * 60)

  const byDoctor = useMemo(() => {
    const m = new Map<string, AppointmentWithRefs[]>()
    for (const a of appts) {
      if (utcToZonedParts(a.starts_at, tz).date !== day) continue
      const list = m.get(a.doctor_id) ?? []
      list.push(a); m.set(a.doctor_id, list)
    }
    return m
  }, [appts, tz, day])

  const isToday = day === today
  const nowMin = isToday ? toMin(utcToZonedParts(new Date(now).toISOString(), tz).time) : null
  const showNow = nowMin !== null && nowMin >= rangeStart && nowMin <= rangeEnd
  const pastDay = day < today

  return (
    <Card className="p-0 overflow-hidden">
      <div className="overflow-x-auto">
        <div className="min-w-max" style={{ display: 'grid', gridTemplateColumns: `64px repeat(${doctors.length}, minmax(170px, 1fr))` }}>
          {/* Header */}
          <div className="sticky top-0 z-20 bg-panel border-b border-line" />
          {doctors.map((d) => (
            <div key={d.id} className="sticky top-0 z-20 bg-panel border-b border-s border-line px-2 py-2 text-sm">
              <div className="flex items-center gap-2">
                <span className="inline-block size-2.5 rounded-full shrink-0" style={{ background: d.color }} />
                <span className="font-semibold truncate">{d.full_name}</span>
              </div>
              <div className="text-xs text-mut truncate">
                {windows.get(d.id)?.length
                  ? windows.get(d.id)!.map(([s, e]) => `${timeLabel(minToHHmm(s), locale)}–${timeLabel(minToHHmm(e), locale)}`).join(' · ')
                  : t('calendar.noWorkingHours')}
              </div>
            </div>
          ))}

          {/* Time axis */}
          <div className="relative border-e border-line" style={{ height: heightPx }}>
            {hoursList.map((m) => (
              <div key={m} className="absolute inset-x-0 text-[11px] text-mut tabular text-center -translate-y-1/2" style={{ top: ((m - rangeStart) / 60) * HOUR_PX }}>
                {m === rangeStart ? '' : timeLabel(minToHHmm(m), locale)}
              </div>
            ))}
            {showNow && (
              <div className="absolute inset-x-1 -translate-y-1/2 text-[10px] text-acc font-semibold tabular text-center" style={{ top: ((nowMin! - rangeStart) / 60) * HOUR_PX }}>
                {fmtTime(new Date(now), tz, locale)}
              </div>
            )}
          </div>

          {/* Doctor columns */}
          {doctors.map((d) => {
            const ws = windows.get(d.id) ?? []
            const items = layoutLanes(byDoctor.get(d.id) ?? [])
            return (
              <div key={d.id} className="relative border-s border-line" style={{ height: heightPx }}>
                {/* step cells */}
                {Array.from({ length: stepsCount }, (_, i) => {
                  const m = rangeStart + i * step
                  const avail = ws.some(([s, e]) => m >= s && m + step <= e)
                  const hourLine = m % 60 === 0
                  const clickable = avail && canOperate && !pastDay
                  return (
                    <div key={m}
                      role={clickable ? 'button' : undefined}
                      tabIndex={clickable ? 0 : undefined}
                      title={avail ? timeLabel(minToHHmm(m), locale) : t('calendar.noWorkingHours')}
                      onClick={clickable ? () => onCreate({ doctorId: d.id, dateISO: day, time: minToHHmm(m) }) : undefined}
                      onKeyDown={clickable ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onCreate({ doctorId: d.id, dateISO: day, time: minToHHmm(m) }) } } : undefined}
                      className={clsx('absolute inset-x-0 border-t',
                        hourLine ? 'border-line' : 'border-line/40',
                        !avail && 'bg-bg/70 bg-[repeating-linear-gradient(135deg,transparent,transparent_6px,rgba(0,0,0,.025)_6px,rgba(0,0,0,.025)_12px)]',
                        clickable && 'cursor-pointer hover:bg-pri-soft/70')}
                      style={{ top: i * stepPx, height: stepPx }}
                    />
                  )
                })}

                {/* appointments */}
                {items.map(({ a, lane, lanes }) => {
                  const p = utcToZonedParts(a.starts_at, tz)
                  const startMin = toMin(p.time)
                  const dur = Math.max(step, minutesBetween(a.starts_at, a.ends_at))
                  const top = ((Math.max(startMin, rangeStart) - rangeStart) / 60) * HOUR_PX
                  const h = Math.max(22, ((Math.min(startMin + dur, rangeEnd) - Math.max(startMin, rangeStart)) / 60) * HOUR_PX)
                  const w = 100 / lanes
                  return (
                    <button key={a.id} type="button" onClick={() => onEdit(a)}
                      title={`${fmtTime(a.starts_at, tz, locale)} · ${a.patient?.full_name ?? ''} · ${t(`status.${a.status}`)}`}
                      className={clsx('absolute z-10 text-start rounded-md border-s-4 px-1.5 py-0.5 text-xs leading-tight overflow-hidden shadow-sm cursor-pointer hover:brightness-95 transition',
                        STATUS_STYLE[a.status].chip, isMuted(a) && 'opacity-55 line-through')}
                      style={{
                        top: top + 1, height: h - 2,
                        insetInlineStart: `calc(${lane * w}% + 2px)`, width: `calc(${w}% - 4px)`,
                        borderInlineStartColor: a.doctor?.color ?? d.color,
                      }}>
                      <span className="font-semibold tabular">{fmtTime(a.starts_at, tz, locale)}</span>
                      <span className="ms-1 font-medium">{a.patient?.full_name ?? t('common.patient')}</span>
                      {h > 40 && <span className="block truncate opacity-80">{t(`status.${a.status}`)}{a.notes ? ` · ${a.notes}` : ''}</span>}
                    </button>
                  )
                })}

                {showNow && <div className="absolute inset-x-0 z-10 border-t-2 border-acc pointer-events-none" style={{ top: ((nowMin! - rangeStart) / 60) * HOUR_PX }} />}
              </div>
            )
          })}
        </div>
      </div>
      {loading && <Spinner className="py-3" />}
    </Card>
  )
}

// ------------------------------------------------------------------ Week view
interface WeekGridProps {
  week: string[]; today: string; tz: string; locale: 'ar' | 'en'
  appts: AppointmentWithRefs[]; loading: boolean; canOperate: boolean
  onDay: (d: string) => void
  onCreate: (d: { doctorId?: string; dateISO?: string; time?: string }) => void
  onEdit: (a: AppointmentWithRefs) => void
}

function WeekGrid({ week, today, tz, locale, appts, loading, canOperate, onDay, onCreate, onEdit }: WeekGridProps) {
  const { t } = useTranslation()
  const byDay = useMemo(() => {
    const m = new Map<string, AppointmentWithRefs[]>()
    for (const a of appts) {
      const d = utcToZonedParts(a.starts_at, tz).date
      const list = m.get(d) ?? []
      list.push(a); m.set(d, list)
    }
    for (const list of m.values()) list.sort((a, b) => a.starts_at.localeCompare(b.starts_at))
    return m
  }, [appts, tz])

  return (
    <div className="grid gap-2 md:grid-cols-7">
      {week.map((d) => {
        const isToday = d === today
        const items = byDay.get(d) ?? []
        const noon = zonedToUtc(d, '12:00', tz)
        return (
          <Card key={d} className={clsx('p-0 overflow-hidden flex flex-col', isToday && 'border-pri ring-1 ring-pri/40')}>
            <div className={clsx('flex items-center gap-1 border-b border-line', isToday ? 'bg-pri text-white' : 'bg-bg/60')}>
              <button type="button" onClick={() => onDay(d)} className="flex-1 text-start px-2.5 py-2 cursor-pointer hover:opacity-80">
                <div className="text-xs opacity-80">{fmt(noon, 'EEEE', tz, locale)}</div>
                <div className="font-bold tabular leading-tight">{fmt(noon, 'd MMM', tz, locale)}</div>
              </button>
              <span className="text-xs tabular opacity-80">{items.length || ''}</span>
              {canOperate && d >= today && (
                <button type="button" aria-label={t('appointments.new')} onClick={() => onCreate({ dateISO: d })}
                  className={clsx('size-9 grid place-items-center me-1 rounded-lg cursor-pointer', isToday ? 'hover:bg-white/15' : 'hover:bg-bg text-pri')}>
                  <Plus className="size-4" />
                </button>
              )}
            </div>
            <ul className="p-1.5 space-y-1 flex-1 min-h-[72px]">
              {loading && !items.length ? <li className="text-xs text-mut text-center py-3">{t('common.loading')}</li>
                : !items.length ? <li className="text-xs text-mut text-center py-3">{t('common.none')}</li>
                : items.map((a) => (
                  <li key={a.id}>
                    <button type="button" onClick={() => onEdit(a)}
                      className={clsx('w-full text-start rounded-md border-s-4 px-1.5 py-1 text-xs leading-tight cursor-pointer hover:brightness-95',
                        STATUS_STYLE[a.status].chip, isMuted(a) && 'opacity-55')}
                      style={{ borderInlineStartColor: a.doctor?.color ?? 'var(--pri)' }}>
                      <div className="flex items-center gap-1">
                        <span className="font-semibold tabular">{fmtTime(a.starts_at, tz, locale)}</span>
                        <span className="truncate font-medium flex-1">{a.patient?.full_name ?? t('common.patient')}</span>
                      </div>
                      <div className="flex items-center justify-between gap-1 mt-0.5 opacity-90">
                        <span className="truncate">{a.doctor?.full_name}</span>
                        <span className="text-[10px] font-semibold whitespace-nowrap">{t(`status.${a.status}`)}</span>
                      </div>
                    </button>
                  </li>
                ))}
            </ul>
          </Card>
        )
      })}
    </div>
  )
}
