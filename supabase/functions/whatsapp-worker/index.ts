/**
 * Outbound queue worker. Invoked by pg_cron (x-worker-secret), by the service
 * role, or by a logged-in clinic member (scoped to their own clinic).
 */
import { serviceClient, userClient } from '../_shared/db.ts'
import { drainOutboundQueue } from '../_shared/pipeline.ts'
import { corsHeaders, error, json, optionalEnv } from '../_shared/http.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return error('method not allowed', 405)
  const body = await req.json().catch(() => ({})) as { clinic_id?: string; limit?: number }
  const limit = Math.min(Math.max(Number(body.limit ?? 20), 1), 100)

  const workerSecret = optionalEnv('WORKER_SECRET')
  const auth = req.headers.get('authorization') ?? ''
  const bearer = auth.replace(/^Bearer\s+/i, '')
  const isCron = !!workerSecret && req.headers.get('x-worker-secret') === workerSecret
  const isService = !!bearer && bearer === Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')

  let clinicId: string | null = body.clinic_id ?? null
  if (!isCron && !isService) {
    if (!auth) return error('unauthorized', 401)
    if (!clinicId) return error('clinic_id required', 400)
    const uc = userClient(auth)
    const { data: me, error: e } = await uc.from('my_memberships').select('role').eq('clinic_id', clinicId).maybeSingle()
    if (e || !me || !['owner', 'admin', 'receptionist'].includes(me.role)) return error('forbidden', 403)
  }

  const db = serviceClient()
  try {
    const r = await drainOutboundQueue(db, { clinicId, limit })
    return json(r)
  } catch (e) {
    console.error('worker failed', (e as Error).message)
    return error('worker failed', 500)
  }
})
