import { describe, it, expect, beforeEach } from 'vitest'
import { handleInbound } from '../supabase/functions/_shared/engine.ts'
import { classifyByRules } from '../supabase/functions/_shared/intents.ts'
import { normalize, toLatinDigits } from '../supabase/functions/_shared/normalize.ts'
import { renderReminder } from '../supabase/functions/_shared/templates.ts'
import { FakeAdapter, cairo, ctx, makeConversation } from './fakeAdapter.ts'
import type { AppointmentSummary } from '../supabase/functions/_shared/types.ts'

const NOW = cairo('2026-12-06', '11:00')       // Sunday 11:00 Cairo
const PHONE = '+201001234511'
const OTHER_PHONE = '+201001234599'

function appt(over: Partial<AppointmentSummary> = {}): AppointmentSummary {
  return {
    id: 'appt-1', clinicId: 'clinic-a', patientId: 'pat-1', doctorId: 'doc-1', doctorName: 'د. منى',
    startsAt: cairo('2026-12-07', '10:30'), endsAt: cairo('2026-12-07', '10:50'), status: 'scheduled', durationMinutes: 20, ...over,
  }
}

let db: FakeAdapter
beforeEach(() => {
  db = new FakeAdapter(makeConversation(PHONE, NOW), NOW)
  db.patients.push({ id: 'pat-1', fullName: 'هالة فؤاد', phone: PHONE, language: 'ar' })
  db.patients.push({ id: 'pat-2', fullName: 'Mark', phone: OTHER_PHONE, language: 'en' })
  db.appointments.push(appt())
  db.appointments.push(appt({ id: 'appt-2', patientId: 'pat-2', startsAt: cairo('2026-12-07', '10:00'), endsAt: cairo('2026-12-07', '10:20') }))
  for (const d of ['2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09']) db.hours[`doc-1:${d}`] = ['10:00', '14:00']
})

const run = (text: string) => handleInbound(db, { ctx, conversation: db.conversation, text, nowISO: NOW })

describe('normalisation & rules classifier', () => {
  it('converts Arabic-Indic digits and strips diacritics', () => {
    expect(toLatinDigits('٢')).toBe('2')
    expect(normalize('أَيْوَه')).toBe('ايوه')
  })
  it('classifies common Egyptian Arabic and English replies', () => {
    expect(classifyByRules('ايوه هاجي', 'awaiting_confirmation').intent).toBe('confirm')
    expect(classifyByRules('1', 'awaiting_confirmation').intent).toBe('confirm')
    expect(classifyByRules('الغاء', 'idle').intent).toBe('cancel')
    expect(classifyByRules('مش هقدر اجي عايز اغير الميعاد', 'idle').intent).toBe('reschedule')
    expect(classifyByRules('can we reschedule to another time?', 'idle').intent).toBe('reschedule')
    expect(classifyByRules('عندي حرارة والدوا مش نافع', 'idle').intent).toBe('medical_question')
    expect(classifyByRules('كام سعر الكشف؟', 'idle').intent).toBe('question')
    expect(classifyByRules('التاني', 'awaiting_reschedule_choice', 3)).toMatchObject({ intent: 'choose_option', option: 2 })
    expect(classifyByRules('بكرة الصبح لو ممكن', 'idle').preferredPeriod).toBe('morning')
  })
  it('returns low confidence for unclear text', () => {
    expect(classifyByRules('ههههه طيب', 'idle').confidence).toBe('low')
  })
})

describe('engine: confirmation & cancellation', () => {
  it('confirms the upcoming appointment on "1"', async () => {
    const r = await run('1')
    expect(r.intent).toBe('confirm')
    expect(db.appointments[0].status).toBe('confirmed')
    expect(db.conversation.state).toBe('idle')
    expect(db.outbound[0].body).toContain('تم تأكيد موعدك')
  })
  it('cancels on "الغاء" and frees the slot', async () => {
    const r = await run('عايز الغي الميعاد')
    expect(r.intent).toBe('cancel')
    expect(db.appointments[0].status).toBe('cancelled')
    const slots = await db.getAvailableSlots('doc-1', '2026-12-07', 20, 'none')
    expect(slots).toContain(cairo('2026-12-07', '10:30'))
  })
  it('uses the patient language for replies', async () => {
    db.conversation = makeConversation(OTHER_PHONE, NOW)
    await handleInbound(db, { ctx, conversation: db.conversation, text: 'yes', nowISO: NOW })
    expect(db.outbound[0].body).toMatch(/confirmed/)
  })
  it('a patient can never act on another patient\'s appointment', async () => {
    db.conversation = makeConversation(OTHER_PHONE, NOW)
    db.conversation.context = { appointment_id: 'appt-1' }    // tampered context
    await handleInbound(db, { ctx, conversation: db.conversation, text: 'yes', nowISO: NOW })
    expect(db.appointments[0].status).toBe('scheduled')          // untouched
    expect(db.appointments[1].status).toBe('confirmed')          // their own
  })
})

