import type { Database } from './database.types'

type Tables = Database['public']['Tables']
type Enums = Database['public']['Enums']

export type Clinic = Tables['clinics']['Row']
export type ClinicSettings = Tables['clinic_settings']['Row']
export type BusinessHours = Tables['clinic_business_hours']['Row']
export type Doctor = Tables['doctors']['Row']
export type WorkingHours = Tables['doctor_working_hours']['Row']
export type Patient = Tables['patients']['Row']
export type Appointment = Tables['appointments']['Row']
export type AppointmentEvent = Tables['appointment_events']['Row']
export type Conversation = Tables['whatsapp_conversations']['Row']
export type WaMessage = Tables['whatsapp_messages']['Row']
export type WaConfig = Tables['clinic_whatsapp_configs']['Row']
export type OutboundJob = Tables['whatsapp_outbound_jobs']['Row']
export type Reminder = Tables['appointment_reminders']['Row']
export type Member = Tables['clinic_members']['Row']
export type Profile = Tables['profiles']['Row']
export type Plan = Tables['plans']['Row']

export type MemberRole = Enums['member_role']
export type AppointmentStatus = Enums['appointment_status']
export type ConversationState = Enums['conversation_state']
export type MessageStatus = Enums['message_status']

export type Membership = Database['public']['Views']['my_memberships']['Row']

export type AppointmentWithRefs = Appointment & {
  doctor: Pick<Doctor, 'id' | 'full_name' | 'specialty' | 'color'> | null
  patient: Pick<Patient, 'id' | 'full_name' | 'phone'> | null
}

export const APPOINTMENT_STATUSES: AppointmentStatus[] = [
  'scheduled', 'pending_confirmation', 'confirmed', 'completed', 'cancelled', 'no_show',
]

export const ACTIVE_STATUSES: AppointmentStatus[] = ['scheduled', 'pending_confirmation', 'confirmed']

export interface DashboardStats {
  date: string
  today_total: number
  today_confirmed: number
  today_pending: number
  today_completed: number
  today_cancelled: number
  today_no_show: number
  upcoming_7d: number
  pending_confirmations: number
  last_30d_total: number
  last_30d_no_show: number
  last_30d_cancelled: number
  last_30d_completed: number
  by_status_7d: Record<string, number>
}

export interface UsageSummary {
  plan: string
  plan_name: string
  plan_name_ar: string
  max_doctors: number
  active_doctors: number
  max_monthly_messages: number
  messages_sent_this_month: number
  messages_received_this_month: number
  ai_classifications_this_month: number
  features: Record<string, boolean>
  subscription_status: string
  trial_ends_at: string
}
