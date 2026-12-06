import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Bell, Play, RotateCcw, Send, Smartphone } from 'lucide-react'
import clsx from 'clsx'
import { useClinic } from '@/features/auth/ClinicProvider'
import { useAppointments, useConversations, useMessages, useWaConfig } from '@/lib/queries'
import { runWorker, simulateInbound, simulateReminder } from '@/lib/functions'
import { fmtDateTime } from '@/lib/time'
import type { AppointmentWithRefs } from '@/lib/types'
import { Button } from '@/components/ui/Button'
import { Card, CardHeader, EmptyState, Spinner } from '@/components/ui/Card'
import { Field, Input, Select, Textarea } from '@/components/ui/Field'
import { StatusBadge, Tag } from '@/components/ui/StatusBadge'
import { useToast } from '@/components/ui/Toast'
import { Bubble } from './Inbox'
import { normPhone, rpcErrorText, stateTone, useAppointmentById, useInvalidateSimulation, useResetDemo } from './api'

type Busy = 'reminder' | 'inbound' | 'worker' | null
const DAY = 86_400_000

export function Simulator() {
  const { t } = useTranslation()
  const { clinic, clinicId, tz, locale, canOperate, canManage } = useClinic()
  const { toast } = useToast()
  const waConfig = useWaConfig(clinicId)
  const invalidate = useInvalidateSimulation(clinicId)
  const resetDemo = useResetDemo(clinicId)

  // Window is fixed at mount so the query key stays stable while polling
  const [range] = useState(() => {
    const now = Date.now()
    return { from: new Date(now).toISOString(), to: new Date(now + 14 * DAY).toISOString() }
  })
  const appointments = useAppointments(clinicId, range.from, range.to, { statuses: ['scheduled', 'pending_confirmation', 'confirmed'] })
  const conversations = useConversations(clinicId)

  const [apptId, setApptId] = useState('')
  const [phoneInput, setPhoneInput] = useState('')
  const [text, setText] = useState('')
  const [busy, setBusy] = useState<Busy>(null)

  const selectedAppt = useAppointmentById(apptId || null)
  const listAppt = appointments.data?.find((a) => a.id === apptId) ?? null
  const appt: AppointmentWithRefs | null = selectedAppt.data ?? listAppt
  const phone = appt?.patient?.phone ?? phoneInput
  const conversation = useMemo(() => {
    const n = normPhone(phone)
    if (!n) return null
    return conversations.data?.find((c) => normPhone(c.phone) === n) ?? null
  }, [conversations.data, phone])
  const messages = useMessages(conversation?.id ?? null)
  // When no appointment is picked, show the status of the one the conversation is about
  const convAppt = useAppointmentById(!apptId && conversation?.appointment_id ? conversation.appointment_id : null)
  const statusAppt = appt ?? convAppt.data ?? null

  const scrollRef = useRef<HTMLDivElement>(null)
  const msgCount = messages.data?.length ?? 0
  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [msgCount, busy, conversation?.id])

  if (waConfig.isLoading) return <Spinner />
  if (waConfig.data?.provider !== 'mock') {
    return <Card><EmptyState>{t('whatsapp.sim.phoneOnly')}</EmptyState></Card>
  }

  const run = async (kind: Busy, fn: () => Promise<unknown>, okText?: string) => {
    if (busy) return
    setBusy(kind)
    try {
      await fn()
      invalidate()
      if (okText) toast(okText)
    } catch (e) {
      toast(rpcErrorText(e, t), 'error')
    } finally {
      setBusy(null)
    }
  }

  const sendReminder = () => {
    if (!apptId) return
    run('reminder', () => simulateReminder(clinicId, apptId), t('whatsapp.sim.reminderSent'))
  }
  const sendInbound = (body: string) => {
    const msg = body.trim()
    if (!msg) return
    if (!phone.trim()) { toast(t('whatsapp.sim.needPhone'), 'error'); return }
    run('inbound', async () => { await simulateInbound(clinicId, phone.trim(), msg); setText('') }, t('whatsapp.sim.messageSent'))
  }
  const doRunWorker = () => run('worker', async () => {
    const r = await runWorker(clinicId)
    toast(t('whatsapp.sim.workerRan', { count: r.processed }))
  })
  const doReset = () => {
    if (!window.confirm(t('whatsapp.sim.resetConfirm'))) return
    resetDemo.mutate(undefined, {
      onSuccess: () => { setApptId(''); setPhoneInput(''); toast(t('whatsapp.sim.resetDone')) },
      onError: (e) => toast(rpcErrorText(e, t), 'error'),
    })
  }

  const apptLabel = (a: AppointmentWithRefs) => `${fmtDateTime(a.starts_at, tz, locale)} · ${a.patient?.full_name ?? '—'} · ${a.doctor?.full_name ?? '—'}`
  const quick = ['quickConfirm', 'quickCancel', 'quickReschedule', 'quickQuestion'] as const
  const typing = busy === 'reminder' || busy === 'inbound'
  const clinicName = locale === 'ar' ? (clinic?.name_ar || clinic?.name) : clinic?.name

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_420px] items-start">
      <div className="grid gap-4">
        <Card>
          <CardHeader title={t('whatsapp.sim.title')} />
          <p className="text-sm text-mut mb-4">{t('whatsapp.sim.hint')}</p>

          <div className="grid gap-3">
            <Field label={t('whatsapp.sim.pickAppointment')}>
              <Select value={apptId} onChange={(e) => setApptId(e.target.value)} disabled={!canOperate}>
                <option value="">{t('whatsapp.sim.noneSelected')}</option>
                {appt && !listAppt && <option value={appt.id}>{apptLabel(appt)}</option>}
                {appointments.data?.map((a) => <option key={a.id} value={a.id}>{apptLabel(a)}</option>)}
              </Select>
            </Field>
            {appointments.data?.length === 0 && <p className="text-xs text-mut -mt-1">{t('whatsapp.sim.noAppointments')}</p>}
            <div className="flex flex-wrap items-center gap-3">
              <Button variant="primary" onClick={sendReminder} disabled={!apptId || !canOperate} loading={busy === 'reminder'}>
                <Bell className="size-4" /> {t('whatsapp.sim.sendReminder')}
              </Button>
              {statusAppt && (
                <span className="inline-flex items-center gap-2 text-sm text-mut">
                  {t('whatsapp.sim.appointmentStatus')}: <StatusBadge status={statusAppt.status} />
                </span>
              )}
            </div>
          </div>
        </Card>

        <Card>
          <CardHeader title={t('whatsapp.sim.patientSays')} />
          <div className="grid gap-3">
            {!appt && (
              <Field label={t('whatsapp.sim.phone')} hint={t('whatsapp.sim.phoneHint')}>
                <Input dir="ltr" inputMode="tel" value={phoneInput} onChange={(e) => setPhoneInput(e.target.value)}
                  placeholder={t('whatsapp.sim.phonePlaceholder')} disabled={!canOperate} />
              </Field>
            )}
            {appt && (
              <div className="text-sm text-mut">{t('whatsapp.sim.phone')}: <span className="tabular text-ink" dir="ltr">{phone}</span></div>
            )}
            <div className="flex gap-2 items-end">
              <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} className="min-h-11"
                placeholder={t('whatsapp.sim.patientSays')} disabled={!canOperate}
                onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); sendInbound(text) } }} />
              <Button variant="primary" onClick={() => sendInbound(text)} disabled={!text.trim() || !canOperate} loading={busy === 'inbound'} aria-label={t('whatsapp.send')}>
                <Send className="size-4 rtl:-scale-x-100" /> <span className="hidden sm:inline">{t('whatsapp.send')}</span>
              </Button>
            </div>
            <div>
              <div className="text-xs text-mut font-medium mb-1.5">{t('whatsapp.sim.quick')}</div>
              <div className="flex flex-wrap gap-1.5">
                {quick.map((k) => (
                  <Button key={k} size="sm" onClick={() => sendInbound(t(`whatsapp.sim.${k}`))} disabled={!!busy || !canOperate}>
                    {t(`whatsapp.sim.${k}`)}
                  </Button>
                ))}
              </div>
            </div>
          </div>
        </Card>

        <Card>
          <CardHeader title={t('whatsapp.sim.controls')} />
          <div className="flex flex-wrap gap-2">
            <Button onClick={doRunWorker} loading={busy === 'worker'} disabled={!canOperate || (!!busy && busy !== 'worker')}>
              <Play className="size-4" /> {t('whatsapp.sim.runWorker')}
            </Button>
            {canManage && clinic?.is_demo && (
              <Button variant="danger" onClick={doReset} loading={resetDemo.isPending} disabled={!!busy}>
                <RotateCcw className="size-4" /> {t('whatsapp.sim.reset')}
              </Button>
            )}
          </div>
        </Card>
      </div>

      {/* Phone-styled live view */}
      <div className="lg:sticky lg:top-4">
        <div className="mx-auto w-full max-w-[380px] rounded-[2.2rem] border-[10px] border-ink bg-bg shadow-2xl overflow-hidden flex flex-col h-[640px]">
          <div className="bg-pri text-white px-4 py-3 flex items-center gap-2">
            <Smartphone className="size-5 opacity-80" />
            <div className="min-w-0">
              <div className="font-semibold truncate leading-tight">{clinicName}</div>
              <div className="text-[11px] opacity-80 tabular" dir="ltr">{waConfig.data?.display_phone_number ?? ''}</div>
            </div>
            {conversation && <Tag tone={stateTone(conversation.state)} className="ms-auto !bg-white/20 !text-white">{t(`whatsapp.state.${conversation.state}`)}</Tag>}
          </div>
          <div ref={scrollRef} className="flex-1 overflow-y-auto p-3 flex flex-col gap-2 bg-[#e5ddd5]/40">
            {!conversation ? (
              <EmptyState>{phone.trim() ? t('whatsapp.sim.noConversation') : t('whatsapp.sim.needPhone')}</EmptyState>
            ) : messages.isLoading ? <Spinner /> : (
              <>
                {messages.data?.map((m) => <Bubble key={m.id} m={m} tz={tz} locale={locale} flip />)}
                {typing && (
                  <div className="self-start rounded-2xl rounded-es-md bg-pri-soft px-3 py-2 text-sm text-mut inline-flex items-center gap-1.5">
                    <span className="inline-flex gap-0.5">
                      {[0, 1, 2].map((i) => <span key={i} className={clsx('size-1.5 rounded-full bg-mut animate-bounce')} style={{ animationDelay: `${i * 120}ms` }} />)}
                    </span>
                    {t('whatsapp.sim.typing')}
                  </div>
                )}
              </>
            )}
          </div>
          <div className="px-3 py-2 text-[11px] text-mut bg-panel border-t border-line flex justify-between">
            <span>{t('whatsapp.sim.clinicSide')}: {t('whatsapp.kind.reply')} / {t('whatsapp.kind.reminder')}</span>
            <span>{t('whatsapp.sim.patientSide')}: {t('whatsapp.kind.inbound')}</span>
          </div>
        </div>
      </div>
    </div>
  )
}
