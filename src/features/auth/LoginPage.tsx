import { useState, type FormEvent } from 'react'
import { Navigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Languages } from 'lucide-react'
import { useAuth } from './AuthProvider'
import { Button } from '@/components/ui/Button'
import { Field, Input } from '@/components/ui/Field'
import { DEMO_LOGIN_ENABLED } from '@/lib/supabase'

// Seeded local demo account (see supabase/seed.sql). Only shown when VITE_DEMO_LOGIN=true.
const DEMO_EMAIL = 'demo@clinic.local'
const DEMO_PASSWORD = 'demo1234'

export function LoginPage() {
  const { t, i18n } = useTranslation()
  const { user, signIn } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  if (user) return <Navigate to="/" replace />

  const submit = async (e: FormEvent, em = email, pw = password) => {
    e.preventDefault()
    setBusy(true); setError(null)
    const r = await signIn(em, pw)
    if (r.error) setError(t('auth.invalid'))
    setBusy(false)
  }

  return (
    <div className="min-h-full grid place-items-center p-4">
      <div className="w-full max-w-[420px]">
        <div className="flex justify-end mb-2">
          <button onClick={() => i18n.changeLanguage(i18n.language === 'ar' ? 'en' : 'ar')} className="inline-flex items-center gap-1 text-sm text-mut hover:text-ink cursor-pointer">
            <Languages className="size-4" /> {i18n.language === 'ar' ? 'English' : 'العربية'}
          </button>
        </div>
        <form onSubmit={submit} className="card p-6 space-y-4">
          <div>
            <h2 className="text-2xl font-bold text-pri">{t('app.name')}</h2>
            <p className="text-mut text-sm">{t('app.tagline')}</p>
          </div>
          <Field label={t('auth.email')}>
            <Input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} dir="ltr" />
          </Field>
          <Field label={t('auth.password')}>
            <Input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} dir="ltr" />
          </Field>
          {error && <p className="text-acc text-sm">{error}</p>}
          <Button type="submit" variant="primary" className="w-full" loading={busy}>{busy ? t('auth.signingIn') : t('auth.signIn')}</Button>
          {DEMO_LOGIN_ENABLED && (
            <div className="pt-3 border-t border-line space-y-2">
              <Button type="button" className="w-full" onClick={(e) => submit(e, DEMO_EMAIL, DEMO_PASSWORD)} disabled={busy}>{t('auth.demoLogin')}</Button>
              <p className="text-xs text-mut text-center">{t('auth.demoHint')}</p>
            </div>
          )}
        </form>
      </div>
    </div>
  )
}
