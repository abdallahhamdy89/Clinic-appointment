import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { supabase } from '@/lib/supabase'
import type { Membership, MemberRole } from '@/lib/types'
import { useAuth } from './AuthProvider'

interface ClinicCtx {
  memberships: Membership[]
  clinic: Membership | null           // active clinic (with role)
  clinicId: string
  tz: string
  role: MemberRole | null
  locale: 'ar' | 'en'
  loading: boolean
  canOperate: boolean                 // owner/admin/receptionist
  canManage: boolean                  // owner/admin
  setActiveClinic: (id: string) => void
  refetch: () => Promise<unknown>
}

const Ctx = createContext<ClinicCtx | null>(null)

export function ClinicProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const { i18n } = useTranslation()
  const qc = useQueryClient()
  const [activeId, setActiveId] = useState<string | null>(() => localStorage.getItem('clinic.active'))

  const q = useQuery({
    queryKey: ['memberships', user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase.from('my_memberships').select('*').order('name')
      if (error) throw error
      return (data ?? []) as Membership[]
    },
  })

  const memberships = q.data ?? []
  const clinic = useMemo(() => {
    if (!memberships.length) return null
    return memberships.find((m) => m.clinic_id === activeId) ?? memberships[0]
  }, [memberships, activeId])

  useEffect(() => {
    if (clinic && clinic.clinic_id !== activeId) {
      setActiveId(clinic.clinic_id!)
      localStorage.setItem('clinic.active', clinic.clinic_id!)
    }
  }, [clinic, activeId])

  // Reset cached data when switching clinic
  const setActiveClinic = (id: string) => {
    setActiveId(id)
    localStorage.setItem('clinic.active', id)
    qc.removeQueries({ predicate: (query) => query.queryKey[0] !== 'memberships' })
  }

  const role = (clinic?.role ?? null) as MemberRole | null
  const value: ClinicCtx = {
    memberships,
    clinic,
    clinicId: clinic?.clinic_id ?? '',
    tz: clinic?.timezone ?? 'Africa/Cairo',
    role,
    locale: i18n.language === 'en' ? 'en' : 'ar',
    loading: !!user && q.isLoading,
    canOperate: role === 'owner' || role === 'admin' || role === 'receptionist',
    canManage: role === 'owner' || role === 'admin',
    setActiveClinic,
    refetch: q.refetch,
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useClinic() {
  const v = useContext(Ctx)
  if (!v) throw new Error('useClinic outside ClinicProvider')
  return v
}
