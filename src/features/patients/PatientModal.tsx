import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/Button'
import { Field, Input, Select, Textarea, Checkbox } from '@/components/ui/Field'
import { Modal } from '@/components/ui/Modal'
import { useToast } from '@/components/ui/Toast'
import { useClinic } from '@/features/auth/ClinicProvider'
import { keys } from '@/lib/queries'
import { errorMessage, supabase } from '@/lib/supabase'
import type { Patient } from '@/lib/types'
import { EMAIL_RE, PHONE_RE, normalisePhone } from './phone'
import './locales'

export interface PatientModalProps {
  patient: Patient | null
  onClose: () => void
  onSaved?: (p: Patient) => void
}

export function PatientModal({ patient, onClose, onSaved }: PatientModalProps) {
  const { t } = useTranslation()
  const { clinicId, canOperate } = useClinic()
  const { toast } = useToast()
  const qc = useQueryClient()

  const [fullName, setFullName] = useState(patient?.full_name ?? '')
  const [phone, setPhone] = useState(patient?.phone ?? '')
  const [email, setEmail] = useState(patient?.email ?? '')
  const [lang, setLang] = useState(patient?.preferred_language ?? 'ar')
  const [optOut, setOptOut] = useState(patient?.whatsapp_opt_out ?? false)
  const [notes, setNotes] = useState(patient?.notes ?? '')
  const [touched, setTouched] = useState<{ name?: boolean; phone?: boolean; email?: boolean }>({})
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const nameLen = fullName.trim().length
  const nameError = nameLen < 2 || nameLen > 120 ? t('patients.nameInvalid') : null
  const phoneError = !PHONE_RE.test(phone.trim()) ? t('patients.phoneInvalid') : null
  const emailError = email.trim() && !EMAIL_RE.test(email.trim()) ? t('patients.emailInvalid') : null

  async function save() {
    setTouched({ name: true, phone: true, email: true })
    setErr(null)
    const normPhone = normalisePhone(phone)
    if (normPhone !== phone) setPhone(normPhone)
    if (nameError) { setErr(nameError); return }
    if (!PHONE_RE.test(normPhone)) { setErr(t('patients.phoneInvalid')); return }
    if (emailError) { setErr(emailError); return }
    setSaving(true)
    try {
      const payload = {
        full_name: fullName.trim(),
        phone: normPhone,
        email: email.trim() || null,
        preferred_language: lang,
        whatsapp_opt_out: optOut,
        notes: notes.trim() || null,
      }
      let saved: Patient
      if (patient) {
        const { data, error } = await supabase.from('patients').update(payload).eq('id', patient.id).eq('clinic_id', clinicId).select().single()
        if (error) throw error
        saved = data
      } else {
        const { data, error } = await supabase.from('patients').insert({ ...payload, clinic_id: clinicId }).select().single()
        if (error) throw error
        saved = data
      }
      qc.invalidateQueries({ queryKey: ['patients', clinicId] })
      qc.invalidateQueries({ queryKey: keys.patient(saved.id) })
      qc.invalidateQueries({ queryKey: ['appointments', clinicId] })
      toast(t('patients.saved'))
      onSaved?.(saved)
      onClose()
    } catch (e) {
      const pg = (e as { code?: string } | null)?.code
      if (pg === '23505') setErr(t('patients.duplicatePhone'))
      else if (pg === '42501') setErr(t('errors.forbidden'))
      else setErr(errorMessage(e) || t('errors.generic'))
    } finally { setSaving(false) }
  }

  return (
    <Modal title={patient ? t('patients.edit') : t('patients.add')} onClose={onClose}
      footer={
        <>
          <Button variant="primary" onClick={save} loading={saving} disabled={!canOperate}>{t('common.save')}</Button>
          <Button variant="ghost" onClick={onClose}>{t('common.cancel')}</Button>
          {err && <p className="text-acc text-sm self-center ms-auto">{err}</p>}
        </>
      }>
      <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); void save() }}>
        <Field label={t('common.name')} span error={touched.name && nameError}>
          <Input value={fullName} onChange={(e) => setFullName(e.target.value)} onBlur={() => setTouched((x) => ({ ...x, name: true }))} maxLength={120} required autoFocus />
        </Field>
        <Field label={t('common.phone')} hint={<>{t('patients.phoneHint')}<br />{t('patients.egyptHint')}</>} error={touched.phone && phoneError}>
          <Input value={phone} dir="ltr" inputMode="tel" placeholder="+201001234567" className="text-start tabular"
            onChange={(e) => setPhone(e.target.value)}
            onBlur={() => { setPhone((p) => normalisePhone(p)); setTouched((x) => ({ ...x, phone: true })) }} required />
        </Field>
        <Field label={`${t('common.email')} (${t('common.optional')})`} error={touched.email && emailError}>
          <Input type="email" value={email} dir="ltr" className="text-start" onChange={(e) => setEmail(e.target.value)} onBlur={() => setTouched((x) => ({ ...x, email: true }))} />
        </Field>
        <Field label={t('patients.preferredLanguage')}>
          <Select value={lang} onChange={(e) => setLang(e.target.value)}>
            <option value="ar">{t('common.arabic')}</option>
            <option value="en">{t('common.english')}</option>
          </Select>
        </Field>
        <div className="flex items-end pb-2">
          <Checkbox label={t('patients.optOut')} checked={optOut} onChange={(e) => setOptOut(e.target.checked)} />
        </div>
        <Field label={t('common.notes')} span>
          <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
        <button type="submit" className="hidden" aria-hidden tabIndex={-1} />
      </form>
    </Modal>
  )
}
