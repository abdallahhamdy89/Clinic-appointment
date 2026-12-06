/**
 * Data-access layer: typed hooks around Supabase tables and RPCs.
 * Every query is scoped by clinic_id (RLS enforces it server-side as well).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from './supabase'
import type {
  Appointment, AppointmentEvent, AppointmentStatus, AppointmentWithRefs, BusinessHours, ClinicSettings,
  Conversation, DashboardStats, Doctor, Patient, UsageSummary, WaConfig, WaMessage, WorkingHours,
} from './types'

export const keys = {
  doctors: (c: string) => ['doctors', c] as const,
  workingHours: (c: string) => ['working_hours', c] as const,
  patients: (c: string, q?: string) => ['patients', c, q ?? ''] as const,
  patient: (id: string) => ['patient', id] as const,
  appointments: (c: string, from: string, to: string, extra?: string) => ['appointments', c, from, to, extra ?? ''] as const,
  appointment: (id: string) => ['appointment', id] as const,
  appointmentEvents: (id: string) => ['appointment_events', id] as const,
  slots: (d: string, date: string, dur?: number | null, excl?: string | null) => ['slots', d, date, dur ?? 0, excl ?? ''] as const,
  stats: (c: string) => ['stats', c] as const,
  settings: (c: string) => ['settings', c] as const,
  businessHours: (c: string) => ['business_hours', c] as const,
  conversations: (c: string) => ['conversations', c] as const,
  messages: (conv: string) => ['messages', conv] as const,
  waConfig: (c: string) => ['wa_config', c] as const,
  usage: (c: string) => ['usage', c] as const,
  members: (c: string) => ['members', c] as const,
}

export const APPOINTMENT_SELECT = '*, doctor:doctors(id, full_name, specialty, color), patient:patients(id, full_name, phone)'

// ---------------------------------------------------------------- doctors
export function useDoctors(clinicId: string, includeInactive = false) {
  return useQuery({
    queryKey: [...keys.doctors(clinicId), includeInactive],
    enabled: !!clinicId,
    queryFn: async () => {
      let q = supabase.from('doctors').select('*').eq('clinic_id', clinicId).order('full_name')
      if (!includeInactive) q = q.eq('is_active', true)
      const { data, error } = await q
      if (error) throw error
      return data as Doctor[]
    },
  })
}
export function useWorkingHours(clinicId: string) {
  return useQuery({
    queryKey: keys.workingHours(clinicId),
    enabled: !!clinicId,
    queryFn: async () => {
      const { data, error } = await supabase.from('doctor_working_hours').select('*').eq('clinic_id', clinicId).order('weekday').order('starts_at')
      if (error) throw error
      return data as WorkingHours[]
    },
  })
}

// ---------------------------------------------------------------- patients
export function usePatients(clinicId: string, search = '') {
  return useQuery({
    queryKey: keys.patients(clinicId, search),
    enabled: !!clinicId,
    queryFn: async () => {
      let q = supabase.from('patients').select('*').eq('clinic_id', clinicId).order('full_name').limit(200)
      const s = search.trim()
      if (s) q = q.or(`full_name.ilike.%${s}%,phone.ilike.%${s}%`)
      const { data, error } = await q
      if (error) throw error
      return data as Patient[]
    },
  })
}

// ---------------------------------------------------------------- appointments
export function useAppointments(clinicId: string, fromISO: string, toISO: string, opts?: { doctorId?: string; statuses?: AppointmentStatus[]; patientId?: string }) {
  const extra = JSON.stringify(opts ?? {})
  return useQuery({
    queryKey: keys.appointments(clinicId, fromISO, toISO, extra),
    enabled: !!clinicId,
    queryFn: async () => {
      let q = supabase.from('appointments').select(APPOINTMENT_SELECT).eq('clinic_id', clinicId)
        .gte('starts_at', fromISO).lt('starts_at', toISO).order('starts_at')
      if (opts?.doctorId) q = q.eq('doctor_id', opts.doctorId)
      if (opts?.patientId) q = q.eq('patient_id', opts.patientId)
      if (opts?.statuses?.length) q = q.in('status', opts.statuses)
      const { data, error } = await q
      if (error) throw error
      return data as unknown as AppointmentWithRefs[]
    },
  })
}
export function useAppointmentEvents(appointmentId: string | null) {
  return useQuery({
    queryKey: keys.appointmentEvents(appointmentId ?? ''),
    enabled: !!appointmentId,
    queryFn: async () => {
      const { data, error } = await supabase.from('appointment_events').select('*').eq('appointment_id', appointmentId!).order('created_at', { ascending: false })
      if (error) throw error
      return data as AppointmentEvent[]
    },
  })
}
export function useSlots(doctorId: string | null, dateISO: string | null, durationMinutes?: number | null, excludeId?: string | null) {
  return useQuery({
    queryKey: keys.slots(doctorId ?? '', dateISO ?? '', durationMinutes, excludeId),
    enabled: !!doctorId && !!dateISO,
    staleTime: 5_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_available_slots', {
        p_doctor_id: doctorId!, p_date: dateISO!,
        p_duration_minutes: durationMinutes ?? undefined,
        p_exclude_appointment_id: excludeId ?? undefined,
      })
      if (error) throw error
      return (data ?? []) as { slot_start: string; slot_end: string }[]
    },
  })
}

/** Invalidate everything that depends on appointments */
export function useInvalidateAppointments(clinicId: string) {
  const qc = useQueryClient()
  return () => {
    qc.invalidateQueries({ queryKey: ['appointments', clinicId] })
    qc.invalidateQueries({ queryKey: ['slots'] })
    qc.invalidateQueries({ queryKey: keys.stats(clinicId) })
    qc.invalidateQueries({ queryKey: ['appointment_events'] })
    qc.invalidateQueries({ queryKey: ['appointment'] })
  }
}

