# Frontend conventions (read before writing a page)

Stack: React 19 + TypeScript (strict, `verbatimModuleSyntax`, `erasableSyntaxOnly`), Vite 8, Tailwind 4, TanStack Query 5,
react-router 7, react-i18next, Supabase JS 2, lucide-react icons, clsx, date-fns + date-fns-tz. Alias `@/` → `src/`.

## Shared modules (use, do not rewrite)
- `src/lib/supabase.ts` — `supabase` client, `errorCode(err)` (returns `slot_taken`, `outside_working_hours`, `forbidden`, `plan_limit`, `whatsapp_not_configured` or `error`), `errorMessage(err)`.
- `src/lib/types.ts` — row types (`Doctor`, `Patient`, `Appointment`, `AppointmentWithRefs`, `Conversation`, `WaMessage`, ...), `APPOINTMENT_STATUSES`, `ACTIVE_STATUSES`, `DashboardStats`, `UsageSummary`.
- `src/lib/queries.ts` — typed hooks: `useDoctors`, `useWorkingHours`, `usePatients(clinicId, search)`, `useAppointments(clinicId, fromISO, toISO, {doctorId, statuses, patientId})`, `useSlots`, `useBookAppointment`, `useRescheduleAppointment`, `useCancelAppointment`, `useSetAppointmentStatus`, `useUpdateAppointmentDetails`, `useSendReminderNow`, `useDashboardStats`, `useClinicSettings`, `useBusinessHours`, `useUsage`, `useConversations`, `useMessages`, `useWaConfig`, `useInvalidateAppointments`, and the `keys` factory. `APPOINTMENT_SELECT` is the select string for appointments with doctor/patient refs.
  If you need a hook that does not exist, create it in **your feature folder** (e.g. `src/features/doctors/api.ts`); do not edit `queries.ts`.
- `src/lib/functions.ts` — `simulateInbound(clinicId, phone, text)`, `simulateReminder(clinicId, appointmentId)`, `runWorker(clinicId)` (edge functions).
- `src/lib/time.ts` — `fmtTime/fmtDate/fmtDateShort/fmtDateTime(iso, tz, locale)`, `todayISO(tz)`, `dateISO(date, tz)`, `zonedToUtc(dateISO, 'HH:mm', tz)`, `utcToZonedParts(iso, tz)` → `{date, time}`, `addDaysISO`, `weekDaysISO(iso)` (Sat→Fri), `weekdayOf(iso)`, `timeLabel('HH:mm:ss', locale)`, `minutesBetween`.
- `src/features/auth/ClinicProvider.tsx` — `useClinic()` → `{ clinic, clinicId, tz, role, locale, canOperate, canManage, memberships }`. **Every query must be scoped by `clinicId`.**
- `src/features/auth/AuthProvider.tsx` — `useAuth()`.
- `src/components/ui/*` — `Button` (variants primary/default/danger/ghost/ok; sizes md/sm/xs; `loading`), `Card`, `CardHeader`, `Kpi`, `EmptyState`, `Spinner`, `Field`, `Input`, `Select`, `Textarea`, `Checkbox`, `Modal` (`title,onClose,children,footer,wide`), `StatusBadge`, `STATUS_STYLE`, `Tag`, `Table/Th/Td`, `useToast()` → `toast(text, 'ok'|'error'|'info')`.
- `src/features/appointments/AppointmentModal.tsx` — THE create/edit/reschedule dialog. Props: `{ mode: 'create'|'edit', appointment?: AppointmentWithRefs, defaults?: {doctorId, dateISO, time, patientId}, onClose, onSaved? }`. Reuse it everywhere; never build another booking form.

## Rules
- Arabic is the default and the UI is RTL. Use Tailwind **logical** utilities (`ms-`, `me-`, `ps-`, `pe-`, `start-`, `end-`, `text-start`) — never `ml-/mr-/left-/right-`.
- All user-visible strings go through `t('...')`. Existing keys live in `src/locales/ar.json` / `en.json` (namespaces `common`, `nav`, `status`, `dashboard`, `doctors`, `patients`, `appointments`, `calendar`, `whatsapp`, `settings`, `errors`). **Do not edit those two JSON files** (other agents are working concurrently). For extra keys create `src/features/<feature>/locales.ts`:
  ```ts
  import i18n from '@/lib/i18n'
  i18n.addResourceBundle('ar', 'translation', { doctors: { myKey: '...' } }, true, true)
  i18n.addResourceBundle('en', 'translation', { doctors: { myKey: '...' } }, true, true)
  ```
  and import it once from your page (`import './locales'`).
- Times: store/compare UTC ISO strings; display with the clinic `tz` from `useClinic()`.
- Writes to appointments go through the RPC hooks only (RLS blocks direct inserts/updates). Doctors, working hours, patients, clinic settings, business hours, whatsapp config, members can be written directly with `supabase.from(...)` (RLS allows owner/admin; patients also receptionist).
- Map RPC errors with `errorCode()` to `t('errors.<code>')`, else `errorMessage()`.
- Keep buttons functional: no placeholders. Hide/disable write actions when `!canOperate` (or `!canManage` for admin-only).
- Mobile: tables should remain usable (wrap cells, hide secondary columns with `hidden sm:table-cell`).
- Verify with `npx tsc -b` (type-check) and `npm run build`. Do not start a dev server on port 5173 and do not use browser tools (the maintainer runs the app and verifies visually). Do not run `supabase db reset`, do not edit anything under `supabase/`, `src/lib/`, `src/components/`, `src/app/`, or other features' folders. If you need a schema/RPC change, describe it in your final report instead.
- Local DB for read-only checks: `PGPASSWORD=postgres psql -h 127.0.0.1 -p 54422 -U postgres -d postgres`. Demo clinic id `aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa` (timezone Africa/Cairo), second clinic `bbbbbbbb-…`.
