/**
 * WhatsApp conversation engine.
 *
 * Deterministic first (keyword rules), AI second (intent classification only),
 * escalation last. The engine never touches the database directly: every
 * business operation goes through the EngineAdapter, whose SQL functions
 * re-validate ownership, status, working hours and slot availability.
 */
import type {
  AiClassifier, AppointmentSummary, Classification, ClinicContext, ConversationRecord, EngineAdapter, EngineResult, Locale, PatientRef,
} from './types.ts'
import { classifyByRules } from './intents.ts'
import { addDaysLocal, localDate, localHour, renderOptions, t, appointmentParams } from './templates.ts'

const STALE_HOURS = 48

export interface HandleInboundInput {
  ctx: ClinicContext
  conversation: ConversationRecord
  text: string
  nowISO: string
  ai?: AiClassifier | null
}

export async function handleInbound(db: EngineAdapter, input: HandleInboundInput): Promise<EngineResult> {
  const { ctx, text, nowISO } = input
  let conv = input.conversation
  const replies: string[] = []
  const say = async (body: string, kind: 'reply' | 'escalation' = 'reply', appointmentId?: string | null) => {
    replies.push(body)
    await db.enqueueOutbound(ctx.clinicId, conv.id, body, kind, appointmentId ?? conv.appointmentId)
  }
  const setState = async (patch: Parameters<EngineAdapter['saveConversation']>[1]) => {
    await db.saveConversation(conv.id, patch)
    conv = { ...conv, ...('state' in patch ? { state: patch.state! } : {}), ...('context' in patch ? { context: patch.context! } : {}), ...('appointmentId' in patch ? { appointmentId: patch.appointmentId ?? null } : {}) }
  }
  const escalate = async (reason: string, body: string) => {
    await setState({ state: 'escalated', escalationReason: reason })
    await say(body, 'escalation')
    return done('question', true)
  }
  const done = (intent: Classification['intent'], escalated = false): EngineResult =>
    ({ state: conv.state, intent, replies, escalated, appointmentId: conv.appointmentId })

  // Stale multi-step flows restart from idle
  if (conv.state !== 'idle' && conv.state !== 'escalated' && hoursBetween(conv.updatedAt, nowISO) > STALE_HOURS) {
    await setState({ state: 'idle', context: {} })
  }

  // Identify the patient
  const patient: PatientRef | null = conv.patientId
    ? await findPatientById(db, ctx, conv)
    : await db.findPatientByPhone(ctx.clinicId, conv.phone)
  const locale: Locale = patient?.language ?? ctx.language
  if (!patient) {
    return escalate('unknown_patient', t(locale, 'unknown_patient', { clinic: ctx.name }))
  }
  if (!conv.patientId) await setState({ patientId: patient.id })

  // Target appointment: the one in context, else the next upcoming one
  const upcoming = await db.getUpcomingAppointments(ctx.clinicId, patient.id, nowISO)
  let appt: AppointmentSummary | null = null
  const ctxApptId = conv.context.appointment_id ?? conv.appointmentId
  if (ctxApptId) {
    const a = await db.getAppointment(ctxApptId)
    // never act on an appointment that is not this patient's, whatever the stored context says
    if (a && a.patientId === patient.id && isActive(a) && a.startsAt > nowISO) appt = a
  }
  if (!appt) appt = upcoming[0] ?? null
  const optionCount = conv.context.offered?.length ?? 0

  // Classify: rules, then AI for low confidence
  let cls = classifyByRules(text, conv.state, optionCount)
  if (cls.confidence === 'low' && input.ai && ctx.aiEnabled) {
    try {
      const aiCls = await input.ai({ text, language: locale, state: conv.state, optionCount, nowISO, timezone: ctx.timezone })
      await db.incrementUsage(ctx.clinicId, 'ai_classifications')
      if (aiCls && aiCls.intent !== 'unknown') cls = { ...aiCls, preferredPeriod: aiCls.preferredPeriod ?? cls.preferredPeriod }
    } catch { /* AI is optional; fall through to escalation */ }
  }

  // Medical content is never answered by the system
  if (cls.intent === 'medical_question') {
    return escalate('medical_question', t(locale, 'medical', { clinic: ctx.name }))
  }

  const params = (a: AppointmentSummary) => appointmentParams(ctx, a, locale, patient.fullName)

  // ---- State machine ------------------------------------------------------
  if (conv.state === 'awaiting_reschedule_choice') {
    if (cls.intent === 'choose_option') {
      const chosen = cls.option ? conv.context.offered?.[cls.option - 1] : undefined
      if (chosen && appt) {
        await setState({ state: 'awaiting_reschedule_confirm', context: { ...conv.context, chosen }, appointmentId: appt.id })
        await say(t(locale, 'confirm_reschedule', { ...params(appt), when: fmtWhen(chosen, ctx, locale) }), 'reply', appt.id)
        return done('choose_option')
      }
      await say(t(locale, 'invalid_option', { count: String(optionCount) }))
      return done('choose_option')
    }
    if (cls.intent === 'cancel' && appt) return cancelFlow()
    if (cls.intent === 'reschedule' && appt) return offerSlots(appt, cls)
    if (cls.intent === 'confirm' || cls.intent === 'yes') {
      // "yes" without a number: ask again
      await say(t(locale, 'invalid_option', { count: String(optionCount) }))
      return done(cls.intent)
    }
    if (cls.intent === 'unknown' || cls.intent === 'question') {
      return escalate('unclear_during_reschedule', t(locale, 'escalated', { clinic: ctx.name, note: ctx.escalationNote ?? '' }))
    }
    await say(t(locale, 'invalid_option', { count: String(optionCount) }))
    return done(cls.intent)
  }

  if (conv.state === 'awaiting_reschedule_confirm') {
    const chosen = conv.context.chosen
    if ((cls.intent === 'yes' || cls.intent === 'confirm') && chosen && appt) {
      const r = await db.rescheduleAppointment(appt.id, patient.id, chosen)
      if (r.ok) {
        await setState({ state: 'idle', context: {}, appointmentId: r.appointment.id })
        await say(t(locale, 'rescheduled', params(r.appointment)), 'reply', r.appointment.id)
        return done('yes')
      }
      if (r.code === 'slot_taken' || r.code === 'outside_working_hours') {
        await say(t(locale, 'slot_taken'))
        return offerSlots(appt, cls, true)
      }
      return escalate('reschedule_failed', t(locale, 'escalated', { clinic: ctx.name, note: ctx.escalationNote ?? '' }))
    }
    if (cls.intent === 'no' && appt) {
      await say(t(locale, 'pick_again'))
      return offerSlots(appt, cls, true)
    }
    if (cls.intent === 'cancel' && appt) return cancelFlow()
    if (cls.intent === 'reschedule' && appt) return offerSlots(appt, cls)
    return escalate('unclear_during_reschedule', t(locale, 'escalated', { clinic: ctx.name, note: ctx.escalationNote ?? '' }))
  }

  // idle / awaiting_confirmation / escalated
  switch (cls.intent) {
    case 'confirm': case 'yes': {
      if (!appt) return escalate('no_appointment', t(locale, 'no_appointment', { clinic: ctx.name }))
      const a = await db.confirmAppointment(appt.id, patient.id)
      await setState({ state: 'idle', context: {}, appointmentId: a.id })
      await say(t(locale, 'confirmed', params(a)), 'reply', a.id)
      return done('confirm')
    }
    case 'cancel': case 'no': {
      if (!appt) return escalate('no_appointment', t(locale, 'no_appointment', { clinic: ctx.name }))
      return cancelFlow()
    }
    case 'reschedule': {
      if (!appt) return escalate('no_appointment', t(locale, 'no_appointment', { clinic: ctx.name }))
      return offerSlots(appt, cls)
    }
    case 'greeting': {
      const hint = appt ? t(locale, 'greeting_hint_has_appt', params(appt)) : t(locale, 'greeting_hint_none')
      await say(t(locale, 'greeting', { clinic: ctx.name, hint }))
      if (appt) await setState({ state: 'awaiting_confirmation', context: { appointment_id: appt.id }, appointmentId: appt.id })
      return done('greeting')
    }
    case 'thanks': {
      await say(t(locale, 'thanks'))
      return done('thanks')
    }
    default:
      return escalate(cls.intent === 'question' ? 'question_for_staff' : 'unclear', t(locale, 'escalated', { clinic: ctx.name, note: ctx.escalationNote ?? '' }))
  }

  // ---- flows ---------------------------------------------------------------
  async function cancelFlow(): Promise<EngineResult> {
    const a = await db.cancelAppointment(appt!.id, patient!.id, 'cancelled_by_patient_whatsapp')
    await setState({ state: 'idle', context: {}, appointmentId: a.id })
    await say(t(locale, 'cancelled', params(a)), 'reply', a.id)
    return done('cancel')
  }

  async function offerSlots(a: AppointmentSummary, c: Classification, continuation = false): Promise<EngineResult> {
    const slots = await findSlots(db, ctx, a, nowISO, c)
    if (!slots.length) {
      await setState({ state: 'escalated', context: {}, appointmentId: a.id, escalationReason: 'no_slots' })
      await say(t(locale, 'no_slots', params(a)), 'escalation', a.id)
      return done('reschedule', true)
    }
    const round = (conv.context.offer_round ?? 0) + 1
    await setState({ state: 'awaiting_reschedule_choice', context: { appointment_id: a.id, offered: slots, offer_round: round }, appointmentId: a.id })
    const body = continuation
      ? renderOptions(slots, ctx.timezone, locale)
      : t(locale, 'offer_slots', { ...params(a), options: renderOptions(slots, ctx.timezone, locale) })
    await say(body, 'reply', a.id)
    return done('reschedule')
  }
}