describe('engine: rescheduling', () => {
  it('offers alternatives, confirms the choice, then reschedules', async () => {
    let r = await run('3')
    expect(r.state).toBe('awaiting_reschedule_choice')
    const offered = db.conversation.context.offered!
    expect(offered.length).toBe(4)
    expect(offered).not.toContain(cairo('2026-12-07', '10:00'))   // taken by other patient
    expect(offered).not.toContain(cairo('2026-12-07', '10:30'))   // their current slot
    expect(offered.every((s) => s > NOW)).toBe(true)
    expect(db.outbound.at(-1)!.body).toMatch(/1\)/)

    r = await run('٢')
    expect(r.state).toBe('awaiting_reschedule_confirm')
    expect(db.conversation.context.chosen).toBe(offered[1])

    r = await run('نعم')
    expect(r.state).toBe('idle')
    expect(db.appointments[0].startsAt).toBe(offered[1])
    expect(db.appointments[0].status).toBe('confirmed')
    expect(db.outbound.at(-1)!.body).toContain('تم تغيير موعدك')
  })
  it('re-offers when the chosen slot was taken meanwhile', async () => {
    await run('3')
    const chosen = db.conversation.context.offered![0]
    await run('1')
    // someone books the chosen slot
    db.appointments.push(appt({ id: 'appt-3', patientId: 'pat-2', startsAt: chosen, endsAt: new Date(new Date(chosen).getTime() + 20 * 60000).toISOString() }))
    const r = await run('نعم')
    expect(r.state).toBe('awaiting_reschedule_choice')
    expect(db.outbound.at(-2)!.body).toMatch(/اتحجز للتو/)
    expect(db.conversation.context.offered).not.toContain(chosen)
    expect(db.appointments[0].startsAt).toBe(cairo('2026-12-07', '10:30'))  // unchanged
  })
  it('"no" at confirmation re-offers options', async () => {
    await run('3'); await run('1')
    const r = await run('لا')
    expect(r.state).toBe('awaiting_reschedule_choice')
  })
  it('respects a preferred period when offering', async () => {
    db.hours['doc-1:2026-12-07'] = ['10:00', '20:00']
    await run('عايز اغير الميعاد لبكرة بليل')
    const offered = db.conversation.context.offered!
    expect(offered.length).toBeGreaterThan(0)
    for (const s of offered) expect(new Date(s).getUTCHours() + 2).toBeGreaterThanOrEqual(17)
  })
  it('escalates when no slots exist', async () => {
    db.hours = {}
    const r = await run('3')
    expect(r.escalated).toBe(true)
    expect(db.conversation.state).toBe('escalated')
  })
  it('invalid option asks again', async () => {
    await run('3')
    const r = await run('9')
    expect(r.state).toBe('awaiting_reschedule_choice')
    expect(db.outbound.at(-1)!.body).toMatch(/من 1 إلى 4/)
  })
})

describe('engine: escalation & safety', () => {
  it('never answers medical questions', async () => {
    const r = await run('عندي سكر وضغط ممكن اخد الدوا قبل الكشف؟')
    expect(r.escalated).toBe(true)
    expect(db.appointments[0].status).toBe('scheduled')
    expect(db.outbound[0].kind).toBe('escalation')
    expect(db.outbound[0].body).toMatch(/الأسئلة الطبية/)
  })
  it('escalates unknown numbers without touching data', async () => {
    db.conversation = makeConversation('+201000000000', NOW)
    const r = await handleInbound(db, { ctx, conversation: db.conversation, text: '1', nowISO: NOW })
    expect(r.escalated).toBe(true)
    expect(db.appointments.every((a) => a.status === 'scheduled')).toBe(true)
  })
  it('escalates unclear messages when AI is unavailable', async () => {
    const r = await run('ههههه طيب')
    expect(r.escalated).toBe(true)
    expect(db.conversation.state).toBe('escalated')
  })
  it('uses the AI classifier only for low-confidence text and validates its result', async () => {
    const ai = async () => ({ intent: 'confirm' as const, confidence: 'high' as const, source: 'ai' as const })
    const r = await handleInbound(db, { ctx: { ...ctx, aiEnabled: true }, conversation: db.conversation, text: 'ماشي يا دكتور هبقى موجود بإذن الله', nowISO: NOW, ai })
    expect(r.intent).toBe('confirm')
    expect(db.usage).toContain('ai_classifications')
    expect(db.appointments[0].status).toBe('confirmed')
  })
  it('greeting with an upcoming appointment explains the options', async () => {
    const r = await run('السلام عليكم')
    expect(r.intent).toBe('greeting')
    expect(db.outbound[0].body).toMatch(/للتأكيد اكتب 1/)
    expect(db.conversation.state).toBe('awaiting_confirmation')
  })
  it('stale multi-step state is reset', async () => {
    db.conversation.state = 'awaiting_reschedule_choice'
    db.conversation.context = { offered: [cairo('2026-12-07', '11:00')] }
    db.conversation.updatedAt = cairo('2026-12-01', '10:00')
    const r = await run('1')
    expect(r.intent).toBe('confirm')     // treated as "confirm", not option 1
    expect(db.appointments[0].status).toBe('confirmed')
  })
})

describe('templates', () => {
  it('renders the reminder in the clinic timezone with Latin digits', () => {
    const body = renderReminder(ctx, appt(), 'هالة', 'ar')
    expect(body).toContain('10:30')
    expect(body).toContain('الاثنين')
    expect(body).toMatch(/اكتب 1/)
    const en = renderReminder(ctx, appt({ status: 'confirmed' }), 'Hala', 'en')
    expect(en).toMatch(/confirmed appointment/)
  })
})
