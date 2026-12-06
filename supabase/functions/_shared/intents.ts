import type { Classification, ConversationState } from './types.ts'
import { containsAny, normalize, words } from './normalize.ts'

// Deterministic vocabulary (Egyptian Arabic + MSA + English). Order matters: more specific first.
const RESCHEDULE = [
  'تغيير', 'اغير', 'أغير', 'غير الميعاد', 'ميعاد تاني', 'معاد تاني', 'وقت تاني', 'تأجيل', 'اجل', 'أجل', 'اأجل', 'نقل الموعد',
  'موعد اخر', 'موعد آخر', 'بدل الميعاد', 'ابدل', 'مش هينفع الميعاد', 'مش هقدر', 'مش هعرف اجي', 'reschedule', 'change', 'another time',
  'different time', 'move', 'postpone', 'later', 'earlier', 'other time',
]
const CANCEL = [
  'الغاء', 'إلغاء', 'الغي', 'ألغي', 'الغى', 'كنسل', 'كانسل', 'مش عايز الميعاد', 'مش عاوز الميعاد', 'لغي', 'اتلغى', 'cancel', 'cancellation',
  'not coming', "won't come", 'wont come', 'no longer need',
]
const CONFIRM = [
  'تأكيد', 'تاكيد', 'اكد', 'أكد', 'مؤكد', 'موافق', 'تمام', 'ماشي', 'اوك', 'اوكي', 'ok', 'okay', 'confirm', 'confirmed', 'yes', 'yeah', 'yep', 'sure',
  'هاجي', 'هجي', 'جاي', 'جايه', 'هكون موجود', 'ان شاء الله جاي', 'اكيد', 'أكيد', 'ايوه', 'ايوة', 'اه', 'أيوه', 'نعم', 'حاضر', 'اتفقنا', 'i will come', "i'll come", 'see you',
]
const NO = ['لا', 'لأ', 'لاء', 'مش', 'no', 'nope', 'not']
const GREETING = ['السلام عليكم', 'سلام', 'اهلا', 'أهلا', 'مرحبا', 'صباح الخير', 'مساء الخير', 'hello', 'hi', 'hey', 'good morning', 'good evening']
const THANKS = ['شكرا', 'شكرًا', 'متشكر', 'تسلم', 'الله يخليك', 'thanks', 'thank you', 'thx']
const MEDICAL = [
  'دواء', 'دوا', 'علاج', 'جرعه', 'جرعة', 'اعراض', 'أعراض', 'تشخيص', 'حامل', 'سكر', 'ضغط', 'حراره', 'حرارة', 'الم', 'ألم', 'وجع', 'تحليل', 'اشعه', 'أشعة',
  'روشته', 'روشتة', 'مضاد حيوي', 'حساسيه', 'حساسية', 'medicine', 'medication', 'dose', 'symptom', 'diagnos', 'pregnan', 'pain', 'fever', 'prescription',
  'antibiotic', 'allerg', 'treatment', 'x-ray', 'blood test',
]
const QUESTION_WORDS = ['كام', 'بكام', 'سعر', 'فين', 'امتى', 'إمتى', 'هل', 'ممكن', 'عنوان', 'price', 'how much', 'where', 'when', 'address', 'does', 'can i', 'is the']

const PERIOD_WORDS: Record<'morning' | 'afternoon' | 'evening', string[]> = {
  morning: ['الصبح', 'صباحا', 'صباحًا', 'بدري', 'morning'],
  afternoon: ['الضهر', 'الظهر', 'بعد الضهر', 'العصر', 'afternoon', 'noon'],
  evening: ['بليل', 'بالليل', 'المغرب', 'العشا', 'مساء', 'مساءً', 'evening', 'night', 'tonight'],
}

export function extractPeriod(text: string): 'morning' | 'afternoon' | 'evening' | null {
  for (const [k, v] of Object.entries(PERIOD_WORDS)) if (containsAny(text, v)) return k as 'morning' | 'afternoon' | 'evening'
  return null
}

