export const PHONE_RE = /^\+[1-9][0-9]{7,14}$/
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/**
 * Normalise what a receptionist is likely to type into E.164:
 *  01001234567    → +201001234567
 *  201001234567   → +201001234567
 *  00201001234567 → +201001234567
 * Strips spaces, dashes, dots and parentheses, converts Arabic-Indic digits; leaves anything else untouched.
 */
export function normalisePhone(raw: string): string {
  let s = raw.replace(/[\s\-().]/g, '')
  s = s.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
  if (/^01[0-9]{9}$/.test(s)) return `+20${s.slice(1)}`
  if (/^201[0-9]{9}$/.test(s)) return `+${s}`
  if (/^00[1-9][0-9]{7,14}$/.test(s)) return `+${s.slice(2)}`
  return s
}
