import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import clsx from 'clsx'
import { Clock, History, Send } from 'lucide-react'
import { Modal } from '@/components/ui/Modal'
import { Button } from '@/components/ui/Button'
import { Field, Input, Select, Textarea, Checkbox } from '@/components/ui/Field'
import { StatusBadge } from '@/components/ui/StatusBadge'
import { Spinner } from '@/components/ui/Card'
import { useToast } from '@/components/ui/Toast'
import { useClinic } from '@/features/auth/ClinicProvider'
import {
  useAppointmentEvents, useBookAppointment, useCancelAppointment, useDoctors, usePatients, useRescheduleAppointment,
  useSendReminderNow, useSetAppointmentStatus, useSlots, useUpdateAppointmentDetails, keys,
} from '@/lib/queries'
import { errorCode, errorMessage, supabase } from '@/lib/supabase'
import { fmtDateTime, fmtTime, minutesBetween, todayISO, utcToZonedParts, zonedToUtc } from '@/lib/time'
import type { Appointment, AppointmentStatus, AppointmentWithRefs } from '@/lib/types'
import { useQueryClient } from '@tanstack/react-query'

export interface AppointmentModalProps {
  mode: 'create' | 'edit'
  appointment?: AppointmentWithRefs
  defaults?: { doctorId?: string; dateISO?: string; time?: string; patientId?: string }
  onClose: () => void
  onSaved?: (a: Appointment) => void
}

const PHONE_RE = /^\+[1-9][0-9]{7,14}$/

