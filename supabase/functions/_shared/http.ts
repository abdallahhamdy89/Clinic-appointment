export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-worker-secret',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
}

export function json(body: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...corsHeaders, ...extra } })
}
export function error(message: string, status = 400): Response {
  return json({ error: message }, status)
}
export function env(name: string, fallback?: string): string {
  const v = Deno.env.get(name) ?? fallback
  if (v === undefined) throw new Error(`missing env ${name}`)
  return v
}
export function optionalEnv(name: string): string | null {
  const v = Deno.env.get(name)
  return v && v.length ? v : null
}
