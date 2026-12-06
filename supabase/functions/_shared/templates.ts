import type { AppointmentSummary, ClinicContext, Locale } from './types.ts'

/** Format an ISO instant in the clinic timezone, Latin digits, localized day names. */
export function fmtDateTime(iso: string, tz: string, locale: Locale): string {
  const d = new Date(iso)
  const loc = locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB'
  const day = new Intl.DateTimeFormat(loc, { timeZone: tz, weekday: 'long', day: 'numeric', month: 'long' }).format(d)
  const time = new Intl.DateTimeFormat(loc, { timeZone: tz, hour: 'numeric', minute: '2-digit', hour12: true }).format(d)
  return locale === 'ar' ? `${day} الساعة ${time}` : `${day} at ${time}`
}
export function fmtTime(iso: string, tz: string, locale: Locale): string {
  const loc = locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB'
  return new Intl.DateTimeFormat(loc, { timeZone: tz, hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(iso))
}
export function fmtDay(iso: string, tz: string, locale: Locale): string {
  const loc = locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB'
  return new Intl.DateTimeFormat(loc, { timeZone: tz, weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(iso))
}
/** yyyy-mm-dd of an instant in a timezone */
export function localDate(iso: string | Date, tz: string): string {
  const d = typeof iso === 'string' ? new Date(iso) : iso
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(d)
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? ''
  return `${get('year')}-${get('month')}-${get('day')}`
}
export function localHour(iso: string, tz: string): number {
  return Number(new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: 'numeric', hour12: false }).format(new Date(iso)))
}
export function addDaysLocal(yyyymmdd: string, n: number): string {
  const [y, m, d] = yyyymmdd.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10)
}

type T = Record<string, (p: Record<string, string>) => string>

const ar: T = {
  reminder: (p) => `مرحبًا ${p.patient} 👋\nتذكير بموعدك في ${p.clinic} مع ${p.doctor}\n📅 ${p.when}\n\nللتأكيد اكتب 1\nللإلغاء اكتب 2\nلتغيير الموعد اكتب 3`,
  reminder_confirmed: (p) => `مرحبًا ${p.patient} 👋\nنذكّرك بموعدك المؤكد في ${p.clinic} مع ${p.doctor}\n📅 ${p.when}\n\nلو احتجت تغيير الموعد اكتب 3، وللإلغاء اكتب 2.`,
  confirmed: (p) => `تم تأكيد موعدك مع ${p.doctor} يوم ${p.when} ✅\nنراك في ${p.clinic}.`,
  cancelled: (p) => `تم إلغاء موعدك مع ${p.doctor} يوم ${p.when}.\nلو حابب تحجز موعد جديد، اكتب "موعد جديد" أو تواصل مع العيادة.`,
  offer_slots: (p) => `تمام. دي أقرب المواعيد المتاحة مع ${p.doctor}:\n${p.options}\n\nاكتب رقم الموعد المناسب لك، أو اكتب "إلغاء" لو حابب تلغي الموعد.`,
  no_slots: (p) => `للأسف مفيش مواعيد متاحة مع ${p.doctor} خلال الأيام الجاية. فريق ${p.clinic} هيتواصل معاك لترتيب موعد مناسب.`,
  confirm_reschedule: (p) => `تحب نغيّر موعدك إلى:\n📅 ${p.when}\nمع ${p.doctor}؟\n\nاكتب "نعم" للتأكيد أو "لا" لاختيار وقت آخر.`,
  rescheduled: (p) => `تم تغيير موعدك ✅\n📅 ${p.when}\nمع ${p.doctor} في ${p.clinic}. نراك قريبًا.`,
  slot_taken: () => `للأسف الموعد ده اتحجز للتو. دي مواعيد تانية متاحة:`,
  pick_again: () => `تمام، اختار رقم موعد تاني من القائمة:`,
  invalid_option: (p) => `من فضلك اكتب رقم من 1 إلى ${p.count} لاختيار الموعد، أو اكتب "إلغاء".`,
  no_appointment: (p) => `مش لاقيين موعد قادم مرتبط برقمك في ${p.clinic}. فريق العيادة هيتواصل معاك للمساعدة.`,
  unknown_patient: (p) => `أهلًا بك في ${p.clinic}. رقمك مش مسجل عندنا بعد، وفريق العيادة هيتواصل معاك في أقرب وقت.`,
  escalated: (p) => `وصلتنا رسالتك، وهيتواصل معاك فريق ${p.clinic} في أقرب وقت للرد على استفسارك.${p.note ? `\n${p.note}` : ''}`,
  medical: (p) => `لأسباب تخص سلامتك، الأسئلة الطبية بيرد عليها الطبيب أو فريق ${p.clinic} مباشرة. تم تحويل رسالتك للعيادة وهيتواصلوا معاك.`,
  greeting: (p) => `أهلًا بك في ${p.clinic} 👋\nأقدر أساعدك في تأكيد موعدك أو إلغائه أو تغييره. ${p.hint}`,
  greeting_hint_has_appt: (p) => `موعدك القادم: ${p.when} مع ${p.doctor}.\nللتأكيد اكتب 1، للإلغاء 2، لتغيير الموعد 3.`,
  greeting_hint_none: () => `لو عايز تحجز موعد جديد تواصل مع العيادة.`,
  thanks: () => `العفو، في خدمتك دايمًا 🌿`,
  already_cancelled: (p) => `الموعد ده ملغي بالفعل. لو حابب تحجز موعد جديد تواصل مع ${p.clinic}.`,
}