/** Pick up to ctx.maxOptions slots across the lookahead window, spread over days and honouring preferences. */
export async function findSlots(db: EngineAdapter, ctx: ClinicContext, a: AppointmentSummary, nowISO: string, c?: Classification): Promise<string[]> {
  const today = localDate(nowISO, ctx.timezone)
  const perDay: { day: string; slots: string[] }[] = []
  for (let i = 0; i < ctx.lookaheadDays; i++) {
    const day = addDaysLocal(today, i)
    if (c?.preferredDay && c.preferredDay !== day) continue
    let slots = await db.getAvailableSlots(a.doctorId, day, a.durationMinutes, a.id)
    slots = slots.filter((s) => s > nowISO && s !== a.startsAt)
    if (c?.preferredPeriod) slots = slots.filter((s) => matchesPeriod(localHour(s, ctx.timezone), c.preferredPeriod!))
    if (slots.length) perDay.push({ day, slots })
    if (perDay.reduce((n, d) => n + d.slots.length, 0) >= ctx.maxOptions * 3 && perDay.length >= 2) break
  }
  // Relax preferences progressively: specific day → period → anything
  if (!perDay.length && c?.preferredDay) return findSlots(db, ctx, a, nowISO, { ...c, preferredDay: null })
  if (!perDay.length && c?.preferredPeriod) return findSlots(db, ctx, a, nowISO, { ...c, preferredPeriod: null })
  // Round-robin across days so the patient sees different days, earliest first
  const out: string[] = []
  const idx = perDay.map(() => 0)
  while (out.length < ctx.maxOptions) {
    let progressed = false
    for (let d = 0; d < perDay.length && out.length < ctx.maxOptions; d++) {
      const s = perDay[d].slots[idx[d]]
      if (s) { out.push(s); idx[d]++; progressed = true }
    }
    if (!progressed) break
  }
  return out.sort()
}

function matchesPeriod(h: number, p: 'morning' | 'afternoon' | 'evening') {
  return p === 'morning' ? h < 12 : p === 'afternoon' ? h >= 12 && h < 17 : h >= 17
}
function isActive(a: AppointmentSummary) {
  return a.status === 'scheduled' || a.status === 'pending_confirmation' || a.status === 'confirmed'
}
function hoursBetween(a: string, b: string) {
  return Math.abs(new Date(b).getTime() - new Date(a).getTime()) / 36e5
}
function fmtWhen(iso: string, ctx: ClinicContext, locale: Locale) {
  return appointmentParams(ctx, { startsAt: iso } as AppointmentSummary, locale).when
}
async function findPatientById(db: EngineAdapter, ctx: ClinicContext, conv: ConversationRecord) {
  // adapter exposes lookup by phone only; patientId was set from the same phone
  return db.findPatientByPhone(ctx.clinicId, conv.phone)
}
