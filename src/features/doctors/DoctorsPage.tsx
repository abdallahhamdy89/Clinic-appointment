import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useQueryClient } from '@tanstack/react-query'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import clsx from 'clsx'
import { Button } from '@/components/ui/Button'
import { Card, CardHeader, EmptyState, Spinner } from '@/components/ui/Card'
import { Field, Input, Textarea, Checkbox } from '@/components/ui/Field'
import { Modal } from '@/components/ui/Modal'
import { Tag } from '@/components/ui/StatusBadge'
import { Table, Th, Td } from '@/components/ui/Table'
import { useToast } from '@/components/ui/Toast'
import { useClinic } from '@/features/auth/ClinicProvider'
import { useDoctors, useWorkingHours } from '@/lib/queries'
import { errorCode, errorMessage } from '@/lib/supabase'
import { timeLabel } from '@/lib/time'
import type { Doctor, WorkingHours } from '@/lib/types'
import {
  COLOR_PRESETS, WEEK_ORDER, emptyHours, hoursToDraft, replaceWorkingHours, saveDoctor, summariseHours, validateDay,
  type DoctorDraft, type HoursDraft,
} from './api'
import './locales'

function useWeekdayNames() {
  const { t } = useTranslation()
  return {
    long: t('common.weekdays', { returnObjects: true }) as unknown as string[],
    short: t('common.weekdaysShort', { returnObjects: true }) as unknown as string[],
  }
}

export function DoctorsPage() {
  const { t } = useTranslation()
  const { clinicId, locale, canManage } = useClinic()
  const doctors = useDoctors(clinicId, true)
  const hours = useWorkingHours(clinicId)
  const names = useWeekdayNames()
  const [editing, setEditing] = useState<{ doctor: Doctor | null } | null>(null)

  const hoursByDoctor = useMemo(() => {
    const m = new Map<string, WorkingHours[]>()
    for (const h of hours.data ?? []) m.set(h.doctor_id, [...(m.get(h.doctor_id) ?? []), h])
    return m
  }, [hours.data])
  const sep = locale === 'ar' ? '، ' : ', '

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader title={t('doctors.title')} subtitle={doctors.data ? doctors.data.length : undefined}
          actions={canManage && <Button variant="primary" size="sm" onClick={() => setEditing({ doctor: null })}><Plus className="size-4" />{t('doctors.add')}</Button>} />
        {!canManage && <p className="text-sm text-mut mb-3">{t('doctors.readOnly')}</p>}
        {doctors.isLoading ? <Spinner /> : doctors.isError ? (
          <EmptyState>{errorMessage(doctors.error) || t('errors.generic')}</EmptyState>
        ) : !doctors.data?.length ? (
          <EmptyState>{t('doctors.noDoctors')}</EmptyState>
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>{t('common.name')}</Th>
                <Th className="hidden sm:table-cell">{t('doctors.specialty')}</Th>
                <Th className="hidden md:table-cell">{t('common.phone')}</Th>
                <Th className="hidden sm:table-cell" numeric>{t('common.duration')}</Th>
                <Th className="hidden lg:table-cell">{t('doctors.workingHours')}</Th>
                <Th>{t('common.status')}</Th>
                {canManage && <Th><span className="sr-only">{t('common.actions')}</span></Th>}
              </tr>
            </thead>
            <tbody>
              {doctors.data.map((d) => {
                const summary = summariseHours(hoursByDoctor.get(d.id) ?? [], (x) => timeLabel(x, locale))
                return (
                  <tr key={d.id} className={clsx(!d.is_active && 'opacity-60')}>
                    <Td>
                      <div className="flex items-center gap-2">
                        <span className="inline-block size-3.5 rounded-full border border-line shrink-0" style={{ background: d.color }} aria-hidden />
                        <div className="min-w-0">
                          <div className="font-semibold">{d.full_name}</div>
                          {d.specialty && <div className="text-xs text-mut sm:hidden">{d.specialty}</div>}
                        </div>
                      </div>
                    </Td>
                    <Td className="hidden sm:table-cell text-mut">{d.specialty || t('common.none')}</Td>
                    <Td className="hidden md:table-cell">{d.phone ? <span dir="ltr" className="tabular">{d.phone}</span> : <span className="text-mut">{t('common.none')}</span>}</Td>
                    <Td className="hidden sm:table-cell" numeric>{d.appointment_minutes} {t('common.minutesShort')}</Td>
                    <Td className="hidden lg:table-cell text-sm">
                      {summary.length ? summary.map((g, i) => (
                        <div key={i} className="whitespace-nowrap"><span className="font-medium">{g.days.map((x) => names.short[x]).join(sep)}</span> <span className="text-mut tabular">{g.windows}</span></div>
                      )) : <span className="text-mut">{t('doctors.noHours')}</span>}
                    </Td>
                    <Td>{d.is_active ? <Tag tone="ok">{t('common.active')}</Tag> : <Tag tone="mut">{t('common.inactive')}</Tag>}</Td>
                    {canManage && (
                      <Td className="text-end">
                        <Button size="xs" onClick={() => setEditing({ doctor: d })}><Pencil className="size-3.5" />{t('common.edit')}</Button>
                      </Td>
                    )}
                  </tr>
                )
              })}
            </tbody>
          </Table>
        )}
      </Card>

      {editing && (
        <DoctorModal doctor={editing.doctor} hours={editing.doctor ? hoursByDoctor.get(editing.doctor.id) ?? [] : []} onClose={() => setEditing(null)} />
      )}
    </div>
  )
}