const en: T = {
  reminder: (p) => `Hello ${p.patient} 👋\nReminder of your appointment at ${p.clinic} with ${p.doctor}\n📅 ${p.when}\n\nReply 1 to confirm\nReply 2 to cancel\nReply 3 to reschedule`,
  reminder_confirmed: (p) => `Hello ${p.patient} 👋\nA reminder of your confirmed appointment at ${p.clinic} with ${p.doctor}\n📅 ${p.when}\n\nReply 3 to reschedule or 2 to cancel.`,
  confirmed: (p) => `Your appointment with ${p.doctor} on ${p.when} is confirmed ✅\nSee you at ${p.clinic}.`,
  cancelled: (p) => `Your appointment with ${p.doctor} on ${p.when} has been cancelled.\nTo book again, reply "new appointment" or contact the clinic.`,
  offer_slots: (p) => `Sure. Here are the nearest available times with ${p.doctor}:\n${p.options}\n\nReply with the number of the time you prefer, or "cancel" to cancel the appointment.`,
  no_slots: (p) => `Unfortunately there are no available times with ${p.doctor} in the coming days. The ${p.clinic} team will contact you to arrange one.`,
  confirm_reschedule: (p) => `Move your appointment to:\n📅 ${p.when}\nwith ${p.doctor}?\n\nReply "yes" to confirm or "no" to pick another time.`,
  rescheduled: (p) => `Your appointment has been moved ✅\n📅 ${p.when}\nwith ${p.doctor} at ${p.clinic}. See you soon.`,
  slot_taken: () => `Sorry, that time was just taken. Here are other available times:`,
  pick_again: () => `No problem, pick another number from the list:`,
  invalid_option: (p) => `Please reply with a number from 1 to ${p.count} to choose a time, or "cancel".`,
  no_appointment: (p) => `We couldn't find an upcoming appointment linked to your number at ${p.clinic}. The clinic team will contact you to help.`,
  unknown_patient: (p) => `Welcome to ${p.clinic}. Your number isn't registered with us yet; the clinic team will contact you shortly.`,
  escalated: (p) => `We received your message. The ${p.clinic} team will get back to you shortly.${p.note ? `\n${p.note}` : ''}`,
  medical: (p) => `For your safety, medical questions are answered directly by the doctor or the ${p.clinic} team. Your message has been forwarded to the clinic.`,
  greeting: (p) => `Welcome to ${p.clinic} 👋\nI can help you confirm, cancel or reschedule your appointment. ${p.hint}`,
  greeting_hint_has_appt: (p) => `Your next appointment: ${p.when} with ${p.doctor}.\nReply 1 to confirm, 2 to cancel, 3 to reschedule.`,
  greeting_hint_none: () => `To book a new appointment please contact the clinic.`,
  thanks: () => `You're welcome 🌿`,
  already_cancelled: (p) => `That appointment is already cancelled. To book again, please contact ${p.clinic}.`,
}

export function t(locale: Locale, key: keyof typeof ar, params: Record<string, string> = {}): string {
  const dict = locale === 'ar' ? ar : en
  return (dict[key] ?? en[key])(params)
}

export function appointmentParams(ctx: ClinicContext, a: AppointmentSummary, locale: Locale, patientName = '') {
  return { clinic: ctx.name, doctor: a.doctorName, when: fmtDateTime(a.startsAt, ctx.timezone, locale), patient: patientName }
}

export function renderOptions(slots: string[], tz: string, locale: Locale): string {
  return slots.map((s, i) => `${i + 1}) ${fmtDateTime(s, tz, locale)}`).join('\n')
}

/** Reminder text; a different template when the appointment is already confirmed. */
export function renderReminder(ctx: ClinicContext, a: AppointmentSummary, patientName: string, locale: Locale): string {
  const p = appointmentParams(ctx, a, locale, patientName)
  return t(locale, a.status === 'confirmed' ? 'reminder_confirmed' : 'reminder', p)
}
