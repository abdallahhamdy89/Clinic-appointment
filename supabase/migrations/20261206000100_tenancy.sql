-- ============================================================================
-- 0100  Extensions, helper schema, tenancy (clinics, plans, members), RLS base
-- ============================================================================

create extension if not exists pgcrypto;
create extension if not exists btree_gist;
create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Internal helpers live in `app` (not exposed through the REST API).
create schema if not exists app;
grant usage on schema app to authenticated, anon, service_role;

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
create type public.member_role as enum ('owner', 'admin', 'receptionist', 'doctor');
create type public.appointment_status as enum (
  'scheduled', 'pending_confirmation', 'confirmed', 'cancelled', 'completed', 'no_show'
);
create type public.appointment_source as enum ('reception', 'whatsapp', 'demo', 'system');
create type public.actor_type as enum ('user', 'patient', 'system');
create type public.whatsapp_provider as enum ('mock', 'cloud_api');
create type public.message_direction as enum ('inbound', 'outbound');
create type public.message_status as enum (
  'queued', 'sent', 'delivered', 'read', 'failed', 'received'
);
create type public.job_status as enum ('pending', 'processing', 'done', 'failed', 'dead');
create type public.conversation_state as enum (
  'idle', 'awaiting_confirmation', 'awaiting_reschedule_choice',
  'awaiting_reschedule_confirm', 'escalated'
);
create type public.reminder_status as enum ('pending', 'sent', 'failed', 'skipped');
create type public.subscription_status as enum ('trial', 'active', 'past_due', 'cancelled');

-- Range over time-of-day, used for working-hour overlap constraints
create type public.timerange as range (subtype = time);

-- ---------------------------------------------------------------------------
-- Generic triggers
-- ---------------------------------------------------------------------------
create or replace function app.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- Plans (subscription structure; billing is added later)
-- ---------------------------------------------------------------------------
create table public.plans (
  code                       text primary key,
  name                       text not null,
  name_ar                    text not null,
  monthly_price_egp          numeric(10,2) not null default 0,
  max_doctors                int not null,
  max_monthly_messages       int not null,
  features                   jsonb not null default '{}'::jsonb,
  is_public                  boolean not null default true,
  created_at                 timestamptz not null default now()
);

insert into public.plans (code, name, name_ar, monthly_price_egp, max_doctors, max_monthly_messages, features) values
  ('trial',   'Trial',   'تجريبي', 0,    3,  300,   '{"whatsapp": true, "ai_replies": true, "calendar_week": true}'),
  ('starter', 'Starter', 'أساسي',  499,  5,  2000,  '{"whatsapp": true, "ai_replies": false, "calendar_week": true}'),
  ('growth',  'Growth',  'نمو',    1299, 20, 10000, '{"whatsapp": true, "ai_replies": true, "calendar_week": true}');

-- ---------------------------------------------------------------------------
-- Clinics (tenants)
-- ---------------------------------------------------------------------------
create table public.clinics (
  id                   uuid primary key default gen_random_uuid(),
  slug                 text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,48}$'),
  name                 text not null check (length(name) between 2 and 120),
  name_ar              text,
  phone                text,
  address              text,
  timezone             text not null default 'Africa/Cairo',
  default_locale       text not null default 'ar' check (default_locale in ('ar', 'en')),
  is_demo              boolean not null default false,
  plan_code            text not null default 'trial' references public.plans(code),
  subscription_status  public.subscription_status not null default 'trial',
  trial_ends_at        timestamptz not null default now() + interval '30 days',
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);
create trigger clinics_touch before update on public.clinics
  for each row execute function app.touch_updated_at();

-- Per-clinic behaviour settings (1:1 with clinics)
create table public.clinic_settings (
  clinic_id                     uuid primary key references public.clinics(id) on delete cascade,
  default_appointment_minutes   int not null default 30 check (default_appointment_minutes between 5 and 240),
  slot_step_minutes             int not null default 15 check (slot_step_minutes between 5 and 120),
  min_booking_lead_minutes      int not null default 60 check (min_booking_lead_minutes >= 0),
  reminders_enabled             boolean not null default true,
  reminder_hours_before         int[] not null default '{24}',
  reminder_window_minutes       int not null default 180 check (reminder_window_minutes between 15 and 1440),
  reschedule_lookahead_days     int not null default 7 check (reschedule_lookahead_days between 1 and 60),
  max_reschedule_options        int not null default 4 check (max_reschedule_options between 2 and 8),
  whatsapp_language             text not null default 'ar' check (whatsapp_language in ('ar', 'en')),
  escalation_note               text,
  updated_at                    timestamptz not null default now()
);
create trigger clinic_settings_touch before update on public.clinic_settings
  for each row execute function app.touch_updated_at();

