/**
 * Optional AI intent classification (Anthropic). Used only when the rules
 * classifier is unsure. The model never executes actions: it returns a
 * structured intent that the engine validates against business rules.
 */
import Anthropic from 'npm:@anthropic-ai/sdk'
import { z } from 'npm:zod'
import { zodOutputFormat } from 'npm:@anthropic-ai/sdk/helpers/zod'
import type { AiClassifier, Classification } from './types.ts'

const IntentSchema = z.object({
  intent: z.enum(['confirm', 'cancel', 'reschedule', 'choose_option', 'yes', 'no', 'greeting', 'thanks', 'medical_question', 'question', 'unknown']),
  option: z.number().int().nullable(),
  preferred_day: z.string().nullable(),       // yyyy-mm-dd in clinic timezone, if the patient named a day
  preferred_period: z.enum(['morning', 'afternoon', 'evening']).nullable(),
  confidence: z.enum(['high', 'medium', 'low']),
})

const SYSTEM = `You classify short WhatsApp messages sent by patients to a medical clinic's appointment assistant.
Messages are in Egyptian Arabic, Modern Standard Arabic or English.
Return ONLY the structured classification. Never give medical advice.
Intents:
- confirm: patient will attend / agrees to the appointment
- cancel: patient wants to cancel
- reschedule: patient wants a different date/time
- choose_option: patient picks one of the numbered time options offered (set option)
- yes / no: plain agreement or refusal (used when the assistant asked a yes/no question)
- greeting, thanks
- medical_question: anything about symptoms, medication, diagnosis, test results or treatment
- question: other questions for the clinic staff (price, address, services, insurance)
- unknown: cannot tell
If the message names a day (e.g. "بكرة", "الخميس", "next Monday"), convert it to yyyy-mm-dd relative to the given current date. If it names a part of the day, set preferred_period.`

export function makeAnthropicClassifier(apiKey: string, model = 'claude-opus-5-5'): AiClassifier {
  const client = new Anthropic({ apiKey })
  return async ({ text, language, state, optionCount, nowISO, timezone }) => {
    const response = await client.messages.parse({
      model,
      max_tokens: 1024,
      output_config: { format: zodOutputFormat(IntentSchema), effort: 'low' },
      system: SYSTEM,
      messages: [{
        role: 'user',
        content: `Current date/time: ${nowISO} (timezone ${timezone}). Clinic language: ${language}. Conversation state: ${state}. Number of time options offered: ${optionCount}.\n\nPatient message:\n"""${text.slice(0, 500)}"""`,
      }],
    })
    if (response.stop_reason === 'refusal') return null
    const out = response.parsed_output
    if (!out) return null
    const c: Classification = {
      intent: out.intent, option: out.option ?? undefined, preferredDay: out.preferred_day,
      preferredPeriod: out.preferred_period, confidence: out.confidence, source: 'ai',
    }
    return c
  }
}

/** Build the classifier from env, or null when AI is not configured. */
export function classifierFromEnv(): AiClassifier | null {
  const key = Deno.env.get('ANTHROPIC_API_KEY')
  if (!key) return null
  return makeAnthropicClassifier(key, Deno.env.get('ANTHROPIC_MODEL') || 'claude-opus-5-5')
}
