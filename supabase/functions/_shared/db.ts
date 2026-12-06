/**
 * Supabase-backed implementation of the engine adapter + worker helpers.
 * Uses the service role but ALWAYS scopes by clinic_id and goes through the
 * validated SQL functions for every business mutation.
 */
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'
import type { AppointmentSummary, ClinicContext, ConversationRecord, EngineAdapter, PatientRef, RescheduleResult } from './types.ts'
import { makeProvider, type ProviderConfig } from './providers.ts'
import { renderReminder } from './templates.ts'
import { env } from './http.ts'

// deno-lint-ignore no-explicit-any
type Db = SupabaseClient<any, 'public', any>

export function serviceClient(): Db {
  return createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } })
}
export function userClient(authHeader: string): Db {
  return createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), {
    auth: { persistSession: false }, global: { headers: { Authorization: authHeader } },
  })
}

function minutes(a: string, b: string) { return Math.round((new Date(b).getTime() - new Date(a).getTime()) / 60000) }

// deno-lint-ignore no-explicit-any
function toSummary(r: any): AppointmentSummary {
  return {
    id: r.id, clinicId: r.clinic_id, patientId: r.patient_id, doctorId: r.doctor_id,
    doctorName: r.doctor?.full_name ?? r.doctor_name ?? '', startsAt: new Date(r.starts_at).toISOString(), endsAt: new Date(r.ends_at).toISOString(),
    status: r.status, durationMinutes: minutes(r.starts_at, r.ends_at),
  }
}

const APPT_SELECT = 'id, clinic_id, patient_id, doctor_id, starts_at, ends_at, status, doctor:doctors(full_name)'

export class SupabaseAdapter implements EngineAdapter {
  constructor(private readonly db: Db) {}

  async findPatientByPhone(clinicId: string, phone: string): Promise<PatientRef | null> {
    const { data } = await this.db.from('patients').select('id, full_name, phone, preferred_language').eq('clinic_id', clinicId).eq('phone', phone).maybeSingle()
    return data ? { id: data.id, fullName: data.full_name, phone: data.phone, language: data.preferred_language } : null
  }
  async getUpcomingAppointments(clinicId: string, patientId: string, nowISO: string): Promise<AppointmentSummary[]> {
    const { data, error } = await this.db.from('appointments').select(APPT_SELECT)
      .eq('clinic_id', clinicId).eq('patient_id', patientId)
      .in('status', ['scheduled', 'pending_confirmation', 'confirmed']).gt('starts_at', nowISO).order('starts_at').limit(5)
    if (error) throw error
    return (data ?? []).map(toSummary)
  }
  async getAppointment(id: string): Promise<AppointmentSummary | null> {
    const { data } = await this.db.from('appointments').select(APPT_SELECT).eq('id', id).maybeSingle()
    return data ? toSummary(data) : null
  }
  private async withDoctor(a: Record<string, unknown>): Promise<AppointmentSummary> {
    const s = toSummary(a)
    if (!s.doctorName) {
      const { data } = await this.db.from('doctors').select('full_name').eq('id', s.doctorId).single()
      s.doctorName = data?.full_name ?? ''
    }
    return s
  }
  async confirmAppointment(id: string, patientId: string) {
    const { data, error } = await this.db.rpc('patient_confirm_appointment', { p_appointment_id: id, p_patient_id: patientId })
    if (error) throw error
    return this.withDoctor(data)
  }
  async cancelAppointment(id: string, patientId: string, reason: string) {
    const { data, error } = await this.db.rpc('patient_cancel_appointment', { p_appointment_id: id, p_patient_id: patientId, p_reason: reason })
    if (error) throw error
    return this.withDoctor(data)
  }
  async rescheduleAppointment(id: string, patientId: string, startsAtISO: string): Promise<RescheduleResult> {
    const { data, error } = await this.db.rpc('patient_reschedule_appointment', { p_appointment_id: id, p_patient_id: patientId, p_starts_at: startsAtISO })
    if (error) {
      const m = error.message ?? ''
      const code = m.startsWith('slot_taken') ? 'slot_taken' : m.startsWith('outside_working_hours') ? 'outside_working_hours' : m.includes('not_active') ? 'not_active' : 'error'
      return { ok: false, code, message: m }
    }
    return { ok: true, appointment: await this.withDoctor(data) }
  }
  async getAvailableSlots(doctorId: string, localDate: string, durationMinutes: number, excludeAppointmentId: string): Promise<string[]> {
    const { data, error } = await this.db.rpc('get_available_slots', {
      p_doctor_id: doctorId, p_date: localDate, p_duration_minutes: durationMinutes,
      p_exclude_appointment_id: excludeAppointmentId, p_respect_lead_time: true,
    })
    if (error) throw error
    return (data ?? []).map((r: { slot_start: string }) => new Date(r.slot_start).toISOString())
  }
  async saveConversation(id: string, patch: Parameters<EngineAdapter['saveConversation']>[1]) {
    const row: Record<string, unknown> = {}
    if (patch.state !== undefined) row.state = patch.state
    if (patch.context !== undefined) row.context = patch.context
    if (patch.appointmentId !== undefined) row.appointment_id = patch.appointmentId
    if (patch.patientId !== undefined) row.patient_id = patch.patientId
    if (patch.escalationReason !== undefined) { row.escalation_reason = patch.escalationReason; row.escalated_at = new Date().toISOString() }
    if (patch.state === 'idle') row.resolved_at = new Date().toISOString()
    const { error } = await this.db.from('whatsapp_conversations').update(row).eq('id', id)
    if (error) throw error
  }
  async enqueueOutbound(clinicId: string, conversationId: string, body: string, kind: string, appointmentId?: string | null) {
    const { error } = await this.db.rpc('app_enqueue_outbound', { p_clinic_id: clinicId, p_conversation_id: conversationId, p_body: body, p_kind: kind, p_appointment_id: appointmentId ?? null })
    if (error) throw error
  }
  async incrementUsage(clinicId: string, metric: string) {
    await this.db.rpc('app_increment_usage', { p_clinic_id: clinicId, p_metric: metric })
  }
}

