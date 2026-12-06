# Clinic SaaS — multi-tenant appointments + WhatsApp automation

A production-oriented rebuild of the single-file `medical-center-management` artifact as a
multi-tenant SaaS for small and medium clinics in Egypt. One deployment, one database, strict
per-clinic isolation enforced in PostgreSQL (Row Level Security), with WhatsApp reminders and
patient self-service (confirm / cancel / reschedule) driven by a durable job queue.

- **Stack:** React 19 + TypeScript + Vite + Tailwind 4 · Supabase (Postgres, Auth, Edge Functions, pg_cron) · Deno edge functions · Anthropic SDK (optional, intent classification only)
- **Languages:** Arabic (RTL, default) and English, switchable at runtime
- **Docs:** [`docs/ASSESSMENT.md`](docs/ASSESSMENT.md) (what was reused from the original repo), [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) (design, security model, decisions, what remains)

---

## 1. Quick start (local)

### Prerequisites

| Tool | Version used |
|---|---|
| Node.js | 22+ |
| Supabase CLI | 2.119+ |
| Docker Desktop | running (for the local Supabase stack) |
| Deno | not required (the CLI bundles the edge runtime) |

### Steps

```bash
npm install
```

```bash
cp .env.example .env.local
```

```bash
cp supabase/functions/.env.example supabase/functions/.env
```

Start the local Supabase stack (ports are configured in `supabase/config.toml` to the `544xx` range
so they do not collide with other local Supabase projects):

```bash
supabase start -x storage-api,imgproxy,vector,logflare,studio
```

Apply migrations and the demo seed (this also wipes and re-seeds the local database):

```bash
supabase db reset
```

Serve the edge functions in a second terminal (the webhook, worker and simulator):

```bash
supabase functions serve --env-file supabase/functions/.env
```

Start the web app in a third terminal:

```bash
npm run dev
```

Open <http://localhost:5173> and press **Log in as demo clinic**.

### Demo accounts (local only, created by `supabase/seed.sql`)

| Email | Password | Clinic | Role |
|---|---|---|---|
| `demo@clinic.local` | `demo1234` | Nile Medical Clinic (demo, Arabic) | owner |
| `reception@clinic.local` | `demo1234` | Nile Medical Clinic | receptionist |
| `owner@otherclinic.local` | `demo1234` | Cairo Dental Center (English) | owner |

The third account exists to verify tenant isolation: log in with it and you will only ever see
Cairo Dental Center data, and any attempt to call an RPC with a Nile Medical id fails with `forbidden`.

### What the demo lets you do

1. Dashboard with live counts from the database.
2. Doctors: add/edit doctors, specialties, working days and hours, slot duration.
3. Patients: search, add, edit, view appointment history and WhatsApp conversation.
4. Appointments: create (with free-slot picker), edit, reschedule, confirm, complete, no-show, cancel. Double booking is rejected by the database (exclusion constraint) and the UI shows a clear error.
5. Calendar: day and week views, doctor filter, click an empty slot to book.
6. WhatsApp → **Patient simulator**: pick an upcoming appointment, send the reminder, then reply as the patient (`1` confirm, `2` cancel, `3` reschedule → numbered slot list → `نعم`). Every step is persisted and visible in the inbox, the appointment history and the calendar.
7. WhatsApp → **Inbox**: conversations with status, escalations that need a human, manual replies.
8. Settings → **Plan & usage**: plan limits and monthly message counters.
9. **Reset demo data** (Settings → Plan & usage, and on the simulator page; demo clinics only) returns the seed to its initial state.

No real WhatsApp number or token is required: demo clinics use the `mock` provider, which writes
messages to the database and marks them delivered.

---

## 2. Project layout

