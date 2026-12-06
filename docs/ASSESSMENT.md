# Repository Assessment — `abdoooo828/medical-center-management`

_Assessed 2026-12-06 before any implementation work._

## What the existing repository is

| Aspect | Finding |
| --- | --- |
| Size | 2 files: `index.html` (522 lines, 59 KB) and a short `README.md` |
| Framework | None. Vanilla JavaScript, string-template rendering (`innerHTML`), one global state object `S` |
| Language / direction | Arabic only (Egyptian dialect), `dir="rtl"`, IBM Plex Sans Arabic |
| Data layer | Claude artifact runtime database (`claude.use('db')`) with a Firestore-like `collection/doc/onSnapshot` API. **Only works when opened from claude.ai** |
| Auth | App-level users stored in the same database; passwords hashed **in the browser** with SHA-256 + salt, session kept in `sessionStorage` |
| Tenancy | Single centre. One `cfg/main` document, one `users` collection |
| Tests / build / types | None |
| Mock data | None hardcoded, but all data lives in a platform-specific store that cannot run outside claude.ai |

### Functional modules present

1. **Bookings day sheet** — per-doctor "sheet" for one day: time, patient name, phone, service, source (phone / walk-in / app such as Vezeeta), fee, discount, paid, status (`booked`, `arrived`, `done`, `noshow`, `cancel`).
2. **Room schedule (time-share)** — weekly grid of rooms × weekdays with doctor shifts; overlap check for the same room.
3. **Doctors & departments** — name, kind (clinic / lab / dental), specialty, phone, price list, accounting model (percentage vs fixed rent).
4. **Cash register & expenses**, **doctor accounts**, **booking-app commissions**, **reports/profit** — a full small-centre finance module.
5. **Users & permissions** — roles admin / reception / accountant / doctor with a permission checklist.
6. **Settings** — centre name, rooms, apps, expense categories, opening balances.

## What can be reused

- **Visual language and layout ideas.** The teal/coral palette, calm "front-desk day sheet" metaphor, KPI tiles, status colouring, pill tags, stacked tables on phones, modal dialogs, and the toolbar pattern are appropriate for a receptionist tool and are ported into a React/Tailwind component set (`src/components/ui`).
- **Domain vocabulary.** The Egyptian Arabic labels for bookings, statuses, doctors and roles seed the `ar` translation file.
- **Workflow decisions worth keeping.** Doctor-centric day view, "new booking" pre-filled with the doctor from the sheet header, a quick status dropdown on each row, and the shift/working-hours concept used to warn when a doctor has no shift on the chosen day (now enforced server-side as working hours).
- **Role model.** Admin / receptionist / doctor roles map directly onto the new `clinic_members.role` enum (owner, admin, receptionist, doctor).

## What must be replaced

| Component | Reason | Replacement |
| --- | --- | --- |
| Claude artifact DB | Platform-locked, no server-side authorisation, no constraints, no migrations | PostgreSQL (Supabase) with migrations, RLS, constraints |
| Browser-side auth and password hashing | Insecure (hash visible to clients, verification happens in the client, any client can write `users`) | Supabase Auth (GoTrue), server-verified JWTs, membership table |
| Single global config document | No tenant boundary | `clinics` table; every tenant-owned row carries `clinic_id` |
| String-template rendering, global state | Not maintainable, no typing, XSS surface | React 19 + TypeScript, TanStack Query, typed Supabase client |
| Day-document booking storage (`bk/<date>.items`) | Impossible to enforce overlap constraints or query ranges efficiently | `appointments` rows with `tstzrange` exclusion constraint |
| Shift-per-room schedule | Not needed for the first customer; rooms are an optional dimension | Doctor working hours per weekday (`doctor_working_hours`) |

## What is missing entirely

- Patients as first-class records (today a booking only stores a free-text name + phone).
- Calendar (day / week) view, rescheduling flow, availability computation.
- WhatsApp integration, reminders, conversation handling, idempotent webhooks, delivery status.
- Background jobs / scheduler.
- Multi-tenancy, onboarding, plans, usage tracking, feature flags.
- Audit log.
- English UI and language switching.
- Tests, CI, deployment story.

## Recommended implementation approach (adopted)

1. **Shared multi-tenant PostgreSQL** on Supabase. One project, one schema. `clinic_id` on every tenant row, enforced by Row Level Security through a `clinic_members` lookup. Writes go through SQL functions (`book_appointment`, `reschedule_appointment`, `cancel_appointment`) that validate working hours, overlap and tenant ownership; a GiST exclusion constraint is the last line of defence against double booking.
2. **Edge Functions (Deno/TypeScript)** for everything that talks to the outside world: WhatsApp webhook (signature verified, idempotent on `wa_message_id`), outbound worker (queue table + retries), demo simulator, and the conversation engine (deterministic first, AI classification second, escalation last). Credentials live in `clinic_whatsapp_configs` and are never selected by the frontend (RLS denies `SELECT` on the secret columns).
3. **Durable scheduling with pg_cron** inside Postgres: a SQL job enqueues due reminders into `whatsapp_outbound_jobs` every minute; the worker drains the queue. No browser timers.
4. **Provider abstraction**: `WhatsAppProvider` interface with `CloudApiProvider` and `MockProvider`. The demo clinic uses `mock`; its "sent" messages are stored exactly like real ones so the UI and reminder workflow are identical.
5. **Demo mode** is a flag on the clinic (`is_demo`). Seed data is generated relative to "today", and `reset_demo_clinic()` rebuilds it on demand. Demo data and production clinics share tables but never share a `clinic_id`.
6. **Frontend**: React 19, TypeScript, Vite, Tailwind 4 with logical properties for RTL, `react-i18next` (ar/en), TanStack Query, Supabase JS. Visual components ported from the original artifact.
7. **Finance modules (cash, doctor accounts, app commissions, reports)** are deliberately **not** rebuilt now. They are the strongest candidate for a later "Finance" module once the appointment/WhatsApp core proves itself with the pilot clinic; the schema leaves room for them (per-clinic services and prices can be attached to `doctors`).

See `docs/ARCHITECTURE.md` for the resulting design and `README.md` for setup.
