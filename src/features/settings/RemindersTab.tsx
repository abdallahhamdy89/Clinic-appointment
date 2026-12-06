import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useQueryClient } from '@tanstack/react-query'
import { useClinic } from '@/features/auth/ClinicProvider'
import { supabase } from '@/lib/supabase'
import { keys, useClinicSettings } from '@/lib/queries'
import type { ClinicSettings } from '@/lib/types'
import { Button } from '@/components/ui/Button'
import { Card, CardHeader, Spinner } from '@/components/ui/Card'
import { Checkbox, Field, Input, Select, Textarea } from '@/components/ui/Field'
import { useToast } from '@/components/ui/Toast'
import { rpcErrorText } from './api'

interface Form {
  default_appointment_minutes: number
  slot_step_minutes: number
  min_booking_lead_minutes: number
  reminders_enabled: boolean
  reminder_hours_before: string
  reminder_window_minutes: number
  reschedule_lookahead_days: number
  max_reschedule_options: number
  whatsapp_language: string
  escalation_note: string
}

const toForm = (s: ClinicSettings): Form => ({
  default_appointment_minutes: s.default_appointment_minutes,
  slot_step_minutes: s.slot_step_minutes,
  min_booking_lead_minutes: s.min_booking_lead_minutes,
  reminders_enabled: s.reminders_enabled,
  reminder_hours_before: s.reminder_hours_before.join(', '),
  reminder_window_minutes: s.reminder_window_minutes,
  reschedule_lookahead_days: s.reschedule_lookahead_days,
  max_reschedule_options: s.max_reschedule_options,
  whatsapp_language: s.whatsapp_language,
  escalation_note: s.escalation_note ?? '',
})

/** "24, 2" → [24, 2]; null when any token is not a positive integer */
function parseHours(s: string): number[] | null {
  const parts = s.split(/[,،\s]+/).map((x) => x.trim()).filter(Boolean)
  const nums = parts.map((x) => (/^\d+$/.test(x) ? Number(x) : NaN))
  if (nums.some((n) => !Number.isInteger(n) || n <= 0)) return null
  return [...new Set(nums)]
}

export function RemindersTab() {
  const { t } = useTranslation()
  const { clinicId, canManage } = useClinic()
  const { toast } = useToast()
  const qc = useQueryClient()
  const settings = useClinicSettings(clinicId)
  const [form, setForm] = useState<Form | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => { if (settings.data) setForm(toForm(settings.data)) }, [settings.data])

  if (settings.isLoading || !form) return <Spinner />
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => (f ? { ...f, [k]: v } : f))
  const num = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement>) => set(k, Number(e.target.value) as never)

  const save = async () => {
    const hours = parseHours(form.reminder_hours_before)
    if (!hours) { toast(t('settings.invalidReminderHours'), 'error'); return }
    setSaving(true)
    const { error } = await supabase.from('clinic_settings').update({
      default_appointment_minutes: form.default_appointment_minutes,
      slot_step_minutes: form.slot_step_minutes,
      min_booking_lead_minutes: form.min_booking_lead_minutes,
      reminders_enabled: form.reminders_enabled,
      reminder_hours_before: hours,
      reminder_window_minutes: form.reminder_window_minutes,
      reschedule_lookahead_days: form.reschedule_lookahead_days,
      max_reschedule_options: form.max_reschedule_options,
      whatsapp_language: form.whatsapp_language,
      escalation_note: form.escalation_note.trim() || null,
    }).eq('clinic_id', clinicId)
    setSaving(false)
    if (error) { toast(rpcErrorText(error, t), 'error'); return }
    qc.invalidateQueries({ queryKey: keys.settings(clinicId) })
    qc.invalidateQueries({ queryKey: ['slots'] })
    toast(t('common.saved'))
  }

  return (
    <Card>
      <CardHeader title={t('settings.reminders')} />
      {!canManage && <p className="text-sm text-mut mb-3">{t('settings.readOnly')}</p>}
      <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); save() }}>
        <fieldset disabled={!canManage} className="contents">
          <Field label={`${t('settings.defaultDuration')} (${t('common.minutes')})`}>
            <Input type="number" min={5} step={5} value={form.default_appointment_minutes} onChange={num('default_appointment_minutes')} dir="ltr" />
          </Field>
          <Field label={`${t('settings.slotStep')} (${t('common.minutes')})`}>
            <Input type="number" min={5} step={5} value={form.slot_step_minutes} onChange={num('slot_step_minutes')} dir="ltr" />
          </Field>
          <Field label={t('settings.leadTime')}>
            <Input type="number" min={0} step={5} value={form.min_booking_lead_minutes} onChange={num('min_booking_lead_minutes')} dir="ltr" />
          </Field>
          <Field label={t('settings.waLanguage')}>
            <Select value={form.whatsapp_language} onChange={(e) => set('whatsapp_language', e.target.value)}>
              <option value="ar">{t('settings.locale.ar')}</option>
              <option value="en">{t('settings.locale.en')}</option>
            </Select>
          </Field>

          <div className="col-span-full pt-2">
            <Checkbox label={t('settings.remindersEnabled')} checked={form.reminders_enabled} onChange={(e) => set('reminders_enabled', e.target.checked)} />
          </div>
          <Field label={t('settings.reminderHours')} hint={t('settings.reminderHoursHint')}>
            <Input value={form.reminder_hours_before} onChange={(e) => set('reminder_hours_before', e.target.value)} dir="ltr" placeholder="24, 2" />
          </Field>
          <Field label={t('settings.reminderWindow')} hint={t('settings.reminderWindowHint')}>
            <Input type="number" min={1} value={form.reminder_window_minutes} onChange={num('reminder_window_minutes')} dir="ltr" />
          </Field>
          <Field label={t('settings.lookahead')}>
            <Input type="number" min={1} max={60} value={form.reschedule_lookahead_days} onChange={num('reschedule_lookahead_days')} dir="ltr" />
          </Field>
          <Field label={t('settings.maxOptions')}>
            <Input type="number" min={1} max={10} value={form.max_reschedule_options} onChange={num('max_reschedule_options')} dir="ltr" />
          </Field>
          <Field label={t('settings.escalationNote')} span>
            <Textarea value={form.escalation_note} onChange={(e) => set('escalation_note', e.target.value)} />
          </Field>
        </fieldset>
        {canManage && (
          <div className="col-span-full flex justify-end">
            <Button type="submit" variant="primary" loading={saving}>{t('common.save')}</Button>
          </div>
        )}
      </form>
    </Card>
  )
}
