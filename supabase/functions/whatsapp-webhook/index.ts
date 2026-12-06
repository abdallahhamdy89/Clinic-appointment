/**
 * Meta WhatsApp Cloud API webhook.
 *  GET  → subscription verification (hub.challenge)
 *  POST → signature-verified, idempotent processing of messages & status updates.
 * One Meta app serves the whole platform; the clinic is resolved from
 * metadata.phone_number_id → clinic_whatsapp_configs.phone_number_id.
 */
import { serviceClient } from '../_shared/db.ts'
import { classifierFromEnv } from '../_shared/ai.ts'
import { processInbound, drainOutboundQueue } from '../_shared/pipeline.ts'
import { verifyMetaSignature } from '../_shared/providers.ts'
import { json, optionalEnv } from '../_shared/http.ts'

Deno.serve(async (req) => {
  const url = new URL(req.url)
  if (req.method === 'GET') {
    const mode = url.searchParams.get('hub.mode')
    const token = url.searchParams.get('hub.verify_token')
    const challenge = url.searchParams.get('hub.challenge')
    const expected = optionalEnv('WHATSAPP_VERIFY_TOKEN')
    if (mode === 'subscribe' && expected && token === expected && challenge) {
      return new Response(challenge, { status: 200 })
    }
    return new Response('forbidden', { status: 403 })
  }
  if (req.method !== 'POST') return new Response('method not allowed', { status: 405 })

  const raw = await req.text()
  const secret = optionalEnv('WHATSAPP_APP_SECRET')
  if (!secret) {
    console.error('WHATSAPP_APP_SECRET not set; refusing webhook')
    return json({ error: 'webhook not configured' }, 503)
  }
  if (!(await verifyMetaSignature(raw, req.headers.get('x-hub-signature-256'), secret))) {
    return json({ error: 'invalid signature' }, 401)
  }

  let payload: { entry?: { changes?: { value?: WebhookValue }[] }[] }
  try { payload = JSON.parse(raw) } catch { return json({ error: 'invalid json' }, 400) }

  const db = serviceClient()
  const ai = classifierFromEnv()
  const touchedClinics = new Set<string>()
  let handled = 0

  for (const entry of payload.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const v = change.value
      if (!v?.metadata?.phone_number_id) continue
      const { data: cfg } = await db.from('clinic_whatsapp_configs').select('clinic_id, is_active').eq('phone_number_id', v.metadata.phone_number_id).maybeSingle()
      if (!cfg || !cfg.is_active) { console.warn('webhook for unknown phone_number_id'); continue }

      for (const st of v.statuses ?? []) {
        const status = st.status === 'sent' || st.status === 'delivered' || st.status === 'read' || st.status === 'failed' ? st.status : null
        if (!status) continue
        await db.from('whatsapp_messages')
          .update({ status, status_updated_at: new Date().toISOString(), error: st.errors?.[0]?.title ?? null })
          .eq('clinic_id', cfg.clinic_id).eq('provider_message_id', st.id)
      }

      for (const m of v.messages ?? []) {
        if (m.type !== 'text' && m.type !== 'button' && m.type !== 'interactive') continue
        const text = m.text?.body ?? m.button?.text ?? m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ?? ''
        const phone = m.from.startsWith('+') ? m.from : `+${m.from}`
        try {
          const r = await processInbound(db, { clinicId: cfg.clinic_id, phone, text, providerMessageId: m.id }, ai)
          if (r) { handled++; touchedClinics.add(cfg.clinic_id) }
        } catch (e) {
          console.error('inbound processing failed', (e as Error).message)   // never log message bodies
        }
      }
    }
  }
  // Deliver replies right away (pg_cron also drains every minute)
  for (const clinicId of touchedClinics) {
    try { await drainOutboundQueue(db, { clinicId, limit: 20 }) } catch (e) { console.error('drain failed', (e as Error).message) }
  }
  return json({ ok: true, handled })
})

interface WebhookValue {
  metadata?: { phone_number_id?: string; display_phone_number?: string }
  messages?: { id: string; from: string; type: string; text?: { body: string }; button?: { text: string }; interactive?: { button_reply?: { title: string }; list_reply?: { title: string } } }[]
  statuses?: { id: string; status: string; errors?: { title?: string }[] }[]
}