```
src/                       React app (Vite)
  app/                     providers (Query, Auth, Clinic, i18n) and router
  components/              layout shell + UI primitives (Button, Card, Modal, Table, StatusBadge, Toast)
  features/<module>/       auth, dashboard, calendar, appointments, patients, doctors, whatsapp, settings
  lib/                     supabase client, typed queries/mutations, time helpers, i18n, generated DB types
  locales/                 ar.json / en.json (feature-local strings live in features/*/locales.ts)
supabase/
  migrations/              000100 tenancy · 000200 scheduling · 000300 whatsapp · 000400 demo · 000500 patient actions
  seed.sql                 local demo data (two clinics, three users)
  functions/_shared/       WhatsApp engine (pure TS), provider abstraction, Supabase adapter, AI classifier
  functions/whatsapp-webhook/   Meta Cloud API webhook (signature verified, idempotent)
  functions/whatsapp-worker/    drains the outbound queue (called by pg_cron every minute)
  functions/whatsapp-simulate/  demo-only: inject inbound messages / reminders through the mock provider
  tests/                   pgTAP tests (tenant isolation, authorization, booking integrity)
tests/                     Vitest tests for the conversation engine
docs/                      assessment, architecture, frontend conventions
```

---

## 3. Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Vite dev server on <http://localhost:5173> |
| `npm run build` | type-check (`tsc -b`) and production build |
| `npm run lint` | oxlint |
| `npm test` | Vitest: conversation engine (intent rules, state machine, slot offers, tampering) |
| `npm run test:db` | pgTAP via `supabase test db`: RLS isolation, RPC authorization, booking constraints |
| `npm run types` | regenerate `src/lib/database.types.ts` from the local database |

---

## 4. Environment variables

### Frontend (`.env.local`, safe to expose)

| Variable | Purpose |
|---|---|
| `VITE_SUPABASE_URL` | Supabase API URL |
| `VITE_SUPABASE_ANON_KEY` | anon key (RLS protects every table) |
| `VITE_DEMO_LOGIN` | `true` shows the one-click demo login; set `false` in production |

### Edge functions (`supabase/functions/.env` locally, `supabase secrets set` in the cloud)

| Variable | Purpose |
|---|---|
| `WORKER_SECRET` | shared secret pg_cron sends when pinging the worker; must equal `platform_settings.worker_secret` |
| `WHATSAPP_APP_SECRET` | Meta **app** secret used to verify `X-Hub-Signature-256` on every webhook POST |
| `WHATSAPP_VERIFY_TOKEN` | token Meta sends during webhook verification (GET) |
| `WHATSAPP_API_VERSION` | Graph API version, default `v21.0` |
| `ANTHROPIC_API_KEY` | optional; enables AI intent classification when rules are unsure |
| `ANTHROPIC_MODEL` | optional, default `claude-opus-5-5` |

Per-clinic WhatsApp credentials (phone number id, WABA id, permanent access token) are **not**
environment variables. They are stored per clinic in `clinic_whatsapp_configs` and
`clinic_whatsapp_secrets`; the secrets table has RLS enabled with no policies, so only the
service role (edge functions) can read tokens. The UI only ever sees `has_token` and a 4-char hint.

---

## 5. Tests

```bash
npm test
```

```bash
npm run test:db
```

The pgTAP suite impersonates real JWTs (`request.jwt.claims`) and checks, among other things:
Clinic A's owner cannot read, insert, update or RPC into Clinic B; a receptionist cannot manage
doctors or settings; overlapping bookings raise `slot_taken` (SQLSTATE 23P01); out-of-hours bookings
raise `outside_working_hours` unless overridden; audit rows carry the correct actor.

The Vitest suite runs the conversation engine against an in-memory adapter: Arabic/English
confirm/cancel/reschedule, numeric menus with Arabic-Indic digits, medical questions escalate,
unknown numbers escalate, out-of-range options re-prompt, tampered conversation context is rejected.

---

## 6. Deploying to Supabase Cloud

1. **Create a project** and link it:

   ```bash
   supabase link --project-ref <ref>
   ```

2. **Push migrations** (do not run the local seed in production):

   ```bash
   supabase db push
   ```