export function useBookAppointment(clinicId: string) {
  const inv = useInvalidateAppointments(clinicId)
  return useMutation({
    mutationFn: async (p: { doctorId: string; patientId: string; startsAt: string; durationMinutes?: number | null; notes?: string; status?: AppointmentStatus; overrideHours?: boolean }) => {
      const { data, error } = await supabase.rpc('book_appointment', {
        p_clinic_id: clinicId, p_doctor_id: p.doctorId, p_patient_id: p.patientId, p_starts_at: p.startsAt,
        p_duration_minutes: p.durationMinutes ?? undefined, p_notes: p.notes ?? undefined,
        p_status: p.status ?? 'scheduled', p_source: 'reception', p_override_hours: p.overrideHours ?? false,
      })
      if (error) throw error
      return data as unknown as Appointment
    },
    onSuccess: inv,
  })
}
export function useRescheduleAppointment(clinicId: string) {
  const inv = useInvalidateAppointments(clinicId)
  return useMutation({
    mutationFn: async (p: { id: string; startsAt: string; doctorId?: string | null; durationMinutes?: number | null; overrideHours?: boolean }) => {
      const { data, error } = await supabase.rpc('reschedule_appointment', {
        p_appointment_id: p.id, p_starts_at: p.startsAt, p_doctor_id: p.doctorId ?? undefined,
        p_duration_minutes: p.durationMinutes ?? undefined, p_override_hours: p.overrideHours ?? false,
      })
      if (error) throw error
      return data as unknown as Appointment
    },
    onSuccess: inv,
  })
}
export function useCancelAppointment(clinicId: string) {
  const inv = useInvalidateAppointments(clinicId)
  return useMutation({
    mutationFn: async (p: { id: string; reason?: string }) => {
      const { data, error } = await supabase.rpc('cancel_appointment', { p_appointment_id: p.id, p_reason: p.reason ?? undefined })
      if (error) throw error
      return data as unknown as Appointment
    },
    onSuccess: inv,
  })
}
export function useSetAppointmentStatus(clinicId: string) {
  const inv = useInvalidateAppointments(clinicId)
  return useMutation({
    mutationFn: async (p: { id: string; status: AppointmentStatus }) => {
      const { data, error } = await supabase.rpc('set_appointment_status', { p_appointment_id: p.id, p_status: p.status })
      if (error) throw error
      return data as unknown as Appointment
    },
    onSuccess: inv,
  })
}
export function useUpdateAppointmentDetails(clinicId: string) {
  const inv = useInvalidateAppointments(clinicId)
  return useMutation({
    mutationFn: async (p: { id: string; patientId?: string | null; notes?: string | null }) => {
      const { data, error } = await supabase.rpc('update_appointment_details', { p_appointment_id: p.id, p_patient_id: p.patientId ?? undefined, p_notes: p.notes ?? undefined })
      if (error) throw error
      return data as unknown as Appointment
    },
    onSuccess: inv,
  })
}
export function useSendReminderNow(clinicId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (appointmentId: string) => {
      const { data, error } = await supabase.rpc('send_reminder_now', { p_appointment_id: appointmentId })
      if (error) throw error
      return data as unknown as WaMessage
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.conversations(clinicId) })
      qc.invalidateQueries({ queryKey: ['messages'] })
    },
  })
}

