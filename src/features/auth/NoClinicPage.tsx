import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { supabase, errorMessage } from '@/lib/supabase'
import { useAuth } from './AuthProvider'
import { useClinic } from './ClinicProvider'
import { Button } from '@/components/ui/Button'
import { Field, Input } from '@/components/ui/Field'

export function NoClinicPage() {
  const { t } = useTranslation()
  const { signOut } = useAuth()
  const { refetch, setActiveClinic } = useClinic()
  const [name, setName] = useState('')
  const [nameAr, setNameAr] = useState('')
  const [slug, setSlug] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setErr(null)
    const { data, error } = await supabase.rpc('create_clinic', { p_name: name, p_slug: slug.toLowerCase(), p_name_ar: nameAr || undefined })
    if (error) { setErr(errorMessage(error)); setBusy(false); return }
    await refetch()
    if (data?.id) setActiveClinic(data.id)
    setBusy(false)
  }

  return (
    <div className="min-h-full grid place-items-center p-4">
      <form onSubmit={submit} className="card p-6 w-full max-w-[460px] space-y-4">
        <h2 className="text-xl font-bold">{t('auth.noClinic')}</h2>
        <p className="text-mut text-sm">{t('auth.noClinicHint')}</p>
        <Field label={t('auth.clinicName')}><Input required value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label={t('auth.clinicNameAr')}><Input value={nameAr} onChange={(e) => setNameAr(e.target.value)} /></Field>
        <Field label={t('auth.slug')}><Input required pattern="[a-z0-9][a-z0-9-]{1,48}" dir="ltr" value={slug} onChange={(e) => setSlug(e.target.value)} /></Field>
        {err && <p className="text-acc text-sm">{err}</p>}
        <div className="flex gap-2">
          <Button type="submit" variant="primary" loading={busy}>{t('auth.createClinic')}</Button>
          <Button type="button" variant="ghost" onClick={signOut}>{t('common.logout')}</Button>
        </div>
      </form>
    </div>
  )
}