function parseOption(text: string, optionCount: number): number | undefined {
  const n = normalize(text)
  const m = n.match(/^(?:رقم|الرقم|option|number|no)?\s*(\d{1,2})\s*$/) ?? n.match(/^(\d{1,2})\b/)
  if (m) {
    const v = Number(m[1])
    if (v >= 1 && v <= optionCount) return v
  }
  const ordinals: Record<string, number> = { 'الاول': 1, 'الاولي': 1, 'first': 1, 'التاني': 2, 'الثاني': 2, 'second': 2, 'التالت': 3, 'الثالث': 3, 'third': 3, 'الرابع': 4, 'fourth': 4, 'الخامس': 5, 'fifth': 5 }
  for (const [w, v] of Object.entries(ordinals)) if (containsAny(text, [w]) && v <= optionCount) return v
  return undefined
}

/**
 * Rules-based classifier. Returns confidence 'low' with intent 'unknown' when it
 * cannot decide; the engine may then consult the AI classifier.
 */
export function classifyByRules(text: string, state: ConversationState, optionCount = 0): Classification {
  const n = normalize(text)
  const ws = words(text)
  const base = { source: 'rules' as const, preferredPeriod: extractPeriod(text) }

  if (!n) return { ...base, intent: 'unknown', confidence: 'low' }

  // Numeric menu replies in the reminder: 1 confirm, 2 cancel, 3 reschedule
  if (state === 'awaiting_confirmation' || state === 'idle') {
    if (/^1$/.test(n)) return { ...base, intent: 'confirm', confidence: 'high' }
    if (/^2$/.test(n)) return { ...base, intent: 'cancel', confidence: 'high' }
    if (/^3$/.test(n)) return { ...base, intent: 'reschedule', confidence: 'high' }
  }
  if (state === 'awaiting_reschedule_choice') {
    const opt = parseOption(text, optionCount)
    if (opt) return { ...base, intent: 'choose_option', option: opt, confidence: 'high' }
    // a bare number outside the offered range → let the engine ask again
    if (/^\d{1,2}$/.test(n)) return { ...base, intent: 'choose_option', option: undefined, confidence: 'high' }
  }

  // Medical content → never answer, always escalate
  if (containsAny(text, MEDICAL) && !containsAny(text, RESCHEDULE) && !containsAny(text, CANCEL)) {
    return { ...base, intent: 'medical_question', confidence: 'high' }
  }

  // Reschedule beats cancel beats confirm ("مش هقدر اجي بكرة عايز اغير" → reschedule)
  if (containsAny(text, RESCHEDULE)) return { ...base, intent: 'reschedule', confidence: 'high' }
  if (containsAny(text, CANCEL)) return { ...base, intent: 'cancel', confidence: 'high' }

  // Short negations
  if (ws.length <= 3 && containsAny(text, NO) && !containsAny(text, CONFIRM)) {
    return { ...base, intent: state === 'awaiting_reschedule_confirm' ? 'no' : 'cancel', confidence: state === 'awaiting_reschedule_confirm' ? 'high' : 'medium' }
  }
  if (containsAny(text, CONFIRM) && ws.length <= 6) {
    return { ...base, intent: state === 'awaiting_reschedule_confirm' ? 'yes' : 'confirm', confidence: 'high' }
  }
  if (containsAny(text, THANKS) && ws.length <= 4) return { ...base, intent: 'thanks', confidence: 'high' }
  if (containsAny(text, GREETING) && ws.length <= 4) return { ...base, intent: 'greeting', confidence: 'high' }
  // punctuation markers are matched on the raw text (they normalise to ''), words on the normalised text
  if (text.includes('؟') || text.includes('?') || containsAny(text, QUESTION_WORDS)) return { ...base, intent: 'question', confidence: 'medium' }

  return { ...base, intent: 'unknown', confidence: 'low' }
}
