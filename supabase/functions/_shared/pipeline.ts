/** Shared inbound pipeline used by the real webhook and the demo simulator. */
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { SupabaseAdapter, drainOutboundQueue, loadClinicContext, toConversation } from './db.ts'
import { handleInbound } from './engine.ts'
import type { AiClassifier, EngineResult } from './types.ts'

// deno-lint-ignore no-explicit-any
type Db = SupabaseClient<any, 'public', any>

export interface InboundEvent {
  clinicId: string
  phone: string            // E.164 with leading +
  text: string
  providerMessageId: string
}

export async function processInbound(db: Db, ev: InboundEvent, ai: AiClassifier | null): Promise<{ engine: EngineResult; conversationId: string } | null> {
  // Idempotency: one row per provider message id; a duplicate delivery is a no-op
  const { error: dupErr } = await db.from('whatsapp_webhook_events').insert({ provider_event_id: ev.providerMessageId, event_type: 'message', clinic_id: ev.clinicId })
  if (dupErr) {
    if (dupErr.code === '23505') return null
    throw dupErr
  }
  try {
    const { data: rec, error } = await db.rpc('record_inbound_message', {
      p_clinic_id: ev.clinicId, p_phone: ev.phone, p_body: ev.text, p_provider_message_id: ev.providerMessageId,
    })
    if (error) throw error
    const ctx = await loadClinicContext(db, ev.clinicId)
    if (!ctx) throw new Error('clinic not found')
    const conversation = toConversation(rec.conversation)
    const engine = await handleInbound(new SupabaseAdapter(db), { ctx, conversation, text: ev.text, nowISO: new Date().toISOString(), ai })
    await db.from('whatsapp_webhook_events').update({ processed_at: new Date().toISOString() }).eq('provider_event_id', ev.providerMessageId)
    return { engine, conversationId: conversation.id }
  } catch (e) {
    await db.from('whatsapp_webhook_events').update({ error: String((e as Error).message ?? e).slice(0, 500) }).eq('provider_event_id', ev.providerMessageId)
    throw e
  }
}

export { drainOutboundQueue }
