/** Calls to Supabase Edge Functions with the current user's JWT */
import { supabase } from './supabase'

async function invoke<T>(name: string, body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke<T>(name, { body })
  if (error) {
    // FunctionsHttpError carries the response; surface the JSON error message if present
    const ctx = (error as { context?: Response }).context
    if (ctx && typeof ctx.json === 'function') {
      try { const j = await ctx.json(); throw new Error(j.error ?? j.message ?? error.message) } catch (e) { if (e instanceof Error && e.message !== error.message) throw e }
    }
    throw new Error(error.message)
  }
  return data as T
}

export interface SimulateResult {
  conversation_id: string
  state: string
  replies: { body: string; kind: string }[]
  processed_jobs: number
}

/** Demo: a patient message arrives from `phone` for the given clinic (mock provider only) */
export const simulateInbound = (clinicId: string, phone: string, text: string) =>
  invoke<SimulateResult>('whatsapp-simulate', { action: 'inbound', clinic_id: clinicId, phone, text })

/** Demo: queue + deliver a reminder for one appointment right away */
export const simulateReminder = (clinicId: string, appointmentId: string) =>
  invoke<SimulateResult>('whatsapp-simulate', { action: 'send_reminder', clinic_id: clinicId, appointment_id: appointmentId })

/** Drain this clinic's outbound queue now (what pg_cron does every minute) */
export const runWorker = (clinicId: string) =>
  invoke<{ processed: number; sent: number; failed: number }>('whatsapp-worker', { clinic_id: clinicId, limit: 50 })
