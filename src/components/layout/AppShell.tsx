import { type ReactNode } from 'react'
import { NavLink } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { CalendarDays, LayoutDashboard, ListChecks, MessageCircle, Settings, Stethoscope, Users, LogOut, Languages, ChevronDown } from 'lucide-react'
import clsx from 'clsx'
import { useAuth } from '@/features/auth/AuthProvider'
import { useClinic } from '@/features/auth/ClinicProvider'
import { Tag } from '@/components/ui/StatusBadge'

export function AppShell({ children }: { children: ReactNode }) {
  const { t, i18n } = useTranslation()
  const { signOut, user } = useAuth()
  const { clinic, memberships, setActiveClinic, role, locale } = useClinic()

  const nav = [
    { to: '/', label: t('nav.dashboard'), icon: LayoutDashboard, end: true },
    { to: '/calendar', label: t('nav.calendar'), icon: CalendarDays },
    { to: '/appointments', label: t('nav.appointments'), icon: ListChecks },
    { to: '/patients', label: t('nav.patients'), icon: Users },
    { to: '/doctors', label: t('nav.doctors'), icon: Stethoscope },
    { to: '/whatsapp', label: t('nav.whatsapp'), icon: MessageCircle },
    { to: '/settings', label: t('nav.settings'), icon: Settings },
  ]
  const clinicName = locale === 'ar' ? (clinic?.name_ar || clinic?.name) : clinic?.name

  return (
    <div className="min-h-full flex flex-col">
      <header className="bg-pri text-white px-[max(4vw,14px)] py-2.5 flex items-center gap-3 flex-wrap">
        <div className="flex items-center gap-2 min-w-0">
          {memberships.length > 1 ? (
            <div className="relative">
              <select value={clinic?.clinic_id ?? ''} onChange={(e) => setActiveClinic(e.target.value)} aria-label={t('nav.switchClinic')}
                className="appearance-none bg-white/15 border border-white/30 rounded-lg ps-3 pe-8 py-1.5 font-semibold text-[16px] cursor-pointer">
                {memberships.map((m) => <option key={m.clinic_id} value={m.clinic_id!} className="text-ink">{locale === 'ar' ? (m.name_ar || m.name) : m.name}</option>)}
              </select>
              <ChevronDown className="size-4 absolute top-1/2 -translate-y-1/2 end-2 pointer-events-none" />
            </div>
          ) : (
            <h1 className="text-[18px] font-bold truncate">{clinicName}</h1>
          )}
          {clinic?.is_demo && <Tag tone="warn" className="!bg-white/20 !text-white">{t('common.demo')}</Tag>}
        </div>
        <div className="ms-auto flex items-center gap-2 text-sm">
          <span className="hidden sm:inline opacity-90">{user?.email} · {role ? t(`roles.${role}`) : ''}</span>
          <button onClick={() => i18n.changeLanguage(i18n.language === 'ar' ? 'en' : 'ar')} className="inline-flex items-center gap-1 bg-white/15 border border-white/30 rounded-lg px-2.5 py-1.5 cursor-pointer hover:bg-white/25" title={t('common.language')}>
            <Languages className="size-4" /> {i18n.language === 'ar' ? 'EN' : 'ع'}
          </button>
          <button onClick={signOut} className="inline-flex items-center gap-1 bg-white/15 border border-white/30 rounded-lg px-2.5 py-1.5 cursor-pointer hover:bg-white/25">
            <LogOut className="size-4" /> <span className="hidden sm:inline">{t('common.logout')}</span>
          </button>
        </div>
      </header>
      <nav className="bg-panel border-b border-line flex gap-1 overflow-x-auto px-[max(4vw,10px)]">
        {nav.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end}
            className={({ isActive }) => clsx('flex-none inline-flex items-center gap-1.5 px-3.5 py-3 font-semibold text-[15px] border-b-[3px] -mb-px transition-colors',
              isActive ? 'text-pri border-pri' : 'text-mut border-transparent hover:text-ink')}>
            <n.icon className="size-4" /> {n.label}
          </NavLink>
        ))}
      </nav>
      <main className="flex-1 w-full max-w-[1280px] mx-auto px-[max(4vw,14px)] py-5 pb-16">{children}</main>
    </div>
  )
}