function DoctorModal({ doctor, hours, onClose }: { doctor: Doctor | null; hours: WorkingHours[]; onClose: () => void }) {
  const { t } = useTranslation()
  const { clinicId, canManage } = useClinic()
  const { toast } = useToast()
  const qc = useQueryClient()
  const names = useWeekdayNames()

  const [draft, setDraft] = useState<DoctorDraft>({
    full_name: doctor?.full_name ?? '',
    specialty: doctor?.specialty ?? '',
    phone: doctor?.phone ?? '',
    email: doctor?.email ?? '',
    appointment_minutes: doctor?.appointment_minutes ?? 30,
    color: doctor?.color ?? COLOR_PRESETS[0],
    is_active: doctor?.is_active ?? true,
    notes: doctor?.notes ?? '',
  })
  const [wh, setWh] = useState<HoursDraft>(() => (doctor ? hoursToDraft(hours) : emptyHours()))
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [touched, setTouched] = useState(false)

  const set = <K extends keyof DoctorDraft>(k: K, v: DoctorDraft[K]) => setDraft((d) => ({ ...d, [k]: v }))

  const dayErrors = useMemo(() => {
    const out: Record<number, 'invalidWindow' | 'overlap' | null> = {}
    for (const wd of WEEK_ORDER) out[wd] = validateDay(wh[wd])
    return out
  }, [wh])
  const nameError = touched && draft.full_name.trim().length === 0 ? t('doctors.nameRequired') : null
  const minutesError = !Number.isFinite(draft.appointment_minutes) || draft.appointment_minutes < 5 || draft.appointment_minutes > 240 ? t('doctors.minutesRange') : null
  const emailError = draft.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(draft.email.trim()) ? t('doctors.emailInvalid') : null
  const hoursInvalid = Object.values(dayErrors).some(Boolean)

  const updateWindow = (wd: number, i: number, patch: Partial<{ starts_at: string; ends_at: string }>) =>
    setWh((h) => ({ ...h, [wd]: h[wd].map((w, j) => (j === i ? { ...w, ...patch } : w)) }))
  const addWindow = (wd: number) => setWh((h) => {
    const last = h[wd][h[wd].length - 1]
    const next = last ? { starts_at: last.ends_at, ends_at: last.ends_at < '22:00' ? addHours(last.ends_at, 2) : '23:59' } : { starts_at: '10:00', ends_at: '14:00' }
    return { ...h, [wd]: [...h[wd], next] }
  })
  const removeWindow = (wd: number, i: number) => setWh((h) => ({ ...h, [wd]: h[wd].filter((_, j) => j !== i) }))

  async function save() {
    setTouched(true)
    setErr(null)
    if (!draft.full_name.trim()) { setErr(t('doctors.nameRequired')); return }
    if (minutesError) { setErr(minutesError); return }
    if (hoursInvalid) { setErr(Object.values(dayErrors).includes('overlap') ? t('doctors.overlap') : t('doctors.invalidWindow')); return }
    setSaving(true)
    try {
      const saved = await saveDoctor(clinicId, doctor?.id ?? null, draft)
      await replaceWorkingHours(clinicId, saved.id, wh)
      qc.invalidateQueries({ queryKey: ['doctors', clinicId] })
      qc.invalidateQueries({ queryKey: ['working_hours', clinicId] })
      qc.invalidateQueries({ queryKey: ['slots'] })
      toast(t('doctors.saved'))
      onClose()
    } catch (e) {
      const code = errorCode(e)
      const pg = (e as { code?: string } | null)?.code
      if (code === 'plan_limit') setErr(t('doctors.planLimit'))
      else if (pg === '23P01') setErr(t('doctors.overlap'))
      else if (code === 'forbidden' || pg === '42501') setErr(t('errors.forbidden'))
      else setErr(errorMessage(e) || t('errors.generic'))
      // doctor may have been saved even if hours failed; keep lists fresh
      qc.invalidateQueries({ queryKey: ['doctors', clinicId] })
      qc.invalidateQueries({ queryKey: ['working_hours', clinicId] })
    } finally { setSaving(false) }
  }

  return (
    <Modal title={doctor ? t('doctors.edit') : t('doctors.add')} onClose={onClose} wide
      footer={
        <>
          <Button variant="primary" onClick={save} loading={saving} disabled={!canManage}>{t('common.save')}</Button>
          <Button variant="ghost" onClick={onClose}>{t('common.cancel')}</Button>
          {err && <p className="text-acc text-sm self-center ms-auto">{err}</p>}
        </>
      }>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <div className="grid gap-3 sm:grid-cols-2 content-start">
          <Field label={t('common.name')} span error={nameError}>
            <Input value={draft.full_name} onChange={(e) => set('full_name', e.target.value)} onBlur={() => setTouched(true)} required maxLength={120} autoFocus />
          </Field>
          <Field label={t('doctors.specialty')}>
            <Input value={draft.specialty} onChange={(e) => set('specialty', e.target.value)} maxLength={120} />
          </Field>
          <Field label={t('doctors.appointmentMinutes')} error={minutesError}>
            <Input type="number" min={5} max={240} step={5} value={Number.isFinite(draft.appointment_minutes) ? draft.appointment_minutes : ''}
              onChange={(e) => set('appointment_minutes', e.target.value === '' ? NaN : Number(e.target.value))} />
          </Field>
          <Field label={`${t('common.phone')} (${t('common.optional')})`}>
            <Input value={draft.phone} onChange={(e) => set('phone', e.target.value)} dir="ltr" placeholder="+2010…" className="text-start" />
          </Field>
          <Field label={`${t('common.email')} (${t('common.optional')})`} error={emailError}>
            <Input type="email" value={draft.email} onChange={(e) => set('email', e.target.value)} dir="ltr" className="text-start" />
          </Field>
          <Field label={t('doctors.color')} span>
            <div className="flex items-center gap-3 flex-wrap">
              <input type="color" value={draft.color} onChange={(e) => set('color', e.target.value)} aria-label={t('doctors.color')}
                className="size-11 rounded-[10px] border border-line bg-panel p-1 cursor-pointer" />
              <div className="flex items-center gap-1.5" role="group" aria-label={t('doctors.presets')}>
                {COLOR_PRESETS.map((c) => (
                  <button key={c} type="button" onClick={() => set('color', c)} aria-label={c} title={c}
                    className={clsx('size-7 rounded-full border-2 cursor-pointer transition-transform hover:scale-110', draft.color.toLowerCase() === c ? 'border-ink' : 'border-transparent')}
                    style={{ background: c }} />
                ))}
              </div>
              <span className="text-xs text-mut tabular" dir="ltr">{draft.color}</span>
            </div>
          </Field>
          <div className="col-span-full">
            <Checkbox label={t('common.active')} checked={draft.is_active} onChange={(e) => set('is_active', e.target.checked)} />
          </div>
          <Field label={t('common.notes')} span>
            <Textarea value={draft.notes} onChange={(e) => set('notes', e.target.value)} className="min-h-[70px]" />
          </Field>
        </div>

        <section className="card p-3 self-start">
          <h4 className="font-semibold text-sm mb-1">{t('doctors.workingHours')}</h4>
          <p className="text-xs text-mut mb-3">{t('doctors.hoursHint')}</p>
          <div className="space-y-2">
            {WEEK_ORDER.map((wd) => {
              const windows = wh[wd]
              const dayErr = dayErrors[wd]
              return (
                <div key={wd} className={clsx('rounded-lg border p-2', dayErr ? 'border-acc/50 bg-acc-soft/40' : 'border-line')}>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={clsx('font-semibold text-sm min-w-[64px]', !windows.length && 'text-mut')}>{names.long[wd]}</span>
                    {!windows.length && <span className="text-xs text-mut">{t('common.closed')}</span>}
                    <button type="button" onClick={() => addWindow(wd)} className="ms-auto text-xs text-pri font-semibold inline-flex items-center gap-1 cursor-pointer hover:underline">
                      <Plus className="size-3.5" />{t('doctors.addWindow')}
                    </button>
                  </div>
                  {windows.length > 0 && (
                    <div className="mt-2 space-y-1.5">
                      {windows.map((w, i) => (
                        <div key={i} className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs text-mut">{t('common.from')}</span>
                          <Input type="time" step={300} value={w.starts_at} onChange={(e) => updateWindow(wd, i, { starts_at: e.target.value })} className="ctl-sm w-auto flex-1 min-w-[96px]" />
                          <span className="text-xs text-mut">{t('common.to')}</span>
                          <Input type="time" step={300} value={w.ends_at} onChange={(e) => updateWindow(wd, i, { ends_at: e.target.value })} className="ctl-sm w-auto flex-1 min-w-[96px]" />
                          <button type="button" onClick={() => removeWindow(wd, i)} aria-label={t('doctors.removeWindow')} title={t('doctors.removeWindow')}
                            className="size-9 grid place-items-center rounded-lg text-mut hover:text-acc hover:bg-acc-soft cursor-pointer">
                            <Trash2 className="size-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                  {dayErr && <p className="text-xs text-acc mt-1.5">{t(`doctors.${dayErr}`)}</p>}
                </div>
              )
            })}
          </div>
        </section>
      </div>
    </Modal>
  )
}

function addHours(hhmm: string, n: number) {
  const [h, m] = hhmm.split(':').map(Number)
  const total = Math.min(h * 60 + m + n * 60, 23 * 60 + 59)
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
}
