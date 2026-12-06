import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useQueryClient } from '@tanstack/react-query'
import { Copy, KeyRound } from 'lucide-react'
import { useClinic } from '@/features/auth/ClinicProvider'
import { FUNCTIONS_URL, supabase } from '@/lib/supabase'
import { keys, useWaConfig } from '@/lib/queries'
import type { WaConfig } from '@/lib/types'
import { Button } from '@/components/ui/Button'
import { Card, CardHeader, Spinner } from '@/components/ui/Card'
import { Checkbox, Field, Input, Select } from '@/components/ui/Field'
import { Tag } from '@/components/ui/StatusBadge'
import { useToast } from '@/components/ui/Toast'
import { credentialsKey, rpcErrorText, useCredentialsStatus } from './api'

type Form = Pick<WaConfig, 'provider' | 'phone_number_id' | 'display_phone_number' | 'waba_id' | 'is_active' | 'reminder_template_name' | 'reminder_template_language'>
const EMPTY: Form = { provider: 'mock', phone_number_id: '', display_phone_number: '', waba_id: '', is_active: true, reminder_template_name: '', reminder_template_language: 'ar' }
const toForm = (c: WaConfig | null): Form => c
  ? { provider: c.provider, phone_number_id: c.phone_number_id ?? '', display_phone_number: c.display_phone_number ?? '', waba_id: c.waba_id ?? '', is_active: c.is_active,
      reminder_template_name: c.reminder_template_name ?? '', reminder_template_language: c.reminder_template_language || 'ar' }
  : EMPTY

