/** In-memory EngineAdapter for unit tests. Mirrors the SQL rules the real adapter relies on. */
import type { AppointmentSummary, ClinicContext, ConversationRecord, EngineAdapter, PatientRef, RescheduleResult } from '../supabase/functions/_shared/types.ts'

export const TZ = 'Africa/Cairo'
export const CLINIC = 'clinic-a'

export const ctx: ClinicContext = {
  clinicId: CLINIC, name: 'عيادة النيل', timezone: TZ, language: 'ar', lookaheadDays: 7, maxOptions: 4, escalationNote: null, aiEnabled: false,
}

export function cairo(dateISO: string, hhmm: string): string {
  // Africa/Cairo is UTC+2 in December (no DST in winter)
  return new Date(`${dateISO}T${hhmm}:00+02:00`).toISOString()
}

export class FakeAdapter implements EngineAdapter {
  patients: PatientRef[] = []
  appointments: AppointmentSummary[] = []
  conversation: ConversationRecord
  outbound: { body: string; kind: string; appointmentId: string | null | undefined }[] = []
  usage: string[] = []
  /** doctorId → localDate → working window [startHHmm, endHHmm] */
  hours: Record<string, [string, string]> = {}
  stepMinutes = 15
  leadMinutes = 60
  now: string

  constructor(conversation: ConversationRecord, now: string) { this.conversation = conversation; this.now = now }

  async findPatientByPhone(clinicId: string, phone: string) {
    return this.patients.find((p) => p.phone === phone && clinicId === CLINIC) ?? null
  }
  async getUpcomingAppointments(_c: string, patientId: string, nowISO: string) {
    return this.appointments.filter((a) => a.patientId === patientId && a.startsAt > nowISO && ['scheduled', 'pending_confirmation', 'confirmed'].includes(a.status)).sort((a, b) => a.startsAt.localeCompare(b.startsAt))
  }
  async getAppointment(id: string) { return this.appointments.find((a) => a.id === id) ?? null }
  async confirmAppointment(id: string, patientId: string) {
    const a = this.must(id, patientId); a.status = 'confirmed'; return { ...a }
  }
  async cancelAppointment(id: string, patientId: string) {
    const a = this.must(id, patientId); a.status = 'cancelled'; return { ...a }
  }
  async rescheduleAppointment(id: string, patientId: string, startsAtISO: string): Promise<RescheduleResult> {
    const a = this.must(id, patientId)
    const end = new Date(new Date(startsAtISO).getTime() + a.durationMinutes * 60000).toISOString()
    const clash = this.appointments.some((o) => o.id !== id && o.doctorId === a.doctorId && ['scheduled', 'pending_confirmation', 'confirmed'].includes(o.status) && o.startsAt < end && o.endsAt > startsAtISO)
    if (clash) return { ok: false, code: 'slot_taken' }
    const slots = await this.getAvailableSlots(a.doctorId, startsAtISO.slice(0, 10), a.durationMinutes, id)
    if (!slots.includes(startsAtISO)) return { ok: false, code: 'outside_working_hours' }
    a.startsAt = startsAtISO; a.endsAt = end; a.status = 'confirmed'
    return { ok: true, appointment: { ...a } }
  }
  async getAvailableSlots(doctorId: string, localDate: string, durationMinutes: number, excludeAppointmentId: string) {
    const w = this.hours[`${doctorId}:${localDate}`]
    if (!w) return []
    const out: string[] = []
    const [sh, sm] = w[0].split(':').map(Number); const [eh, em] = w[1].split(':').map(Number)
    const notBefore = new Date(this.now).getTime() + this.leadMinutes * 60000
    for (let m = sh * 60 + sm; m + durationMinutes <= eh * 60 + em; m += this.stepMinutes) {
      const start = cairo(localDate, `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`)
      const end = new Date(new Date(start).getTime() + durationMinutes * 60000).toISOString()
      if (new Date(start).getTime() < notBefore) continue
      const clash = this.appointments.some((o) => o.id !== excludeAppointmentId && o.doctorId === doctorId && ['scheduled', 'pending_confirmation', 'confirmed'].includes(o.status) && o.startsAt < end && o.endsAt > start)
      if (!clash) out.push(start)
    }
    return out
  }
  async saveConversation(_id: string, patch: Parameters<EngineAdapter['saveConversation']>[1]) {
    if (patch.state !== undefined) this.conversation.state = patch.state
    if (patch.context !== undefined) this.conversation.context = patch.context
    if (patch.appointmentId !== undefined) this.conversation.appointmentId = patch.appointmentId
    if (patch.patientId !== undefined) this.conversation.patientId = patch.patientId
    this.conversation.updatedAt = this.now
  }
  async enqueueOutbound(_c: string, _conv: string, body: string, kind: string, appointmentId?: string | null) { this.outbound.push({ body, kind, appointmentId }) }
  async incrementUsage(_c: string, metric: string) { this.usage.push(metric) }

  private must(id: string, patientId: string) {
    const a = this.appointments.find((x) => x.id === id)
    if (!a) throw new Error('appointment not found')
    if (a.patientId !== patientId) throw new Error('forbidden: appointment does not belong to this patient')
    return a
  }
}

export function makeConversation(phone: string, now: string): ConversationRecord {
  return { id: 'conv-1', clinicId: CLINIC, phone, patientId: null, state: 'idle', context: {}, appointmentId: null, updatedAt: now }
}