3. **Set function secrets**:

   ```bash
   supabase secrets set WORKER_SECRET=<random> WHATSAPP_APP_SECRET=<meta app secret> WHATSAPP_VERIFY_TOKEN=<random> ANTHROPIC_API_KEY=<optional>
   ```

4. **Deploy functions** (JWT verification flags come from `supabase/config.toml`):

   ```bash
   supabase functions deploy
   ```

5. **Point pg_cron at the worker.** Run once in the SQL editor:

   ```sql
   insert into public.platform_settings (key, value) values
     ('worker_url',    'https://<ref>.supabase.co/functions/v1/whatsapp-worker'),
     ('worker_secret', '<same value as WORKER_SECRET>')
   on conflict (key) do update set value = excluded.value;
   ```

   `clinic-enqueue-reminders` and `clinic-ping-whatsapp-worker` are scheduled every minute by the
   migration; pg_cron and pg_net must be enabled on the project (they are on Supabase by default).

6. **Create the first clinic.** Sign up a user through Supabase Auth, then as that user call
   `create_clinic(p_name, p_slug, p_name_ar, p_timezone, p_phone, p_locale)`; the caller becomes owner.
   Additional staff: `add_member_by_email(p_clinic_id, p_email, p_role)` after they have signed up.

7. **Connect a clinic's WhatsApp number** (Settings → WhatsApp):
   - provider `cloud_api`, Phone Number ID and WABA ID from Meta Business Manager;
   - paste the permanent access token (stored server-side via `set_whatsapp_credentials`);
   - in the Meta app, set the webhook callback to `https://<ref>.supabase.co/functions/v1/whatsapp-webhook`
     with your `WHATSAPP_VERIFY_TOKEN`, subscribe to `messages`;
   - reminders sent outside the 24-hour customer-service window must use an approved template:
     set the template name/language in the same tab (`reminder_template_name`).

8. **Frontend (Cloudflare Workers static assets).** `wrangler.toml` is committed; it serves `dist/`
   with single-page-app fallback. Create `.env.production.local` (gitignored) with the cloud values:

   ```bash
   printf 'VITE_SUPABASE_URL=https://<ref>.supabase.co\nVITE_SUPABASE_ANON_KEY=<anon or publishable key>\nVITE_DEMO_LOGIN=false\n' > .env.production.local
   ```

   ```bash
   npx -y wrangler@latest login
   ```

   ```bash
   npm run deploy:web
   ```

   The command prints the `*.workers.dev` URL. Any other static host works the same way: build with the
   three `VITE_*` variables and serve `dist/` with SPA fallback.

9. **Supabase Auth URL configuration** (dashboard → Authentication → URL Configuration): set the Site
   URL to the deployed origin and add it to the redirect allow-list, otherwise password-reset e-mails
   link to `localhost:3000`. Consider disabling public sign-ups until the self-signup flow exists.

---

## 7. Status and what remains

Target was ~70%: complete, demo-ready core workflows plus a SaaS-ready foundation. Implemented
and verified end to end: tenancy + RLS, doctors, patients, appointments (with conflict prevention),
calendar, dashboard, WhatsApp queue/worker/webhook/engine, reminders via pg_cron, demo mode and
reset, plans/usage/feature flags, audit log, Arabic/English UI, tests.

Not done or not verified (see [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) § "What remains"):

- Cloud API provider is implemented against the documented Graph API but has **not been exercised
  against a live Meta number** in this environment.
- Team invitations require the invitee to have signed up first (no invitation e-mail flow).
- Clinic self-signup/onboarding wizard: the backend RPC exists, the UI flow does not.
- Billing/payments: plan structure and quota enforcement exist, no payment provider.
- Finance modules of the original app (cash, commissions, doctor accounts, pricing) were
  intentionally not rebuilt.
- Doctor working-hours save is delete-then-insert from the client (not one transaction).
- AI classification path is implemented but only runs when `ANTHROPIC_API_KEY` is set; it was
  not exercised in the recorded demo runs (rules handled every case).
