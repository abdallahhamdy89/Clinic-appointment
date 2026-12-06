/** WhatsApp feature: mutation hooks and helpers that are not part of src/lib/queries.ts */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { TFunction } from 'i18next'
import { supabase, errorCode, errorMessage } from '@/lib/supabase'
import { keys, APPOINTMENT_SELECT } from '@/lib/queries'
import type { AppointmentWithRefs, ConversationState, WaMessage } from '@/lib/types'

const KNOWN_ERRORS = ['forbidden', 'slot_taken', 'outside_working_hours', 'plan_limit', 'whatsapp_not_configured']

/** Translate an RPC / edge-function error into user-facing text */
export function rpcErrorText(err: unknown, t: TFunction): string {
  const code = errorCode(err)
  if (KNOWN_ERRORS.includes(code)) return t(`errors.${code}`)
  const msg = errorMessage(err)
  if (/forbidden|42501/i.test(msg)) return t('errors.forbidden')
  return msg || t('errors.generic')
}

/** Tag tone for a conversation state */
export function stateTone(state: ConversationState): 'acc' | 'warn' | 'mut' {
  if (state === 'escalated') return 'acc'
  if (state.startsWith('awaiting')) return 'warn'
  return 'mut'
}

/** Digits only, so "+20 100 000 0000" and "201000000000" compare equal */
export const normPhone = (p: string | null | undefined) => (p ?? '').replace(/\D/g, '')

export function useSendMessage(clinicId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (p: { conversationId: string; body: string }) => {
      const { data, error } = await supabase.rpc('send_whatsapp_message', { p_conversation_id: p.conversationId, p_body: p.body })
      if (error) throw error
      return data as unknown as WaMessage
    },
    onSuccess: (_d, p) => {
      qc.invalidateQueries({ queryKey: keys.messages(p.conversationId) })
      qc.invalidateQueries({ queryKey: keys.conversations(clinicId) })
    },
  })
}

export function useResolveConversation(clinicId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (conversationId: string) => {
      const { error } = await supabase.rpc('resolve_conversation', { p_conversation_id: conversationId })
      if (error) throw error
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.conversations(clinicId) })
      qc.invalidateQueries({ queryKey: keys.stats(clinicId) })
    },
  })
}

export function useMarkConversationRead(clinicId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (conversationId: string) => {
      const { error } = await supabase.rpc('mark_conversation_read', { p_conversation_id: conversationId })
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.conversations(clinicId) }),
  })
}

/** One appointment by id (with doctor/patient refs); used by the simulator to show live status */
export function useAppointmentById(id: string | null) {
  return useQuery({
    queryKey: keys.appointment(id ?? ''),
    enabled: !!id,
    queryFn: async () => {
      const { data, error } = await supabase.from('appointments').select(APPOINTMENT_SELECT).eq('id', id!).maybeSingle()
      if (error) throw error
      return (data as unknown as AppointmentWithRefs | null)
    },
  })
}

/** Invalidate everything the simulator can change */
export function useInvalidateSimulation(clinicId: string) {
  const qc = useQueryClient()
  return () => {
    qc.invalidateQueries({ queryKey: ['appointments', clinicId] })
    qc.invalidateQueries({ queryKey: ['appointment'] })
    qc.invalidateQueries({ queryKey: keys.conversations(clinicId) })
    qc.invalidateQueries({ queryKey: ['messages'] })
    qc.invalidateQueries({ queryKey: keys.stats(clinicId) })
    qc.invalidateQueries({ queryKey: keys.usage(clinicId) })
  }
}

export function useResetDemo(clinicId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('reset_demo_clinic', { p_clinic_id: clinicId })
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries(),
  })
}
