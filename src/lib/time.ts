import { formatInTimeZone, fromZonedTime, toZonedTime } from 'date-fns-tz'
import { addDays, startOfWeek, format } from 'date-fns'
import { arEG, enUS } from 'date-fns/locale'

export type Locale = 'ar' | 'en'
const locales = { ar: arEG, en: enUS }

/** Format an ISO/Date in the clinic timezone */
export function fmt(date: string | Date, pattern: string, tz: string, locale: Locale = 'ar') {
  return formatInTimeZone(typeof date === 'string' ? new Date(date) : date, tz, pattern, { locale: locales[locale] })
}
export const fmtTime = (d: string | Date, tz: string, l: Locale = 'ar') => fmt(d, 'h:mm a', tz, l)
export const fmtDate = (d: string | Date, tz: string, l: Locale = 'ar') => fmt(d, 'EEEE d MMMM', tz, l)
export const fmtDateShort = (d: string | Date, tz: string, l: Locale = 'ar') => fmt(d, 'd/M', tz, l)
export const fmtDateTime = (d: string | Date, tz: string, l: Locale = 'ar') => fmt(d, 'EEE d MMM, h:mm a', tz, l)

/** yyyy-MM-dd of "today" in the clinic timezone */
export function todayISO(tz: string) {
  return formatInTimeZone(new Date(), tz, 'yyyy-MM-dd')
}
export function dateISO(d: Date, tz: string) {
  return formatInTimeZone(d, tz, 'yyyy-MM-dd')
}
/** Local clinic date (yyyy-MM-dd) + time (HH:mm) → UTC Date */
export function zonedToUtc(dateISO: string, timeHHmm: string, tz: string) {
  return fromZonedTime(`${dateISO}T${timeHHmm}:00`, tz)
}
/** ISO string → components in the clinic timezone */
export function utcToZonedParts(iso: string, tz: string) {
  const z = toZonedTime(new Date(iso), tz)
  return { date: format(z, 'yyyy-MM-dd'), time: format(z, 'HH:mm'), zoned: z }
}
export function addDaysISO(iso: string, n: number) {
  const [y, m, d] = iso.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d + n))
  return dt.toISOString().slice(0, 10)
}
/** Week (Saturday → Friday, as Egyptian clinics work) containing the ISO date */
export function weekDaysISO(iso: string): string[] {
  const [y, m, d] = iso.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  const start = startOfWeek(dt, { weekStartsOn: 6 })
  return Array.from({ length: 7 }, (_, i) => addDays(start, i).toISOString().slice(0, 10))
}
export function weekdayOf(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay()
}
/** "HH:mm:ss" → "h:mm a" style label */
export function timeLabel(t: string, locale: Locale = 'ar') {
  const [h, m] = t.split(':').map(Number)
  const suffix = locale === 'ar' ? (h >= 12 ? 'م' : 'ص') : (h >= 12 ? 'PM' : 'AM')
  const hh = h % 12 || 12
  return `${hh}:${String(m).padStart(2, '0')} ${suffix}`
}
export function minutesBetween(a: string, b: string) {
  return Math.round((new Date(b).getTime() - new Date(a).getTime()) / 60000)
}
