/**
 * Conversation-engine domain types. Pure TypeScript, no Deno/Supabase imports,
 * so the engine can be unit-tested in Node with an in-memory adapter.
 */
export type Locale = 'ar' | 'en'

export type ConversationState =
  | 'idle' | 'awaiting_confirmation' | 'awaiting_reschedule_choice' | 'awaiting_reschedule_confirm' | 'escalated'

export type AppointmentStatus =
  | 'scheduled' | 'pending_confirmation' | 'confirmed' | 'cancelled' | 'completed' | 'no_show'

export interface ClinicContext {
  clinicId: string
  name: string
  timezone: string
  language: Locale
  lookaheadDays: number
  maxOptions: number
  escalationNote?: string | null
  aiEnabled: boolean
}

export interface PatientRef {
  id: string
  fullName: string
  phone: string
  language: Locale
}

export interface AppointmentSummary {
  id: string
  clinicId: string
  patientId: string
  doctorId: string
  doctorName: string
  startsAt: string       // ISO
  endsAt: string         // ISO
  status: AppointmentStatus
  durationMinutes: number
}

export interface ConversationRecord {
  id: string
  clinicId: string
  phone: string
  patientId: string | null
  state: ConversationState
  context: ConversationContext
  appointmentId: string | null
  updatedAt: string
}

export interface ConversationContext {
  appointment_id?: string
  offered?: string[]           // ISO starts offered for rescheduling
  chosen?: string              // ISO start the patient picked
  offer_round?: number
  [k: string]: unknown
}

export type Intent =
  | 'confirm' | 'cancel' | 'reschedule' | 'choose_option' | 'yes' | 'no'
  | 'greeting' | 'thanks' | 'medical_question' | 'question' | 'unknown'

export interface Classification {
  intent: Intent
  option?: number                  // for choose_option (1-based)
  preferredDay?: string | null     // yyyy-mm-dd (clinic local) extracted by AI
  preferredPeriod?: 'morning' | 'afternoon' | 'evening' | null
  confidence: 'high' | 'medium' | 'low'
  source: 'rules' | 'ai'
}

export type RescheduleResult =
  | { ok: true; appointment: AppointmentSummary }
  | { ok: false; code: 'slot_taken' | 'outside_working_hours' | 'not_active' | 'error'; message?: string }

/** Everything the engine needs from the database, expressed as intent-level operations. */
export interface EngineAdapter {
  findPatientByPhone(clinicId: string, phone: string): Promise<PatientRef | null>
  getUpcomingAppointments(clinicId: string, patientId: string, nowISO: string): Promise<AppointmentSummary[]>
  getAppointment(id: string): Promise<AppointmentSummary | null>
  confirmAppointment(id: string, patientId: string): Promise<AppointmentSummary>
  cancelAppointment(id: string, patientId: string, reason: string): Promise<AppointmentSummary>
  rescheduleAppointment(id: string, patientId: string, startsAtISO: string): Promise<RescheduleResult>
  /** Available slot starts (ISO) for one clinic-local date; respects lead time. */
  getAvailableSlots(doctorId: string, localDate: string, durationMinutes: number, excludeAppointmentId: string): Promise<string[]>
  saveConversation(id: string, patch: Partial<Pick<ConversationRecord, 'state' | 'context' | 'appointmentId' | 'patientId'>> & { escalationReason?: string | null }): Promise<void>
  enqueueOutbound(clinicId: string, conversationId: string, body: string, kind: 'reply' | 'escalation' | 'reminder', appointmentId?: string | null): Promise<void>
  incrementUsage(clinicId: string, metric: string): Promise<void>
}

export type AiClassifier = (input: {
  text: string
  language: Locale
  state: ConversationState
  optionCount: number
  nowISO: string
  timezone: string
}) => Promise<Classification | null>

export interface EngineResult {
  state: ConversationState
  intent: Intent
  replies: string[]
  escalated: boolean
  appointmentId: string | null
}