-- Business hours per weekday (0 = Sunday … 6 = Saturday), local clinic time
create table public.clinic_business_hours (
  id          uuid primary key default gen_random_uuid(),
  clinic_id   uuid not null references public.clinics(id) on delete cascade,
  weekday     smallint not null check (weekday between 0 and 6),
  opens_at    time not null,
  closes_at   time not null,
  is_closed   boolean not null default false,
  unique (clinic_id, weekday),
  check (is_closed or closes_at > opens_at)
);

-- ---------------------------------------------------------------------------
-- Users: profiles + clinic memberships
-- ---------------------------------------------------------------------------
create table public.profiles (
  user_id           uuid primary key references auth.users(id) on delete cascade,
  full_name         text not null default '',
  phone             text,
  preferred_locale  text not null default 'ar' check (preferred_locale in ('ar', 'en')),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create trigger profiles_touch before update on public.profiles
  for each row execute function app.touch_updated_at();

-- Auto-create a profile for every auth user
create or replace function app.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (user_id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', ''))
  on conflict (user_id) do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function app.handle_new_user();

create table public.clinic_members (
  id          uuid primary key default gen_random_uuid(),
  clinic_id   uuid not null references public.clinics(id) on delete cascade,
  user_id     uuid not null references auth.users(id) on delete cascade,
  role        public.member_role not null default 'receptionist',
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (clinic_id, user_id)
);
create index clinic_members_user_idx on public.clinic_members(user_id) where is_active;
create trigger clinic_members_touch before update on public.clinic_members
  for each row execute function app.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Authorization helpers (SECURITY DEFINER so RLS on clinic_members does not recurse)
-- ---------------------------------------------------------------------------
-- Privileged = service-role JWT (edge functions / worker), or a direct superuser
-- session with no JWT at all (pg_cron, psql as postgres). NEVER current_user:
-- inside SECURITY DEFINER functions current_user is the function owner.
create or replace function app.is_privileged()
returns boolean language sql stable as $$
  select coalesce(auth.role(), '') = 'service_role'
      or (auth.role() is null and session_user in ('postgres', 'supabase_admin'));
$$;

create or replace function app.user_clinic_ids()
returns setof uuid language sql stable security definer set search_path = '' as $$
  select clinic_id from public.clinic_members
  where user_id = auth.uid() and is_active;
$$;

create or replace function app.is_member(p_clinic_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.clinic_members
    where clinic_id = p_clinic_id and user_id = auth.uid() and is_active
  );
$$;

create or replace function app.member_role(p_clinic_id uuid)
returns public.member_role language sql stable security definer set search_path = '' as $$
  select role from public.clinic_members
  where clinic_id = p_clinic_id and user_id = auth.uid() and is_active;
$$;

create or replace function app.has_role(p_clinic_id uuid, p_roles public.member_role[])
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.clinic_members
    where clinic_id = p_clinic_id and user_id = auth.uid() and is_active
      and role = any (p_roles)
  );
$$;

-- "Can manage" = owner/admin ; "can operate" = owner/admin/receptionist
create or replace function app.can_manage(p_clinic_id uuid)
returns boolean language sql stable as $$
  select app.is_privileged() or app.has_role(p_clinic_id, '{owner,admin}'::public.member_role[]);
$$;

create or replace function app.can_operate(p_clinic_id uuid)
returns boolean language sql stable as $$
  select app.is_privileged() or app.has_role(p_clinic_id, '{owner,admin,receptionist}'::public.member_role[]);
$$;

create or replace function app.assert_operate(p_clinic_id uuid)
returns void language plpgsql stable as $$
begin
  if not app.can_operate(p_clinic_id) then
    raise exception 'forbidden: not allowed to operate on this clinic' using errcode = '42501';
  end if;
end $$;

create or replace function app.assert_manage(p_clinic_id uuid)
returns void language plpgsql stable as $$
begin
  if not app.can_manage(p_clinic_id) then
    raise exception 'forbidden: admin role required' using errcode = '42501';
  end if;
end $$;

create or replace function app.clinic_has_feature(p_clinic_id uuid, p_feature text)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((p.features ->> p_feature)::boolean, false)
  from public.clinics c join public.plans p on p.code = c.plan_code
  where c.id = p_clinic_id;
$$;

-- ---------------------------------------------------------------------------
-- RLS: tenancy tables
-- ---------------------------------------------------------------------------
alter table public.plans enable row level security;
alter table public.clinics enable row level security;
alter table public.clinic_settings enable row level security;
alter table public.clinic_business_hours enable row level security;
alter table public.profiles enable row level security;
alter table public.clinic_members enable row level security;

create policy plans_read on public.plans for select to authenticated using (true);

create policy clinics_select on public.clinics for select to authenticated
  using (app.is_member(id));
create policy clinics_update on public.clinics for update to authenticated
  using (app.can_manage(id)) with check (app.can_manage(id));
-- Inserts happen only through create_clinic()

create policy clinic_settings_select on public.clinic_settings for select to authenticated
  using (app.is_member(clinic_id));
create policy clinic_settings_write on public.clinic_settings for update to authenticated
  using (app.can_manage(clinic_id)) with check (app.can_manage(clinic_id));

create policy business_hours_select on public.clinic_business_hours for select to authenticated
  using (app.is_member(clinic_id));
create policy business_hours_all on public.clinic_business_hours for all to authenticated
  using (app.can_manage(clinic_id)) with check (app.can_manage(clinic_id));

create policy profiles_self_select on public.profiles for select to authenticated
  using (user_id = auth.uid()
         or exists (select 1 from public.clinic_members m
                    where m.user_id = profiles.user_id
                      and m.clinic_id in (select app.user_clinic_ids())));
create policy profiles_self_update on public.profiles for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy members_select on public.clinic_members for select to authenticated
  using (app.is_member(clinic_id));
create policy members_manage on public.clinic_members for all to authenticated
  using (app.can_manage(clinic_id)) with check (app.can_manage(clinic_id));

-- ---------------------------------------------------------------------------
-- Onboarding RPCs
-- ---------------------------------------------------------------------------
create or replace function public.create_clinic(
  p_name text, p_slug text, p_name_ar text default null,
  p_timezone text default 'Africa/Cairo', p_phone text default null, p_locale text default 'ar'
) returns public.clinics
language plpgsql security definer set search_path = '' as $$
declare
  v_clinic public.clinics;
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'authentication required' using errcode = '28000';
  end if;
  insert into public.clinics (name, name_ar, slug, timezone, phone, default_locale)
  values (p_name, p_name_ar, p_slug, p_timezone, p_phone, p_locale)
  returning * into v_clinic;

  insert into public.clinic_settings (clinic_id) values (v_clinic.id);
  insert into public.clinic_business_hours (clinic_id, weekday, opens_at, closes_at, is_closed)
  select v_clinic.id, d, '10:00', '22:00', d = 5 from generate_series(0, 6) d; -- Friday closed by default
  insert into public.clinic_members (clinic_id, user_id, role) values (v_clinic.id, v_uid, 'owner');
  return v_clinic;
end $$;

-- Add an existing auth user to a clinic by email (invitation emails are a later step)
create or replace function public.add_member_by_email(
  p_clinic_id uuid, p_email text, p_role public.member_role default 'receptionist'
) returns public.clinic_members
language plpgsql security definer set search_path = '' as $$
declare
  v_user_id uuid;
  v_member public.clinic_members;
begin
  perform app.assert_manage(p_clinic_id);
  if p_role = 'owner' then
    raise exception 'cannot assign owner role through this function' using errcode = '22023';
  end if;
  select id into v_user_id from auth.users where lower(email) = lower(p_email);
  if v_user_id is null then
    raise exception 'no user with that email exists yet' using errcode = 'P0002';
  end if;
  insert into public.clinic_members (clinic_id, user_id, role)
  values (p_clinic_id, v_user_id, p_role)
  on conflict (clinic_id, user_id) do update set role = excluded.role, is_active = true
  returning * into v_member;
  return v_member;
end $$;

-- Convenience view for the frontend: clinics the caller belongs to, with role
create or replace view public.my_memberships
with (security_invoker = true) as
  select m.id as membership_id, m.role, m.is_active,
         c.id as clinic_id, c.name, c.name_ar, c.slug, c.timezone, c.default_locale,
         c.is_demo, c.plan_code, c.subscription_status, c.trial_ends_at
  from public.clinic_members m
  join public.clinics c on c.id = m.clinic_id
  where m.user_id = auth.uid() and m.is_active;

grant select on public.my_memberships to authenticated;
