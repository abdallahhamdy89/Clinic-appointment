import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ArrowRight, CalendarDays, Check, Send } from 'lucide-react'
import clsx from 'clsx'
import { useClinic } from '@/features/auth/ClinicProvider'
import { useConversations, useMessages } from '@/lib/queries'
import { fmtDateTime, fmtTime } from '@/lib/time'
import type { Conversation, Patient, WaMessage } from '@/lib/types'
import { Button } from '@/components/ui/Button'
import { EmptyState, Spinner } from '@/components/ui/Card'
import { Textarea } from '@/components/ui/Field'
import { Tag } from '@/components/ui/StatusBadge'
import { useToast } from '@/components/ui/Toast'
import { rpcErrorText, stateTone, useMarkConversationRead, useResolveConversation, useSendMessage } from './api'

type Filter = 'all' | 'escalated' | 'awaiting'
type ConversationRow = Conversation & { patient: Pick<Patient, 'id' | 'full_name' | 'phone'> | null }

export function Inbox() {
  const { t } = useTranslation()
  const { clinicId, tz, locale, canOperate } = useClinic()
  const { toast } = useToast()
  const conversations = useConversations(clinicId)
  const [filter, setFilter] = useState<Filter>('all')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const markRead = useMarkConversationRead(clinicId)

  const list = useMemo(() => {
    const all = conversations.data ?? []
    if (filter === 'escalated') return all.filter((c) => c.state === 'escalated')
    if (filter === 'awaiting') return all.filter((c) => c.state.startsWith('awaiting'))
    return all
  }, [conversations.data, filter])

  const selected = conversations.data?.find((c) => c.id === selectedId) ?? null

  const select = (c: ConversationRow) => {
    setSelectedId(c.id)
    if (c.unread_count > 0) markRead.mutate(c.id, { onError: (e) => toast(rpcErrorText(e, t), 'error') })
  }

  const filters: { key: Filter; label: string; count: number }[] = [
    { key: 'all', label: t('common.all'), count: conversations.data?.length ?? 0 },
    { key: 'escalated', label: t('whatsapp.escalated'), count: conversations.data?.filter((c) => c.state === 'escalated').length ?? 0 },
    { key: 'awaiting', label: t('whatsapp.awaiting'), count: conversations.data?.filter((c) => c.state.startsWith('awaiting')).length ?? 0 },
  ]

  return (
    <div className="grid gap-4 lg:grid-cols-[340px_minmax(0,1fr)] items-start">
      {/* Conversation list */}
      <section className={clsx('card overflow-hidden', selected && 'hidden lg:block')}>
        <div className="flex flex-wrap gap-1.5 p-3 border-b border-line">
          {filters.map((f) => (
            <button key={f.key} type="button" onClick={() => setFilter(f.key)}
              className={clsx('inline-flex items-center gap-1 rounded-full px-3 py-1 text-sm font-semibold border cursor-pointer transition-colors',
                filter === f.key ? 'bg-pri text-white border-pri' : 'bg-panel text-mut border-line hover:text-ink')}>
              {f.label}
              <span className={clsx('tabular text-xs rounded-full px-1.5', filter === f.key ? 'bg-white/20' : 'bg-bg')}>{f.count}</span>
            </button>
          ))}
        </div>
        {conversations.isLoading ? <Spinner /> : list.length === 0 ? (
          <EmptyState>{t('whatsapp.noConversations')}</EmptyState>
        ) : (
          <ul className="max-h-[70vh] overflow-y-auto divide-y divide-line">
            {list.map((c) => (
              <li key={c.id}>
                <button type="button" onClick={() => select(c)}
                  className={clsx('w-full text-start px-3 py-2.5 cursor-pointer transition-colors hover:bg-bg', c.id === selectedId && 'bg-pri-soft/60')}>
                  <div className="flex items-center gap-2">
                    <span className={clsx('truncate', c.unread_count > 0 ? 'font-bold' : 'font-semibold')}>{c.patient?.full_name || c.phone}</span>
                    {c.unread_count > 0 && (
                      <span className="ms-auto flex-none min-w-5 h-5 px-1.5 grid place-items-center rounded-full bg-acc text-white text-xs font-bold tabular"
                        aria-label={`${c.unread_count} ${t('whatsapp.unread')}`}>{c.unread_count}</span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 mt-1 text-xs text-mut">
                    <span className="tabular truncate">{fmtDateTime(c.updated_at, tz, locale)}</span>
                    <Tag tone={stateTone(c.state)} className="ms-auto">{t(`whatsapp.state.${c.state}`)}</Tag>
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Thread */}
      <section className={clsx('card min-h-[60vh] flex flex-col', !selected && 'hidden lg:flex')}>
        {selected ? (
          <Thread key={selected.id} conversation={selected} onBack={() => setSelectedId(null)} canOperate={canOperate} />
        ) : (
          <EmptyState>{t('whatsapp.selectConversation')}</EmptyState>
        )}
      </section>
    </div>
  )
}

function Thread({ conversation, onBack, canOperate }: { conversation: ConversationRow; onBack: () => void; canOperate: boolean }) {
  const { t } = useTranslation()
  const { clinicId, tz, locale } = useClinic()
  const { toast } = useToast()
  const messages = useMessages(conversation.id)
  const send = useSendMessage(clinicId)
  const resolve = useResolveConversation(clinicId)
  const [body, setBody] = useState('')
  const scrollRef = useRef<HTMLDivElement>(null)

  const count = messages.data?.length ?? 0
  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [count, conversation.id])

  const doSend = () => {
    const text = body.trim()
    if (!text || send.isPending) return
    send.mutate({ conversationId: conversation.id, body: text }, {
      onSuccess: () => { setBody(''); toast(t('whatsapp.sent')) },
      onError: (e) => toast(rpcErrorText(e, t), 'error'),
    })
  }
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); doSend() }
  }
  const doResolve = () => resolve.mutate(conversation.id, {
    onSuccess: () => toast(t('whatsapp.resolved')),
    onError: (e) => toast(rpcErrorText(e, t), 'error'),
  })

  return (
    <>
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-3 border-b border-line">
        <button type="button" onClick={onBack} className="lg:hidden size-9 grid place-items-center rounded-lg text-mut hover:bg-bg cursor-pointer" aria-label={t('whatsapp.backToList')}>
          <ArrowRight className="size-5 rtl:rotate-0 ltr:rotate-180" />
        </button>
        <div className="min-w-0">
          <div className="font-semibold truncate">{conversation.patient?.full_name || conversation.phone}</div>
          <div className="text-xs text-mut tabular" dir="ltr">{conversation.phone}</div>
        </div>
        <Tag tone={stateTone(conversation.state)}>{t(`whatsapp.state.${conversation.state}`)}</Tag>
        {conversation.appointment_id && (
          <Link to="/appointments" className="inline-flex items-center gap-1 text-sm text-pri hover:underline" title={conversation.appointment_id}>
            <CalendarDays className="size-4" /> {t('whatsapp.linkedAppointment')}
            <span className="text-xs text-mut tabular" dir="ltr">#{conversation.appointment_id.slice(0, 8)}</span>
          </Link>
        )}
        {canOperate && conversation.state !== 'idle' && (
          <Button size="sm" variant="ok" className="ms-auto" onClick={doResolve} loading={resolve.isPending}>
            <Check className="size-4" /> {t('whatsapp.resolve')}
          </Button>
        )}
      </header>
      {conversation.escalation_reason && conversation.state === 'escalated' && (
        <div className="px-4 py-2 text-sm bg-acc-soft text-acc border-b border-line">{conversation.escalation_reason}</div>
      )}

      <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 bg-bg/60 max-h-[60vh]">
        {messages.isLoading ? <Spinner /> : count === 0 ? (
          <EmptyState>{t('whatsapp.noMessages')}</EmptyState>
        ) : (
          <div className="flex flex-col gap-2">
            {messages.data!.map((m) => <Bubble key={m.id} m={m} tz={tz} locale={locale} />)}
          </div>
        )}
      </div>

      {canOperate && (
        <footer className="p-3 border-t border-line flex gap-2 items-end">
          <Textarea value={body} onChange={(e) => setBody(e.target.value)} onKeyDown={onKey} rows={2}
            placeholder={t('whatsapp.reply')} className="min-h-11 max-h-40 resize-y" aria-label={t('whatsapp.reply')} title={t('whatsapp.sendHint')} />
          <Button variant="primary" onClick={doSend} disabled={!body.trim()} loading={send.isPending} aria-label={t('whatsapp.send')}>
            <Send className="size-4 rtl:-scale-x-100" /> <span className="hidden sm:inline">{t('whatsapp.send')}</span>
          </Button>
        </footer>
      )}
    </>
  )
}

export function Bubble({ m, tz, locale, flip = false }: { m: WaMessage; tz: string; locale: 'ar' | 'en'; flip?: boolean }) {
  const { t } = useTranslation()
  const out = m.direction === 'outbound'
  // In the inbox, clinic (outbound) messages sit on the end side; in the patient-phone view it is the other way round.
  const atEnd = flip ? !out : out
  return (
    <div className={clsx('max-w-[85%] sm:max-w-[75%] rounded-2xl px-3 py-2 text-[15px] shadow-sm',
      atEnd ? 'self-end rounded-ee-md' : 'self-start rounded-es-md',
      out ? 'bg-pri-soft' : 'bg-panel border border-line')}>
      <div className="whitespace-pre-wrap break-words">{m.body}</div>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-1 text-[11px] text-mut">
        <span className="tabular">{fmtTime(m.created_at, tz, locale)}</span>
        <span>· {t(`whatsapp.kind.${m.kind}`, { defaultValue: m.kind })}</span>
        {out && (
          <span className={clsx('ms-auto', m.status === 'failed' && 'text-acc font-semibold')}>
            {t(`whatsapp.msgStatus.${m.status}`)}{m.status === 'failed' && m.error ? ` — ${m.error}` : ''}
          </span>
        )}
      </div>
    </div>
  )
}
