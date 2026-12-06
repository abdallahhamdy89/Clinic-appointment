import { useTranslation } from 'react-i18next'
import { NavLink, useParams } from 'react-router-dom'
import { Bell, Building2, Clock, CreditCard, MessageCircle, Users } from 'lucide-react'
import clsx from 'clsx'
import './locales'
import { ClinicTab } from './ClinicTab'
import { HoursTab } from './HoursTab'
import { RemindersTab } from './RemindersTab'
import { WhatsAppTab } from './WhatsAppTab'
import { TeamTab } from './TeamTab'
import { PlanTab } from './PlanTab'

const TABS = ['clinic', 'hours', 'reminders', 'whatsapp', 'team', 'plan'] as const
type Tab = typeof TABS[number]
const ICONS: Record<Tab, typeof Building2> = { clinic: Building2, hours: Clock, reminders: Bell, whatsapp: MessageCircle, team: Users, plan: CreditCard }

export function SettingsPage() {
  const { t } = useTranslation()
  const { tab: raw } = useParams()
  const tab: Tab = TABS.includes(raw as Tab) ? (raw as Tab) : 'clinic'

  return (
    <div className="grid gap-4">
      <h2 className="text-2xl font-bold">{t('settings.title')}</h2>
      <nav className="flex gap-1 overflow-x-auto bg-panel border border-line rounded-xl p-1" aria-label={t('settings.title')}>
        {TABS.map((k) => {
          const Icon = ICONS[k]
          return (
            <NavLink key={k} to={`/settings/${k}`}
              className={clsx('flex-none inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold transition-colors',
                tab === k ? 'bg-pri text-white' : 'text-mut hover:text-ink hover:bg-bg')}>
              <Icon className="size-4" /> {t(`settings.${k}`)}
            </NavLink>
          )
        })}
      </nav>
      {tab === 'clinic' && <ClinicTab />}
      {tab === 'hours' && <HoursTab />}
      {tab === 'reminders' && <RemindersTab />}
      {tab === 'whatsapp' && <WhatsAppTab />}
      {tab === 'team' && <TeamTab />}
      {tab === 'plan' && <PlanTab />}
    </div>
  )
}
