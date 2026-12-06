/** Settings feature: queries/mutations not provided by src/lib/queries.ts */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { TFunction } from 'i18next'
import { supabase, errorCode, errorMessage } from '@/lib/supabase'
import { keys } from '@/lib/queries'
import type { Clinic, Member, MemberRole } from '@/lib/types'

const KNOWN_ERRORS = ['forbidden', 'slot_taken', 'outside_working_hours', 'plan_limit', 'whatsapp_not_configured']

export function rpcErrorText(err: unknown, t: TFunction): string {
  const code = errorCode(err)
  if (KNOWN_ERRORS.includes(code)) return t(`errors.${code}`)
  const msg = errorMessage(err)
  if (/forbidden|42501/i.test(msg)) return t('errors.forbidden')
  return msg || t('errors.generic')
}

export const clinicKey = (c: string) => ['clinic', c] as const
export const credentialsKey = (c: string) => ['wa_credentials', c] as const

export function useClinicRow(clinicId: string) {
  return useQuery({
    queryKey: clinicKey(clinicId),
    enabled: !!clinicId,
    queryFn: async () => {
      const { data, error } = await supabase.from('clinics').select('*').eq('id', clinicId).single()
      if (error) throw error
      return data as Clinic
    },
  })
}

export interface CredentialsStatus { has_token: boolean; token_hint: string | null }
export function useCredentialsStatus(clinicId: string) {
  return useQuery({
    queryKey: credentialsKey(clinicId),
    enabled: !!clinicId,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('whatsapp_credentials_status', { p_clinic_id: clinicId })
      if (error) throw error
      return (data ?? { has_token: false, token_hint: null }) as unknown as CredentialsStatus
    },
  })
}

export type MemberWithProfile = Member & { full_name: string }
/** clinic_members has no FK to profiles (both point at auth.users), so profiles are fetched in a second query */
export function useMembers(clinicId: string) {
  return useQuery({
    queryKey: keys.members(clinicId),
    enabled: !!clinicId,
    queryFn: async () => {
      const { data, error } = await supabase.from('clinic_members').select('*').eq('clinic_id', clinicId).order('created_at')
      if (error) throw error
      const members = (data ?? []) as Member[]
      const ids = members.map((m) => m.user_id)
      let names = new Map<string, string>()
      if (ids.length) {
        const { data: profiles, error: pErr } = await supabase.from('profiles').select('user_id, full_name').in('user_id', ids)
        if (pErr) throw pErr
        names = new Map((profiles ?? []).map((p) => [p.user_id, p.full_name]))
      }
      return members.map<MemberWithProfile>((m) => ({ ...m, full_name: names.get(m.user_id) ?? '' }))
    },
  })
}

export function useAddMember(clinicId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (p: { email: string; role: MemberRole }) => {
      const { data, error } = await supabase.rpc('add_member_by_email', { p_clinic_id: clinicId, p_email: p.email, p_role: p.role })
      if (error) throw error
      return data as unknown as Member
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.members(clinicId) }),
  })
}

export function useSetMemberActive(clinicId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (p: { id: string; isActive: boolean }) => {
      const { error } = await supabase.from('clinic_members').update({ is_active: p.isActive }).eq('id', p.id).eq('clinic_id', clinicId)
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.members(clinicId) }),
  })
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