// ---------------------------------------------------------------------------
// Context loading
// ---------------------------------------------------------------------------
export async function loadClinicContext(db: Db, clinicId: string): Promise<ClinicContext | null> {
  const [{ data: c, error: ce }, { data: s, error: se }] = await Promise.all([
    db.from('clinics').select('id, name, name_ar, timezone, default_locale, plan_code, plans(features)').eq('id', clinicId).maybeSingle(),
    db.from('clinic_settings').select('*').eq('clinic_id', clinicId).maybeSingle(),
  ])
  // A query failure must surface as an error, not look like "clinic does not exist".
  if (ce) throw new Error(`clinics query failed: ${ce.message}`)
  if (se) throw new Error(`clinic_settings query failed: ${se.message}`)
  if (!c) return null
  const lang = (s?.whatsapp_language ?? c.default_locale ?? 'ar') as 'ar' | 'en'
  // deno-lint-ignore no-explicit-any
  const features = (c as any).plans?.features ?? {}
  return {
    clinicId, name: (lang === 'ar' ? c.name_ar : null) || c.name, timezone: c.timezone, language: lang,
    lookaheadDays: s?.reschedule_lookahead_days ?? 7, maxOptions: s?.max_reschedule_options ?? 4,
    escalationNote: s?.escalation_note ?? null, aiEnabled: features.ai_replies === true,
  }
}

export async function loadProviderConfig(db: Db, clinicId: string): Promise<ProviderConfig | null> {
  const [{ data: cfg, error: ce }, { data: sec, error: se }] = await Promise.all([
    db.from('clinic_whatsapp_configs').select('*').eq('clinic_id', clinicId).maybeSingle(),
    db.from('clinic_whatsapp_secrets').select('access_token').eq('clinic_id', clinicId).maybeSingle(),
  ])
  if (ce) throw new Error(`clinic_whatsapp_configs query failed: ${ce.message}`)
  if (se) throw new Error(`clinic_whatsapp_secrets query failed: ${se.message}`)
  if (!cfg || !cfg.is_active) return null
  return {
    provider: cfg.provider, phoneNumberId: cfg.phone_number_id, accessToken: sec?.access_token ?? null,
    apiVersion: Deno.env.get('WHATSAPP_API_VERSION') ?? 'v21.0',
    reminderTemplateName: cfg.reminder_template_name, reminderTemplateLanguage: cfg.reminder_template_language,
  }
}

// deno-lint-ignore no-explicit-any
export function toConversation(r: any): ConversationRecord {
  return { id: r.id, clinicId: r.clinic_id, phone: r.phone, patientId: r.patient_id, state: r.state, context: r.context ?? {}, appointmentId: r.appointment_id, updatedAt: r.updated_at }
}

