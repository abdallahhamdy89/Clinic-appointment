/** Text normalisation for Arabic (Egyptian dialect) and English patient messages. */

const ARABIC_INDIC = '٠١٢٣٤٥٦٧٨٩'
const EXTENDED_INDIC = '۰۱۲۳۴۵۶۷۸۹'

export function toLatinDigits(s: string): string {
  return s.replace(/[٠-٩۰-۹]/g, (ch) => {
    const i = ARABIC_INDIC.indexOf(ch)
    return String(i >= 0 ? i : EXTENDED_INDIC.indexOf(ch))
  })
}

/** Lowercase, strip tashkeel/tatweel, unify alef/yaa/taa-marbuta, collapse whitespace & punctuation. */
export function normalize(s: string): string {
  return toLatinDigits(s)
    .toLowerCase()
    .replace(/[ً-ْٰـ]/g, '')     // harakat + tatweel
    .replace(/[إأآا]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function words(s: string): string[] {
  return normalize(s).split(' ').filter(Boolean)
}

/** Does the normalised text contain any of the phrases (phrases are normalised too)? */
export function containsAny(text: string, phrases: string[]): boolean {
  const n = ` ${normalize(text)} `
  return phrases.some((p) => n.includes(` ${normalize(p)} `) || (p.length >= 4 && n.includes(normalize(p))))
}
