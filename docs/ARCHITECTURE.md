# Architecture

This document records how the system is built, where the security boundaries are, the decisions
taken while building it, and exactly what remains.

## 1. Shape

```
Browser (React, anon key, user JWT)
   │  PostgREST reads (RLS)            │  RPC writes (SECURITY DEFINER, authz inside)
   ▼                                   ▼
PostgreSQL ── RLS on every tenant table ── app.* helper functions ── audit triggers
   │  pg_cron (every minute)
   ├─ enqueue_due_reminders()  → whatsapp_outbound_jobs
   └─ app.ping_worker()        → pg_net POST → Edge Function whatsapp-worker
                                                  │ claim_outbound_jobs (SKIP LOCKED)
                                                  ▼
                                   WhatsAppProvider (mock | cloud_api) → Meta Graph API
Meta → Edge Function whatsapp-webhook (HMAC verified, idempotent) → _shared/engine → RPCs
Demo UI → Edge Function whatsapp-simulate (user JWT, mock provider only) → same engine
```

One deployment, one database. Every tenant-owned row carries `clinic_id`.

## 2. Tenant isolation

- **RLS on every table.** Policies call `app.is_member(clinic_id)` / `app.can_operate` /
  `app.can_manage`, which read memberships from `clinic_members` using `auth.uid()`.
- **Composite foreign keys** `(doctor_id, clinic_id)` and `(patient_id, clinic_id)` on
  `appointments` make it impossible to attach Clinic B's doctor to Clinic A's appointment even
  if a policy were wrong.
- **No direct writes to appointments.** There are no insert/update policies; all changes go
  through RPCs (`book_appointment`, `reschedule_appointment`, `cancel_appointment`,
  `set_appointment_status`, `update_appointment_details`) that re-check membership, role,
  working hours, lead time and overlap.
- **Privilege check is explicit.** `app.is_privileged()` is true only for the `service_role`
  JWT or a direct superuser session. It deliberately does *not* use `current_user`, because
  inside a SECURITY DEFINER function that is always `postgres` (this was a real bug found and
  fixed during development; pgTAP now covers it).
- **Secrets table** `clinic_whatsapp_secrets` and `platform_settings` have RLS with no policies:
  only the service role can read them. The frontend gets `whatsapp_credentials_status()` →
  `{has_token, token_hint}`.
- **Edge functions** that act on behalf of a user create a Supabase client with the caller's JWT
  and let RLS decide; the worker and webhook use the service role but always scope by the
  clinic resolved from the job or from Meta's `phone_number_id`.

Verified by `supabase/tests/001_tenant_isolation.test.sql` (28 assertions) and manually in the UI
with the second clinic.

## 3. Scheduling integrity

- `appointments` has a GiST **exclusion constraint** on `(doctor_id =, tstzrange(starts_at, ends_at) &&)`
  for rows whose status is not `cancelled`/`no_show`. Double booking is impossible at the storage
  layer regardless of code path; the RPCs convert SQLSTATE 23P01 into `slot_taken:` for the UI.
- `get_available_slots(doctor, date, duration, exclude_appointment, respect_lead_time)` builds the
  grid from `doctor_working_hours`, the clinic's `slot_step_minutes`, `min_booking_lead_minutes`,
  and subtracts existing bookings. The same function feeds the UI picker and the WhatsApp
  reschedule offers, so both see identical availability.
- Staff may book outside working hours with an explicit override; patients never can.
- Every change writes an `appointment_events` row with `actor_type` (`user`, `patient`, `system`)
  derived from the JWT or a per-transaction GUC set by the patient RPCs.

## 4. WhatsApp pipeline

**Outbound.** `whatsapp_outbound_jobs` is the durable queue. Producers: `enqueue_due_reminders()`
(idempotent per `(appointment_id, hours_before)`), engine replies, manual inbox replies.
`claim_outbound_jobs` uses `FOR UPDATE SKIP LOCKED`; `fail_outbound_job` applies exponential
backoff and marks the job dead after 5 attempts; `app.release_stale_jobs` recovers crashed workers.
pg_cron pings the worker every minute, so no browser timers or in-memory schedulers are involved.

**Inbound.** The webhook verifies `X-Hub-Signature-256` with the platform app secret, stores the
raw event keyed by Meta's message id (`whatsapp_webhook_events.provider_event_id` unique → exact
once processing), resolves the clinic from `metadata.phone_number_id`, records the message, then
runs the engine. Status callbacks (`sent`/`delivered`/`read`/`failed`) update `whatsapp_messages`.

