import { supabase } from '@/lib/supabase'
import type { Doctor, WorkingHours } from '@/lib/types'

export const COLOR_PRESETS = ['#0a6970', '#c8432a', '#a35a00', '#157a3d', '#2d5a8e', '#6b3fa0']

/** Weekday order as Egyptian clinics read a week: Saturday first */
export const WEEK_ORDER = [6, 0, 1, 2, 3, 4, 5]

export interface WindowDraft { starts_at: string; ends_at: string } // 'HH:mm'
export type HoursDraft = Record<number, WindowDraft[]>

export interface DoctorDraft {
  full_name: string
  specialty: string
  phone: string
  email: string
  appointment_minutes: number
  color: string
  is_active: boolean
  notes: string
}

export function emptyHours(): HoursDraft {
  return { 0: [], 1: [], 2: [], 3: [], 4: [], 5: [], 6: [] }
}

export function hoursToDraft(rows: WorkingHours[]): HoursDraft {
  const d = emptyHours()
  for (const r of rows) d[r.weekday].push({ starts_at: r.starts_at.slice(0, 5), ends_at: r.ends_at.slice(0, 5) })
  for (const k of Object.keys(d)) d[Number(k)].sort((a, b) => a.starts_at.localeCompare(b.starts_at))
  return d
}

export function toMinutes(hhmm: string) {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + m
}

/** Returns 'invalidWindow' | 'overlap' | null for a single day's windows */
export function validateDay(windows: WindowDraft[]): 'invalidWindow' | 'overlap' | null {
  for (const w of windows) {
    if (!w.starts_at || !w.ends_at || toMinutes(w.ends_at) <= toMinutes(w.starts_at)) return 'invalidWindow'
  }
  const sorted = [...windows].sort((a, b) => toMinutes(a.starts_at) - toMinutes(b.starts_at))
  for (let i = 1; i < sorted.length; i++) {
    if (toMinutes(sorted[i].starts_at) < toMinutes(sorted[i - 1].ends_at)) return 'overlap'
  }
  return null
}

/** Group weekdays that share the exact same set of windows, for a compact summary */
export function summariseHours(rows: WorkingHours[], label: (t: string) => string): { days: number[]; windows: string }[] {
  const byDay = new Map<number, string[]>()
  for (const r of rows) {
    const arr = byDay.get(r.weekday) ?? []
    arr.push(`${label(r.starts_at)}–${label(r.ends_at)}`)
    byDay.set(r.weekday, arr)
  }
  const groups = new Map<string, number[]>()
  for (const wd of WEEK_ORDER) {
    const w = byDay.get(wd)
    if (!w?.length) continue
    const sig = w.join(' / ')
    groups.set(sig, [...(groups.get(sig) ?? []), wd])
  }
  return [...groups.entries()].map(([windows, days]) => ({ days, windows }))
}

export async function saveDoctor(clinicId: string, id: string | null, draft: DoctorDraft): Promise<Doctor> {
  const payload = {
    full_name: draft.full_name.trim(),
    specialty: draft.specialty.trim() || null,
    phone: draft.phone.trim() || null,
    email: draft.email.trim() || null,
    appointment_minutes: draft.appointment_minutes,
    color: draft.color,
    is_active: draft.is_active,
    notes: draft.notes.trim() || null,
  }
  if (id) {
    const { data, error } = await supabase.from('doctors').update(payload).eq('id', id).eq('clinic_id', clinicId).select().single()
    if (error) throw error
    return data
  }
  const { data, error } = await supabase.from('doctors').insert({ ...payload, clinic_id: clinicId }).select().single()
  if (error) throw error
  return data
}

export async function replaceWorkingHours(clinicId: string, doctorId: string, hours: HoursDraft) {
  const del = await supabase.from('doctor_working_hours').delete().eq('doctor_id', doctorId).eq('clinic_id', clinicId)
  if (del.error) throw del.error
  const rows = Object.entries(hours).flatMap(([wd, windows]) =>
    windows.map((w) => ({ clinic_id: clinicId, doctor_id: doctorId, weekday: Number(wd), starts_at: w.starts_at, ends_at: w.ends_at })))
  if (!rows.length) return
  const ins = await supabase.from('doctor_working_hours').insert(rows)
  if (ins.error) throw ins.error
}
