/**
 * Demo simulator. Lets a clinic member play the patient against the mock
 * provider. Same pipeline as the real webhook; nothing leaves the system.
 */
import { serviceClient, userClient } from '../_shared/db.ts'
import { classifierFromEnv } from '../_shared/ai.ts'
import { processInbound, drainOutboundQueue } from '../_shared/pipeline.ts'
import { corsHeaders, error, json } from '../_shared/http.ts'

interface Body {
  action: 'inbound' | 'send_reminder'
  clinic_id: string
  phone?: string
  text?: string
  appointment_id?: string
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return error('method not allowed', 405)
  const auth = req.headers.get('authorization')
  if (!auth) return error('unauthorized', 401)
  const body = await req.json().catch(() => null) as Body | null
  if (!body?.clinic_id || !body.action) return error('clinic_id and action are required')

  // Authorisation: caller must be an operating member of this clinic
  const uc = userClient(auth)
  const { data: me, error: meErr } = await uc.from('my_memberships').select('role, is_demo').eq('clinic_id', body.clinic_id).maybeSingle()
  if (meErr || !me || !['owner', 'admin', 'receptionist'].includes(me.role)) return error('forbidden', 403)

  const db = serviceClient()
  const { data: cfg } = await db.from('clinic_whatsapp_configs').select('provider, is_active').eq('clinic_id', body.clinic_id).maybeSingle()
  if (!cfg || cfg.provider !== 'mock') return error('simulator is only available for clinics using the mock provider', 400)

  const since = new Date().toISOString()
  let conversationId: string | null = null
  let state = 'idle'

  try {
    if (body.action === 'send_reminder') {
      if (!body.appointment_id) return error('appointment_id required')
      const { data: msg, error: e } = await db.rpc('send_reminder_now', { p_appointment_id: body.appointment_id })
      if (e) return error(e.message, 400)
      conversationId = msg.conversation_id
    } else {
      if (!body.phone || !body.text?.trim()) return error('phone and text are required')
      const phone = body.phone.startsWith('+') ? body.phone : `+${body.phone}`
      const r = await processInbound(db, { clinicId: body.clinic_id, phone, text: body.text.trim(), providerMessageId: `sim-${crypto.randomUUID()}` }, classifierFromEnv())
      if (r) { conversationId = r.conversationId; state = r.engine.state }
    }
    const drained = await drainOutboundQueue(db, { clinicId: body.clinic_id, limit: 20 })
    const { data: replies } = conversationId
      ? await db.from('whatsapp_messages').select('body, kind').eq('conversation_id', conversationId).eq('direction', 'outbound').gte('created_at', since).order('created_at')
      : { data: [] }
    if (conversationId) {
      const { data: conv } = await db.from('whatsapp_conversations').select('state').eq('id', conversationId).single()
      state = conv?.state ?? state
    }
    return json({ conversation_id: conversationId, state, replies: replies ?? [], processed_jobs: drained.processed, errors: drained.errors })
  } catch (e) {
    console.error('simulate failed', (e as Error).message)
    return error((e as Error).message ?? 'simulation failed', 500)
  }
})