**Engine** (`supabase/functions/_shared/engine.ts`) is pure TypeScript over an `EngineAdapter`
interface, which is why it is unit-tested in Vitest with an in-memory adapter and runs unchanged in
Deno. It is a small state machine per conversation: `idle → awaiting_confirmation →
awaiting_reschedule_choice → awaiting_reschedule_confirm`, with `escalated` as the hand-off state.
Rules (`intents.ts`) handle Arabic/English/Egyptian dialect and Arabic-Indic digits; the AI
classifier is consulted only when rule confidence is low *and* the clinic's plan has `ai_replies`.

**AI boundary.** The classifier returns a structured `{intent, confidence, option?, preference?}`
via `messages.parse` with a Zod schema. It never writes to the database, never sees anything beyond
the current message and a short state summary, and never generates free-form replies that could
contain medical advice: every patient-facing text comes from `templates.ts`. Medical questions are
escalated to staff by rule before the AI is ever asked.

**Providers.** `MockProvider` (demo) and `CloudApiProvider` (Graph API text + template messages)
implement the same interface. Which one is used is a per-clinic column, so a demo clinic and a
production clinic coexist in the same database.

## 5. SaaS foundations

- `plans` (trial / starter / growth) with `max_doctors`, `max_monthly_messages`, `features` jsonb.
- `clinics.plan_code`, `subscription_status`, `trial_ends_at`.
- `usage_counters` per clinic per month per metric; `app.increment_usage` is called by the
  worker/engine; `app.message_quota_remaining` gates outbound sends.
- `app.enforce_doctor_limit` trigger raises `plan_limit:` when adding a doctor past the plan limit.
- `app.clinic_has_feature(clinic, 'ai_replies')` is the feature-flag primitive.
- Onboarding primitives: `create_clinic` (caller becomes owner, default business hours),
  `add_member_by_email`, `my_memberships` view.

## 6. Frontend

Feature folders under `src/features/*`, shared primitives under `src/components/ui`, all data
access through `src/lib/queries.ts` (TanStack Query hooks keyed by clinic). Supabase errors are
mapped by prefix (`slot_taken`, `outside_working_hours`, `forbidden`, `plan_limit`) to localized
messages. Arabic is the default locale with `dir="rtl"`; layout uses logical Tailwind utilities so
the same components render correctly in both directions. Visual tokens (teal/coral palette, IBM
Plex Sans Arabic, day-sheet layout, status vocabulary) were ported from the original artifact.

## 7. Decisions taken independently

| Decision | Why |
|---|---|
| Rebuild instead of extending the original `index.html` | It was a vanilla-JS Claude artifact using a browser-side pseudo-database and client-side password hashing; nothing in it could become a multi-tenant, RLS-protected backend. Visual language and domain vocabulary were kept. |
| Shared DB + RLS rather than schema-per-tenant | Spec requirement, and it keeps migrations, cron and functions single-instance for ~50 clinics. |
| RPC-only writes for appointments | Lets Postgres hold all invariants (overlap, hours, ownership, audit) in one place used by UI, webhook and demo alike. |
| pg_cron + pg_net ping instead of an external scheduler | Available on Supabase out of the box, durable, no extra infrastructure for a pilot. |
| One Meta app, per-clinic numbers | Webhook signature is app-level; clinics still own their numbers and tokens. |
| AI only classifies | Spec requirement; also keeps every patient-visible sentence reviewable and template-based. |
| Finance modules not rebuilt | Out of scope for the appointments/WhatsApp pilot; noted in the assessment. |
| Two seeded clinics, one of them non-Arabic | Needed for isolation tests and to prove the UI works in both languages. |
| Local Supabase on `544xx` ports | Another Supabase project was already running on the default ports on the dev machine. |

## 8. What remains

| Area | State | What is left |
|---|---|---|
| Live Cloud API | implemented, not live-tested | Exercise against a real Meta test number; confirm template payload shape and status callbacks. |
| Clinic self-signup | RPC exists | Sign-up page that calls `create_clinic`, slug availability check, trial start. |
| Team invitations | by e-mail of existing users | Invitation tokens + e-mail; today the invitee must sign up first. |
| Billing | plan/limits/usage only | Payment provider, invoices, plan changes with proration. |
| Working-hours editor | works | Move delete-then-insert into one RPC so a failed save cannot leave partial hours. |
| `clinic_members → profiles` | no FK | Add FK once profiles are guaranteed for every auth user in production (trigger exists). |
| Doctor phone | free text | Enforce E.164 like patients. |
| Observability | console logs in functions | Structured logs, alerting on dead jobs (`whatsapp_outbound_jobs.status = 'dead'`). |
| Backups/retention | none configured | Message retention policy for `whatsapp_messages`. |
