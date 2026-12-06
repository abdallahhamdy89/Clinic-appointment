import { useTranslation } from 'react-i18next'
import { NavLink, useParams } from 'react-router-dom'
import { Inbox as InboxIcon, Smartphone } from 'lucide-react'
import clsx from 'clsx'
import './locales'
import { Inbox } from './Inbox'
import { Simulator } from './Simulator'

const TABS = ['inbox', 'simulator'] as const
type Tab = typeof TABS[number]

export function WhatsAppPage() {
  const { t } = useTranslation()
  const { tab: raw } = useParams()
  const tab: Tab = TABS.includes(raw as Tab) ? (raw as Tab) : 'inbox'

  const tabs: { key: Tab; label: string; icon: typeof InboxIcon }[] = [
    { key: 'inbox', label: t('whatsapp.inbox'), icon: InboxIcon },
    { key: 'simulator', label: t('whatsapp.simulator'), icon: Smartphone },
  ]

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-2xl font-bold">{t('whatsapp.title')}</h2>
        <nav className="ms-auto flex gap-1 bg-panel border border-line rounded-xl p-1" aria-label={t('whatsapp.title')}>
          {tabs.map((x) => (
            <NavLink key={x.key} to={`/whatsapp/${x.key}`}
              className={clsx('inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors',
                tab === x.key ? 'bg-pri text-white' : 'text-mut hover:text-ink hover:bg-bg')}>
              <x.icon className="size-4" /> {x.label}
            </NavLink>
          ))}
        </nav>
      </div>
      {tab === 'inbox' ? <Inbox /> : <Simulator />}
    </div>
  )
}