// ---------------------------------------------------------------- dashboard / settings
export function useDashboardStats(clinicId: string) {
  return useQuery({
    queryKey: keys.stats(clinicId),
    enabled: !!clinicId,
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('dashboard_stats', { p_clinic_id: clinicId })
      if (error) throw error
      return data as unknown as DashboardStats
    },
  })
}
export function useClinicSettings(clinicId: string) {
  return useQuery({
    queryKey: keys.settings(clinicId),
    enabled: !!clinicId,
    queryFn: async () => {
      const { data, error } = await supabase.from('clinic_settings').select('*').eq('clinic_id', clinicId).single()
      if (error) throw error
      return data as ClinicSettings
    },
  })
}
export function useBusinessHours(clinicId: string) {
  return useQuery({
    queryKey: keys.businessHours(clinicId),
    enabled: !!clinicId,
    queryFn: async () => {
      const { data, error } = await supabase.from('clinic_business_hours').select('*').eq('clinic_id', clinicId).order('weekday')
      if (error) throw error
      return data as BusinessHours[]
    },
  })
}
export function useUsage(clinicId: string) {
  return useQuery({
    queryKey: keys.usage(clinicId),
    enabled: !!clinicId,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('clinic_usage_summary', { p_clinic_id: clinicId })
      if (error) throw error
      return data as unknown as UsageSummary
    },
  })
}

// ---------------------------------------------------------------- whatsapp
export function useConversations(clinicId: string) {
  return useQuery({
    queryKey: keys.conversations(clinicId),
    enabled: !!clinicId,
    refetchInterval: 10_000,
    queryFn: async () => {
      const { data, error } = await supabase.from('whatsapp_conversations')
        .select('*, patient:patients(id, full_name, phone)').eq('clinic_id', clinicId)
        .order('updated_at', { ascending: false }).limit(100)
      if (error) throw error
      return data as unknown as (Conversation & { patient: Pick<Patient, 'id' | 'full_name' | 'phone'> | null })[]
    },
  })
}
export function useMessages(conversationId: string | null) {
  return useQuery({
    queryKey: keys.messages(conversationId ?? ''),
    enabled: !!conversationId,
    refetchInterval: 5_000,
    queryFn: async () => {
      const { data, error } = await supabase.from('whatsapp_messages').select('*').eq('conversation_id', conversationId!).order('created_at')
      if (error) throw error
      return data as WaMessage[]
    },
  })
}
export function useWaConfig(clinicId: string) {
  return useQuery({
    queryKey: keys.waConfig(clinicId),
    enabled: !!clinicId,
    queryFn: async () => {
      const { data, error } = await supabase.from('clinic_whatsapp_configs').select('*').eq('clinic_id', clinicId).maybeSingle()
      if (error) throw error
      return data as WaConfig | null
    },
  })
}
