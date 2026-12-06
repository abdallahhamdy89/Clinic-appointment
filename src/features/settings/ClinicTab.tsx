import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useQueryClient } from '@tanstack/react-query'
import { useClinic } from '@/features/auth/ClinicProvider'
import { supabase } from '@/lib/supabase'
import type { Clinic } from '@/lib/types'
import { Button } from '@/components/ui/Button'
import { Card, CardHeader, Spinner } from '@/components/ui/Card'
import { Field, Input, Select } from '@/components/ui/Field'
import { Tag } from '@/components/ui/StatusBadge'
import { useToast } from '@/components/ui/Toast'
import { clinicKey, rpcErrorText, useClinicRow } from './api'

const TIMEZONES = ['Africa/Cairo', 'Asia/Riyadh', 'Asia/Dubai', 'Europe/London']
type Form = Pick<Clinic, 'name' | 'name_ar' | 'phone' | 'address' | 'timezone' | 'default_locale'>

const toForm = (c: Clinic): Form => ({ name: c.name, name_ar: c.name_ar ?? '', phone: c.phone ?? '', address: c.address ?? '', timezone: c.timezone, default_locale: c.default_locale })

export function ClinicTab() {
  const { t } = useTranslation()
  const { clinicId, canManage, refetch } = useClinic()
  const { toast } = useToast()
  const qc = useQueryClient()
  const clinic = useClinicRow(clinicId)
  const [form, setForm] = useState<Form | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => { if (clinic.data) setForm(toForm(clinic.data)) }, [clinic.data])

  if (clinic.isLoading || !form) return <Spinner />
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => (f ? { ...f, [k]: v } : f))

  const save = async () => {
    if (!form.name.trim() || !form.timezone.trim()) return
    setSaving(true)
    const { error } = await supabase.from('clinics').update({
      name: form.name.trim(), name_ar: form.name_ar?.trim() || null, phone: form.phone?.trim() || null,
      address: form.address?.trim() || null, timezone: form.timezone.trim(), default_locale: form.default_locale,
    }).eq('id', clinicId)
    setSaving(false)
    if (error) { toast(rpcErrorText(error, t), 'error'); return }
    qc.invalidateQueries({ queryKey: clinicKey(clinicId) })
    await refetch()
    toast(t('common.saved'))
  }

  return (
    <Card>
      <CardHeader title={t('settings.clinic')} actions={clinic.data?.is_demo && <Tag tone="warn">{t('common.demo')}</Tag>} />
      {clinic.data?.is_demo && <p className="text-sm text-mut mb-3">{t('settings.demoBadge')}</p>}
      {!canManage && <p className="text-sm text-mut mb-3">{t('settings.readOnly')}</p>}
      <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); save() }}>
        <fieldset disabled={!canManage} className="contents">
          <Field label={t('settings.clinicName')}>
            <Input value={form.name} onChange={(e) => set('name', e.target.value)} required />
          </Field>
          <Field label={t('settings.clinicNameAr')}>
            <Input value={form.name_ar ?? ''} onChange={(e) => set('name_ar', e.target.value)} dir="rtl" />
          </Field>
          <Field label={t('common.phone')}>
            <Input value={form.phone ?? ''} onChange={(e) => set('phone', e.target.value)} dir="ltr" inputMode="tel" />
          </Field>
          <Field label={t('settings.address')}>
            <Input value={form.address ?? ''} onChange={(e) => set('address', e.target.value)} />
          </Field>
          <Field label={t('settings.timezone')}>
            <Input list="settings-timezones" value={form.timezone} onChange={(e) => set('timezone', e.target.value)} dir="ltr" required />
            <datalist id="settings-timezones">{TIMEZONES.map((z) => <option key={z} value={z} />)}</datalist>
          </Field>
          <Field label={t('settings.defaultLocale')}>
            <Select value={form.default_locale} onChange={(e) => set('default_locale', e.target.value)}>
              <option value="ar">{t('settings.locale.ar')}</option>
              <option value="en">{t('settings.locale.en')}</option>
            </Select>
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