// ---------------------------------------------------------------------------
// Worker: drain the outbound queue
// ---------------------------------------------------------------------------
export interface DrainResult { processed: number; sent: number; failed: number; errors: string[] }

export async function drainOutboundQueue(db: Db, opts: { clinicId?: string | null; limit?: number } = {}): Promise<DrainResult> {
  const result: DrainResult = { processed: 0, sent: 0, failed: 0, errors: [] }
  const { data: jobs, error } = await db.rpc('claim_outbound_jobs', { p_limit: opts.limit ?? 20, p_clinic_id: opts.clinicId ?? null })
  if (error) throw error
  // Marks a job failed and records why; a failing fail_outbound_job call is itself reported so jobs never get stuck silently.
  const fail = async (jobId: string, reason: string, retryable: boolean) => {
    const { error: e } = await db.rpc('fail_outbound_job', { p_job_id: jobId, p_error: reason, p_retryable: retryable })
    result.failed++
    result.errors.push(e ? `${reason} (fail_outbound_job: ${e.message})` : reason)
  }
  const ctxCache = new Map<string, { ctx: ClinicContext | null; provider: ProviderConfig | null }>()

  for (const job of jobs ?? []) {
    result.processed++
    try {
      let entry = ctxCache.get(job.clinic_id)
      if (!entry) {
        entry = { ctx: await loadClinicContext(db, job.clinic_id), provider: await loadProviderConfig(db, job.clinic_id) }
        ctxCache.set(job.clinic_id, entry)
      }
      if (!entry.ctx || !entry.provider) {
        await fail(job.id, entry.ctx ? 'whatsapp_not_configured' : 'clinic_not_found', false)
        continue
      }
      const { data: msg } = await db.from('whatsapp_messages').select('*, conversation:whatsapp_conversations(id, phone, patient_id, state)').eq('id', job.message_id).single()
      if (!msg) { await fail(job.id, 'message missing', false); continue }

      let body: string = msg.body
      let templateParams: string[] | null = null
      if (msg.kind === 'reminder' && msg.appointment_id) {
        const { data: a } = await db.from('appointments').select(APPT_SELECT + ', patient:patients(full_name, preferred_language)').eq('id', msg.appointment_id).single()
        if (!a || !['scheduled', 'pending_confirmation', 'confirmed'].includes(a.status) || new Date(a.starts_at) < new Date()) {
          await fail(job.id, 'appointment no longer active', false)
          continue
        }
        const summary = toSummary(a)
        // deno-lint-ignore no-explicit-any
        const patient = (a as any).patient
        const locale = (patient?.preferred_language ?? entry.ctx.language) as 'ar' | 'en'
        body = renderReminder(entry.ctx, summary, patient?.full_name ?? '', locale)
        templateParams = [patient?.full_name ?? '', summary.doctorName, body.split('\n')[2]?.replace(/^📅\s*/, '') ?? '']
        // Reminder puts the conversation into "awaiting confirmation" and the appointment into pending state
        await db.from('whatsapp_conversations').update({ state: 'awaiting_confirmation', context: { appointment_id: a.id }, appointment_id: a.id }).eq('id', msg.conversation_id)
        if (a.status === 'scheduled') await db.rpc('set_appointment_status', { p_appointment_id: a.id, p_status: 'pending_confirmation' })
      }

      const provider = makeProvider(entry.provider, (m) => console.log(m))
      const to: string = msg.conversation?.phone
      const useTemplate = msg.kind === 'reminder' && entry.provider.provider === 'cloud_api' && entry.provider.reminderTemplateName && templateParams
      const sent = useTemplate
        ? await provider.sendTemplate(to, entry.provider.reminderTemplateName!, entry.provider.reminderTemplateLanguage ?? 'ar', templateParams!)
        : await provider.sendText(to, body)

      if (sent.ok) {
        await db.rpc('complete_outbound_job', { p_job_id: job.id, p_provider_message_id: sent.providerMessageId, p_body: body })
        if (sent.status === 'delivered') {
          await db.from('whatsapp_messages').update({ status: 'delivered', status_updated_at: new Date().toISOString() }).eq('id', job.message_id)
        }
        result.sent++
      } else {
        await fail(job.id, sent.error, sent.retryable)
      }
    } catch (e) {
      const m = (e as Error).message ?? String(e)
      await fail(job.id, m, true).catch(() => { result.failed++; result.errors.push(m) })
    }
  }
  return result
}
