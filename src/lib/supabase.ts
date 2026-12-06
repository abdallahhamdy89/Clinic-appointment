import { createClient } from '@supabase/supabase-js'
import type { Database } from './database.types'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

if (!url || !anonKey) {
  throw new Error('Missing VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY. Copy .env.example to .env.local.')
}

export const supabase = createClient<Database>(url, anonKey, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
})

export const SUPABASE_URL = url
export const FUNCTIONS_URL = `${url}/functions/v1`
export const DEMO_LOGIN_ENABLED = String(import.meta.env.VITE_DEMO_LOGIN ?? 'false') === 'true'

/** Normalise PostgREST / PL/pgSQL errors into a short machine-friendly code + message */
export function errorCode(err: unknown): string {
  const msg = errorMessage(err)
  const m = msg.match(/^([a-z_]+):/)
  return m ? m[1] : 'error'
}
export function errorMessage(err: unknown): string {
  if (!err) return ''
  if (typeof err === 'string') return err
  if (typeof err === 'object' && err && 'message' in err) return String((err as { message: unknown }).message)
  return String(err)
}