export function AppointmentModal({ mode, appointment, defaults, onClose, onSaved }: AppointmentModalProps) {
  const { t } = useTranslation()
  const { clinicId, tz, locale, canOperate } = useClinic()
  const { toast } = useToast()
  const qc = useQueryClient()
  const doctors = useDoctors(clinicId)
  const [patientSearch, setPatientSearch] = useState('')
  const patients = usePatients(clinicId, patientSearch)

  const initial = appointment ? utcToZonedParts(appointment.starts_at, tz) : null
  const [doctorId, setDoctorId] = useState(appointment?.doctor_id ?? defaults?.doctorId ?? '')
  const [patientId, setPatientId] = useState(appointment?.patient_id ?? defaults?.patientId ?? '')
  const [dateISO, setDateISO] = useState(initial?.date ?? defaults?.dateISO ?? todayISO(tz))
  const [time, setTime] = useState<string>(initial?.time ?? defaults?.time ?? '')
  const [customTime, setCustomTime] = useState(false)
  const [overrideHours, setOverrideHours] = useState(false)
  const [duration, setDuration] = useState<number | ''>(appointment ? minutesBetween(appointment.starts_at, appointment.ends_at) : '')
  const [notes, setNotes] = useState(appointment?.notes ?? '')
  const [status, setStatus] = useState<AppointmentStatus>(appointment?.status ?? 'scheduled')
  const [newPatient, setNewPatient] = useState<{ name: string; phone: string } | null>(null)
  const [cancelReason, setCancelReason] = useState('')
  const [confirmCancel, setConfirmCancel] = useState(false)
  const [showHistory, setShowHistory] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const doctor = doctors.data?.find((d) => d.id === doctorId)
  const effDuration = duration === '' ? (doctor?.appointment_minutes ?? null) : Number(duration)
  const slots = useSlots(doctorId || null, dateISO || null, effDuration, appointment?.id ?? null)
  const events = useAppointmentEvents(showHistory && appointment ? appointment.id : null)

  const book = useBookAppointment(clinicId)
  const reschedule = useRescheduleAppointment(clinicId)
  const cancel = useCancelAppointment(clinicId)
  const setStatusMut = useSetAppointmentStatus(clinicId)
  const update = useUpdateAppointmentDetails(clinicId)
  const remind = useSendReminderNow(clinicId)

  // Default duration follows the doctor when creating
  useEffect(() => { if (mode === 'create' && doctor && duration === '') setDuration(doctor.appointment_minutes) }, [doctor, mode, duration])

  const startsAtISO = useMemo(() => (dateISO && time ? zonedToUtc(dateISO, time, tz).toISOString() : null), [dateISO, time, tz])
  const timeChanged = appointment ? startsAtISO !== null && startsAtISO !== new Date(appointment.starts_at).toISOString() : true
  const doctorChanged = appointment ? doctorId !== appointment.doctor_id : false
  const slotSelected = slots.data?.some((s) => utcToZonedParts(s.slot_start, tz).time === time) ?? false
  const busy = book.isPending || reschedule.isPending || cancel.isPending || setStatusMut.isPending || update.isPending

  const showError = (e: unknown) => {
    const code = errorCode(e)
    const known = ['slot_taken', 'outside_working_hours', 'forbidden', 'plan_limit', 'whatsapp_not_configured']
    setErr(known.includes(code) ? t(`errors.${code}`) : errorMessage(e) || t('errors.generic'))
  }

  async function ensurePatient(): Promise<string> {
    if (!newPatient) return patientId
    if (!PHONE_RE.test(newPatient.phone.trim())) throw new Error(t('patients.phoneInvalid'))
    const { data, error } = await supabase.from('patients').insert({ clinic_id: clinicId, full_name: newPatient.name.trim(), phone: newPatient.phone.trim() }).select().single()
    if (error) throw new Error(error.code === '23505' ? t('patients.duplicatePhone') : error.message)
    qc.invalidateQueries({ queryKey: ['patients', clinicId] })
    return data.id
  }

  async function save() {
    setErr(null)
    try {
      if (!doctorId) throw new Error(t('appointments.selectDoctor'))
      if (!startsAtISO) throw new Error(t('appointments.pickSlot'))
      const pid = await ensurePatient()
      if (!pid) throw new Error(t('appointments.selectPatient'))
      let saved: Appointment
      if (mode === 'create') {
        saved = await book.mutateAsync({ doctorId, patientId: pid, startsAt: startsAtISO, durationMinutes: effDuration, notes, status, overrideHours: customTime && overrideHours })
        toast(t('appointments.created'))
      } else {
        saved = appointment!
        if (timeChanged || doctorChanged) {
          saved = await reschedule.mutateAsync({ id: appointment!.id, startsAt: startsAtISO, doctorId, durationMinutes: effDuration, overrideHours: customTime && overrideHours })
        }
        if (pid !== appointment!.patient_id || (notes ?? '') !== (appointment!.notes ?? '')) {
          saved = await update.mutateAsync({ id: appointment!.id, patientId: pid, notes })
        }
        toast(timeChanged ? t('appointments.rescheduled') : t('appointments.updated'))
      }
      onSaved?.(saved)
      onClose()
    } catch (e) { showError(e) }
  }

  async function changeStatus(s: AppointmentStatus) {
    setErr(null)
    try { await setStatusMut.mutateAsync({ id: appointment!.id, status: s }); toast(t('appointments.updated')); onClose() } catch (e) { showError(e) }
  }
  async function doCancel() {
    setErr(null)
    try { await cancel.mutateAsync({ id: appointment!.id, reason: cancelReason }); toast(t('appointments.cancelled')); onClose() } catch (e) { showError(e) }
  }
  async function sendReminder() {
    setErr(null)
    try {
      await remind.mutateAsync(appointment!.id)
      qc.invalidateQueries({ queryKey: keys.conversations(clinicId) })
      toast(t('appointments.reminderSent'))
    } catch (e) { showError(e) }
  }

  const isActive = appointment ? !['cancelled', 'completed', 'no_show'].includes(appointment.status) : true
  const title = mode === 'create' ? t('appointments.new') : t('appointments.edit')

  return (
    <Modal title={<span className="flex items-center gap-2">{title}{appointment && <StatusBadge status={appointment.status} />}</span>} onClose={onClose} wide
      footer={
        <>
          <Button variant="primary" onClick={save} loading={busy} disabled={!canOperate}>{t('common.save')}</Button>
          <Button variant="ghost" onClick={onClose}>{t('common.close')}</Button>
          {mode === 'edit' && appointment && canOperate && (
            <div className="ms-auto flex flex-wrap gap-2">
              {isActive && appointment.status !== 'confirmed' && <Button size="sm" variant="ok" onClick={() => changeStatus('confirmed')}>{t('appointments.markConfirmed')}</Button>}
              {isActive && <Button size="sm" onClick={() => changeStatus('completed')}>{t('appointments.markCompleted')}</Button>}
              {isActive && <Button size="sm" onClick={() => changeStatus('no_show')}>{t('appointments.markNoShow')}</Button>}
              {!isActive && appointment.status !== 'completed' && <Button size="sm" onClick={() => changeStatus('scheduled')}>{t('appointments.markScheduled')}</Button>}
              {isActive && <Button size="sm" variant="danger" onClick={() => setConfirmCancel(true)}>{t('appointments.cancel')}</Button>}
            </div>
          )}
        </>
      }>
      {confirmCancel && appointment ? (
        <div className="space-y-3">
          <p>{t('appointments.cancelConfirm')}</p>
          <Field label={t('appointments.cancelReason')}><Input value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} /></Field>
          {err && <p className="text-acc text-sm">{err}</p>}
          <div className="flex gap-2">
            <Button variant="danger" onClick={doCancel} loading={cancel.isPending}>{t('appointments.cancel')}</Button>
            <Button variant="ghost" onClick={() => setConfirmCancel(false)}>{t('common.back')}</Button>
          </div>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-[1fr_minmax(260px,320px)]">
          <div className="grid gap-3 sm:grid-cols-2 content-start">
            <Field label={t('common.doctor')}>
              <Select value={doctorId} onChange={(e) => { setDoctorId(e.target.value); setTime(''); setDuration('') }} required>
                <option value="">{t('appointments.selectDoctor')}</option>
                {doctors.data?.map((d) => <option key={d.id} value={d.id}>{d.full_name}{d.specialty ? ` – ${d.specialty}` : ''}</option>)}
              </Select>
            </Field>
            <Field label={t('common.date')}>
              <Input type="date" value={dateISO} min={todayISO(tz)} onChange={(e) => { setDateISO(e.target.value); setTime('') }} />
            </Field>

            <Field label={t('common.patient')} span>
              {newPatient ? (
                <div className="grid sm:grid-cols-2 gap-2">
                  <Input placeholder={t('common.name')} value={newPatient.name} onChange={(e) => setNewPatient({ ...newPatient, name: e.target.value })} />
                  <Input placeholder="+2010…" dir="ltr" value={newPatient.phone} onChange={(e) => setNewPatient({ ...newPatient, phone: e.target.value })} />
                  <button type="button" className="text-sm text-pri underline justify-self-start cursor-pointer" onClick={() => setNewPatient(null)}>{t('common.back')}</button>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <Input placeholder={t('patients.searchPlaceholder')} value={patientSearch} onChange={(e) => setPatientSearch(e.target.value)} />
                  <Select value={patientId} onChange={(e) => setPatientId(e.target.value)} size={5} className="min-h-0 py-1">
                    {!patientId && <option value="" disabled>— {t('appointments.selectPatient')} —</option>}
                    {appointment?.patient && !patients.data?.some((p) => p.id === appointment.patient_id) && (
                      <option value={appointment.patient_id}>{appointment.patient.full_name} · {appointment.patient.phone}</option>
                    )}
                    {patients.data?.map((p) => <option key={p.id} value={p.id}>{p.full_name} · {p.phone}</option>)}
                  </Select>
                  <button type="button" className="text-sm text-pri underline cursor-pointer" onClick={() => setNewPatient({ name: patientSearch, phone: '' })}>+ {t('appointments.newPatient')}</button>
                </div>
              )}
            </Field>

            <Field label={`${t('common.duration')} (${t('common.minutes')})`}>
              <Input type="number" min={5} max={240} step={5} value={duration} onChange={(e) => { setDuration(e.target.value === '' ? '' : Number(e.target.value)); setTime('') }} />
            </Field>
            {mode === 'create' ? (
              <Field label={t('common.status')}>
                <Select value={status} onChange={(e) => setStatus(e.target.value as AppointmentStatus)}>
                  <option value="scheduled">{t('status.scheduled')}</option>
                  <option value="confirmed">{t('status.confirmed')}</option>
                  <option value="pending_confirmation">{t('status.pending_confirmation')}</option>
                </Select>
              </Field>
            ) : (
              <Field label={t('common.time')}>
                <div className="ctl flex items-center gap-2 text-ink"><Clock className="size-4 text-mut" />{appointment && fmtDateTime(appointment.starts_at, tz, locale)}</div>
              </Field>
            )}
            <Field label={t('common.notes')} span><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>

            {mode === 'edit' && appointment && (
              <div className="col-span-full flex flex-wrap gap-2 items-center">
                {isActive && <Button size="sm" onClick={sendReminder} loading={remind.isPending}><Send className="size-4" />{t('appointments.sendReminder')}</Button>}
                <Button size="sm" variant="ghost" onClick={() => setShowHistory((v) => !v)}><History className="size-4" />{t('appointments.history')}</Button>
                <span className="text-xs text-mut">{t(`appointments.source.${appointment.source}`)}</span>
              </div>
            )}
            {showHistory && (
              <div className="col-span-full card p-3 text-sm space-y-1.5">
                {events.isLoading && <Spinner className="py-2" />}
                {events.data?.map((ev) => (
                  <div key={ev.id} className="flex flex-wrap gap-x-2 border-b border-line last:border-0 pb-1.5 last:pb-0">
                    <span className="text-mut tabular">{fmtDateTime(ev.created_at, tz, locale)}</span>
                    <span className="font-semibold">{t(`appointments.events.${ev.event_type}`)}</span>
                    {ev.new_status && ev.event_type !== 'created' && <StatusBadge status={ev.new_status} />}
                    <span className="text-mut">· {t(`appointments.actor.${ev.actor_type}`)}</span>
                  </div>
                ))}
              </div>
            )}
            {err && <p className="col-span-full text-acc text-sm">{err}</p>}
          </div>

          <aside className="card p-3 self-start">
            <div className="flex items-center justify-between mb-2">
              <h4 className="font-semibold text-sm">{t('appointments.availableSlots')}</h4>
              <button type="button" className="text-xs text-pri underline cursor-pointer" onClick={() => setCustomTime((v) => !v)}>{t('appointments.customTime')}</button>
            </div>
            {customTime ? (
              <div className="space-y-2">
                <Input type="time" step={300} value={time} onChange={(e) => setTime(e.target.value)} />
                <Checkbox label={t('appointments.overrideHours')} checked={overrideHours} onChange={(e) => setOverrideHours(e.target.checked)} />
              </div>
            ) : !doctorId ? (
              <p className="text-sm text-mut">{t('appointments.selectDoctor')}</p>
            ) : slots.isLoading ? (
              <Spinner className="py-3" />
            ) : !slots.data?.length ? (
              <p className="text-sm text-mut">{t('appointments.noSlots')}</p>
            ) : (
              <div className="grid grid-cols-3 gap-1.5 max-h-[320px] overflow-auto pe-1">
                {slots.data.map((s) => {
                  const tt = utcToZonedParts(s.slot_start, tz).time
                  const sel = tt === time
                  return (
                    <button key={s.slot_start} type="button" onClick={() => setTime(tt)}
                      className={clsx('rounded-lg border px-1 py-1.5 text-sm tabular cursor-pointer', sel ? 'bg-pri text-white border-pri' : 'bg-panel border-line hover:bg-pri-soft')}>
                      {fmtTime(s.slot_start, tz, locale)}
                    </button>
                  )
                })}
              </div>
            )}
            {time && !customTime && !slotSelected && mode === 'edit' && !timeChanged && (
              <p className="text-xs text-mut mt-2">{t('appointments.pickSlot')}</p>
            )}
          </aside>
        </div>
      )}
    </Modal>
  )
}