export function WhatsAppTab() {
  const { t } = useTranslation()
  const { clinicId, canManage } = useClinic()
  const { toast } = useToast()
  const qc = useQueryClient()
  const config = useWaConfig(clinicId)
  const creds = useCredentialsStatus(clinicId)
  const [form, setForm] = useState<Form | null>(null)
  const [saving, setSaving] = useState(false)
  const [token, setToken] = useState('')
  const [savingToken, setSavingToken] = useState(false)
  const webhookUrl = `${FUNCTIONS_URL}/whatsapp-webhook`

  useEffect(() => { if (config.data !== undefined) setForm(toForm(config.data)) }, [config.data])

  if (config.isLoading || !form) return <Spinner />
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => (f ? { ...f, [k]: v } : f))

  const save = async () => {
    setSaving(true)
    const { error } = await supabase.from('clinic_whatsapp_configs').upsert({
      clinic_id: clinicId, provider: form.provider, is_active: form.is_active,
      phone_number_id: form.phone_number_id?.trim() || null,
      display_phone_number: form.display_phone_number?.trim() || null,
      waba_id: form.waba_id?.trim() || null,
      reminder_template_name: form.reminder_template_name?.trim() || null,
      reminder_template_language: form.reminder_template_language?.trim() || 'ar',
    }, { onConflict: 'clinic_id' })
    setSaving(false)
    if (error) { toast(rpcErrorText(error, t), 'error'); return }
    qc.invalidateQueries({ queryKey: keys.waConfig(clinicId) })
    toast(t('whatsapp.config.saved'))
  }

  const saveToken = async () => {
    const v = token.trim()
    if (!v) return
    setSavingToken(true)
    const { error } = await supabase.rpc('set_whatsapp_credentials', { p_clinic_id: clinicId, p_access_token: v })
    setSavingToken(false)
    if (error) { toast(rpcErrorText(error, t), 'error'); return }
    setToken('')
    qc.invalidateQueries({ queryKey: credentialsKey(clinicId) })
    toast(t('settings.tokenSaved'))
  }

  const copyWebhook = async () => {
    try { await navigator.clipboard.writeText(webhookUrl); toast(t('common.copied')) } catch { toast(t('common.error'), 'error') }
  }

  return (
    <div className="grid gap-4">
      <Card>
        <CardHeader title={t('whatsapp.config.title')} />
        {!canManage && <p className="text-sm text-mut mb-3">{t('settings.readOnly')}</p>}
        <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); save() }}>
          <fieldset disabled={!canManage} className="contents">
            <Field label={t('whatsapp.config.provider')}>
              <Select value={form.provider} onChange={(e) => set('provider', e.target.value as Form['provider'])}>
                <option value="mock">{t('whatsapp.config.mock')}</option>
                <option value="cloud_api">{t('whatsapp.config.cloud_api')}</option>
              </Select>
            </Field>
            <Field label={t('whatsapp.config.displayPhone')}>
              <Input value={form.display_phone_number ?? ''} onChange={(e) => set('display_phone_number', e.target.value)} dir="ltr" inputMode="tel" />
            </Field>
            <Field label={t('whatsapp.config.phoneNumberId')}>
              <Input value={form.phone_number_id ?? ''} onChange={(e) => set('phone_number_id', e.target.value)} dir="ltr" />
            </Field>
            <Field label={t('whatsapp.config.wabaId')}>
              <Input value={form.waba_id ?? ''} onChange={(e) => set('waba_id', e.target.value)} dir="ltr" />
            </Field>
            {form.provider === 'cloud_api' && (
              <>
                <Field label={t('whatsapp.config.templateName')}>
                  <Input value={form.reminder_template_name ?? ''} onChange={(e) => set('reminder_template_name', e.target.value)} dir="ltr" placeholder="appointment_reminder" />
                </Field>
                <Field label={t('whatsapp.config.templateLanguage')}>
                  <Input value={form.reminder_template_language ?? ''} onChange={(e) => set('reminder_template_language', e.target.value)} dir="ltr" placeholder="ar" />
                </Field>
                <p className="col-span-full text-sm text-mut">{t('whatsapp.config.templateHint')}</p>
              </>
            )}
            <div className="col-span-full">
              <Checkbox label={t('whatsapp.config.active')} checked={form.is_active} onChange={(e) => set('is_active', e.target.checked)} />
            </div>
          </fieldset>
          {canManage && (
            <div className="col-span-full flex justify-end">
              <Button type="submit" variant="primary" loading={saving}>{t('common.save')}</Button>
            </div>
          )}
        </form>
      </Card>

      <Card>
        <CardHeader title={t('whatsapp.config.token')} subtitle={t('whatsapp.config.tokenHint')}
          actions={creds.data && (
            creds.data.has_token
              ? <Tag tone="ok">{t('whatsapp.config.tokenSet')} <span dir="ltr" className="tabular">{creds.data.token_hint}</span></Tag>
              : <Tag tone="warn">{t('whatsapp.config.tokenMissing')}</Tag>
          )} />
        <form className="flex flex-col sm:flex-row gap-2 sm:items-end" onSubmit={(e) => { e.preventDefault(); saveToken() }}>
          <Field label={t('whatsapp.config.token')} className="flex-1">
            <Input type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} dir="ltr"
              placeholder={t('settings.tokenPlaceholder')} disabled={!canManage} />
          </Field>
          {canManage && (
            <Button type="submit" variant="primary" disabled={!token.trim()} loading={savingToken}>
              <KeyRound className="size-4" /> {t('settings.saveToken')}
            </Button>
          )}
        </form>
      </Card>

      <Card>
        <CardHeader title={t('whatsapp.config.webhookUrl')} />
        <div className="flex flex-col sm:flex-row gap-2 sm:items-center">
          <Input readOnly value={webhookUrl} dir="ltr" className="font-mono text-sm bg-bg" onFocus={(e) => e.currentTarget.select()} />
          <Button onClick={copyWebhook}><Copy className="size-4" /> {t('common.copy')}</Button>
        </div>
        <p className="text-sm text-mut mt-2">{t('whatsapp.config.webhookHint')}</p>
      </Card>
    </div>
  )
}
