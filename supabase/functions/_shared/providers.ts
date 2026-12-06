/**
 * WhatsApp provider abstraction.
 *  - CloudApiProvider: Meta WhatsApp Business Platform (Cloud API)
 *  - MockProvider:     demo/testing, never sends anything
 */
export interface ProviderConfig {
  provider: 'mock' | 'cloud_api'
  phoneNumberId: string | null
  accessToken: string | null
  apiVersion: string
  reminderTemplateName?: string | null
  reminderTemplateLanguage?: string | null
}

export type SendResult =
  | { ok: true; providerMessageId: string; status: 'sent' | 'delivered' }
  | { ok: false; error: string; retryable: boolean }

export interface WhatsAppProvider {
  readonly name: 'mock' | 'cloud_api'
  sendText(to: string, body: string): Promise<SendResult>
  /** Template message (required by Meta for business-initiated messages outside the 24h window) */
  sendTemplate(to: string, name: string, language: string, bodyParams: string[]): Promise<SendResult>
}

export class MockProvider implements WhatsAppProvider {
  readonly name = 'mock' as const
  constructor(private readonly log: (m: string) => void = () => {}) {}
  async sendText(to: string, body: string): Promise<SendResult> {
    // Simulate occasional provider validation without ever sending
    if (!/^\+?[1-9][0-9]{7,14}$/.test(to)) return { ok: false, error: 'invalid recipient phone', retryable: false }
    if (!body.trim()) return { ok: false, error: 'empty body', retryable: false }
    this.log(`[mock-whatsapp] → ${to} (${body.length} chars)`)
    return { ok: true, providerMessageId: `mock-${crypto.randomUUID()}`, status: 'delivered' }
  }
  async sendTemplate(to: string, name: string, _language: string, bodyParams: string[]): Promise<SendResult> {
    return this.sendText(to, `[template:${name}] ${bodyParams.join(' | ')}`)
  }
}

export class CloudApiProvider implements WhatsAppProvider {
  readonly name = 'cloud_api' as const
  constructor(private readonly cfg: ProviderConfig, private readonly fetchFn: typeof fetch = fetch) {}

  private async post(payload: Record<string, unknown>): Promise<SendResult> {
    if (!this.cfg.phoneNumberId || !this.cfg.accessToken) {
      return { ok: false, error: 'whatsapp_not_configured: missing phone_number_id or access token', retryable: false }
    }
    const url = `https://graph.facebook.com/${this.cfg.apiVersion}/${this.cfg.phoneNumberId}/messages`
    let res: Response
    try {
      res = await this.fetchFn(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.cfg.accessToken}` },
        body: JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', ...payload }),
      })
    } catch (e) {
      return { ok: false, error: `network: ${(e as Error).message}`, retryable: true }
    }
    const json = await res.json().catch(() => ({})) as { messages?: { id: string }[]; error?: { message?: string; code?: number } }
    if (!res.ok) {
      const code = json.error?.code
      // 429 / 5xx retry; 4xx auth or validation errors do not
      const retryable = res.status === 429 || res.status >= 500 || code === 130429 || code === 131056
      return { ok: false, error: `cloud_api ${res.status}: ${json.error?.message ?? 'unknown error'}`, retryable }
    }
    const id = json.messages?.[0]?.id
    if (!id) return { ok: false, error: 'cloud_api: no message id in response', retryable: true }
    return { ok: true, providerMessageId: id, status: 'sent' }
  }

  sendText(to: string, body: string) {
    return this.post({ to: to.replace(/^\+/, ''), type: 'text', text: { preview_url: false, body } })
  }
  sendTemplate(to: string, name: string, language: string, bodyParams: string[]) {
    return this.post({
      to: to.replace(/^\+/, ''), type: 'template',
      template: {
        name, language: { code: language },
        components: bodyParams.length ? [{ type: 'body', parameters: bodyParams.map((p) => ({ type: 'text', text: p })) }] : [],
      },
    })
  }
}

export function makeProvider(cfg: ProviderConfig, log?: (m: string) => void): WhatsAppProvider {
  return cfg.provider === 'cloud_api' ? new CloudApiProvider(cfg) : new MockProvider(log)
}

/** Verify Meta's X-Hub-Signature-256 header (HMAC-SHA256 of the raw body with the app secret). */
export async function verifyMetaSignature(rawBody: string, header: string | null, appSecret: string): Promise<boolean> {
  if (!header || !header.startsWith('sha256=')) return false
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(appSecret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(rawBody))
  const expected = Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, '0')).join('')
  const given = header.slice(7).toLowerCase()
  if (expected.length !== given.length) return false
  let diff = 0
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ given.charCodeAt(i)
  return diff === 0
}
