-- ============================================================================
-- 0300  WhatsApp integration: per-clinic config, conversations, messages,
--       idempotent webhook events, durable outbound queue, reminders, usage
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Platform settings (service-role only; used by pg_cron to reach the worker)
-- ---------------------------------------------------------------------------
create table public.platform_settings (
  key         text primary key,
  value       text not null,
  updated_at  timestamptz not null default now()
);
alter table public.platform_settings enable row level security;  -- no policies: service role / postgres only

create or replace function app.setting(p_key text)
returns text language sql stable security definer set search_path = '' as $$
  select value from public.platform_settings where key = p_key;
$$;

-- ---------------------------------------------------------------------------
-- Per-clinic WhatsApp configuration (non-secret) + secrets (service role only)
-- ---------------------------------------------------------------------------
create table public.clinic_whatsapp_configs (
  clinic_id               uuid primary key references public.clinics(id) on delete cascade,
  provider                public.whatsapp_provider not null default 'mock',
  phone_number_id         text,          -- Cloud API phone_number_id (maps inbound webhooks to the clinic)
  display_phone_number    text,
  waba_id                 text,
  is_active               boolean not null default true,
  last_verified_at        timestamptz,
  updated_at              timestamptz not null default now(),
  unique (phone_number_id)
);
create trigger wa_config_touch before update on public.clinic_whatsapp_configs
  for each row execute function app.touch_updated_at();

create table public.clinic_whatsapp_secrets (
  clinic_id     uuid primary key references public.clinics(id) on delete cascade,
  access_token  text not null,
  updated_at    timestamptz not null default now()
);

alter table public.clinic_whatsapp_configs enable row level security;
alter table public.clinic_whatsapp_secrets enable row level security;   -- no policies on purpose

create policy wa_config_select on public.clinic_whatsapp_configs for select to authenticated
  using (app.is_member(clinic_id));
create policy wa_config_write on public.clinic_whatsapp_configs for all to authenticated
  using (app.can_manage(clinic_id)) with check (app.can_manage(clinic_id));

-- Admins store the token through this RPC; nothing ever returns it to a client.
create or replace function public.set_whatsapp_credentials(p_clinic_id uuid, p_access_token text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app.assert_manage(p_clinic_id);
  if p_access_token is null or length(trim(p_access_token)) < 20 then
    raise exception 'access token looks invalid' using errcode = '22023';
  end if;
  insert into public.clinic_whatsapp_secrets (clinic_id, access_token)
  values (p_clinic_id, trim(p_access_token))
  on conflict (clinic_id) do update set access_token = excluded.access_token, updated_at = now();
end $$;

create or replace function public.whatsapp_credentials_status(p_clinic_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v text;
begin
  if not (app.is_privileged() or app.is_member(p_clinic_id)) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select access_token into v from public.clinic_whatsapp_secrets where clinic_id = p_clinic_id;
  return jsonb_build_object('has_token', v is not null, 'token_hint', case when v is not null then '…' || right(v, 4) end);
end $$;

-- ---------------------------------------------------------------------------
-- Conversations & messages
-- ---------------------------------------------------------------------------
create table public.whatsapp_conversations (
  id                 uuid primary key default gen_random_uuid(),
  clinic_id          uuid not null references public.clinics(id) on delete cascade,
  patient_id         uuid references public.patients(id) on delete set null,
  phone              text not null,
  state              public.conversation_state not null default 'idle',
  context            jsonb not null default '{}'::jsonb,   -- engine state: offered slots, pending appointment, etc.
  appointment_id     uuid references public.appointments(id) on delete set null,
  escalated_at       timestamptz,
  escalation_reason  text,
  resolved_at        timestamptz,
  last_inbound_at    timestamptz,
  last_outbound_at   timestamptz,
  unread_count       int not null default 0,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (clinic_id, phone)
);
create index wa_conv_clinic_idx on public.whatsapp_conversations(clinic_id, updated_at desc);
create trigger wa_conv_touch before update on public.whatsapp_conversations
  for each row execute function app.touch_updated_at();

create table public.whatsapp_messages (
  id                    uuid primary key default gen_random_uuid(),
  clinic_id             uuid not null references public.clinics(id) on delete cascade,
  conversation_id       uuid not null references public.whatsapp_conversations(id) on delete cascade,
  appointment_id        uuid references public.appointments(id) on delete set null,
  direction             public.message_direction not null,
  kind                  text not null default 'text',     -- inbound | reminder | reply | manual | escalation
  body                  text not null default '',
  status                public.message_status not null,
  provider_message_id   text,
  error                 text,
  created_at            timestamptz not null default now(),
  sent_at               timestamptz,
  status_updated_at     timestamptz,
  unique (provider_message_id)
);
create index wa_msg_conv_idx on public.whatsapp_messages(conversation_id, created_at);
create index wa_msg_clinic_idx on public.whatsapp_messages(clinic_id, created_at desc);

-- Idempotency for webhook deliveries (Meta retries; message ids are stable)
create table public.whatsapp_webhook_events (
  id                  bigint generated always as identity primary key,
  provider_event_id   text not null unique,
  event_type          text not null,            -- message | status
  clinic_id           uuid references public.clinics(id) on delete set null,
  received_at         timestamptz not null default now(),
  processed_at        timestamptz,
  error               text
);

-- Durable outbound queue
create table public.whatsapp_outbound_jobs (
  id               uuid primary key default gen_random_uuid(),
  clinic_id        uuid not null references public.clinics(id) on delete cascade,
  message_id       uuid not null references public.whatsapp_messages(id) on delete cascade,
  status           public.job_status not null default 'pending',
  attempts         int not null default 0,
  max_attempts     int not null default 5,
  next_attempt_at  timestamptz not null default now(),
  locked_at        timestamptz,
  last_error       text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (message_id)
);
create index wa_jobs_due_idx on public.whatsapp_outbound_jobs(next_attempt_at) where status in ('pending', 'processing');
create trigger wa_jobs_touch before update on public.whatsapp_outbound_jobs
  for each row execute function app.touch_updated_at();

-- Reminders scheduled per appointment & offset
create table public.appointment_reminders (
  id              uuid primary key default gen_random_uuid(),
  clinic_id       uuid not null references public.clinics(id) on delete cascade,
  appointment_id  uuid not null references public.appointments(id) on delete cascade,
  hours_before    int not null,
  due_at          timestamptz not null,
  status          public.reminder_status not null default 'pending',
  message_id      uuid references public.whatsapp_messages(id) on delete set null,
  sent_at         timestamptz,
  error           text,
  created_at      timestamptz not null default now(),
  unique (appointment_id, hours_before)
);
create index reminders_due_idx on public.appointment_reminders(due_at) where status = 'pending';

-- Usage tracking (per clinic, per calendar month)
create table public.usage_counters (
  clinic_id     uuid not null references public.clinics(id) on delete cascade,
  period_month  date not null,
  metric        text not null,                  -- whatsapp_messages_sent | whatsapp_messages_received | ai_classifications
  count         int not null default 0,
  updated_at    timestamptz not null default now(),
  primary key (clinic_id, period_month, metric)
);

-- RLS
alter table public.whatsapp_conversations enable row level security;
alter table public.whatsapp_messages enable row level security;
alter table public.whatsapp_webhook_events enable row level security;   -- service role only
alter table public.whatsapp_outbound_jobs enable row level security;
alter table public.appointment_reminders enable row level security;
alter table public.usage_counters enable row level security;

create policy wa_conv_select on public.whatsapp_conversations for select to authenticated using (app.is_member(clinic_id));
create policy wa_msg_select  on public.whatsapp_messages for select to authenticated using (app.is_member(clinic_id));
create policy wa_jobs_select on public.whatsapp_outbound_jobs for select to authenticated using (app.is_member(clinic_id));
create policy reminders_select on public.appointment_reminders for select to authenticated using (app.is_member(clinic_id));
create policy usage_select on public.usage_counters for select to authenticated using (app.is_member(clinic_id));
-- Writes to all of the above go through RPCs / service role.

-- ---------------------------------------------------------------------------
-- Usage helpers
-- ---------------------------------------------------------------------------
create or replace function app.increment_usage(p_clinic_id uuid, p_metric text, p_n int default 1)
returns void language sql security definer set search_path = '' as $$
  insert into public.usage_counters (clinic_id, period_month, metric, count)
  values (p_clinic_id, date_trunc('month', now())::date, p_metric, p_n)
  on conflict (clinic_id, period_month, metric)
  do update set count = public.usage_counters.count + excluded.count, updated_at = now();
$$;

create or replace function app.message_quota_remaining(p_clinic_id uuid)
returns int language sql stable security definer set search_path = '' as $$
  select p.max_monthly_messages - coalesce((
    select count from public.usage_counters u
    where u.clinic_id = c.id and u.metric = 'whatsapp_messages_sent'
      and u.period_month = date_trunc('month', now())::date), 0)
  from public.clinics c join public.plans p on p.code = c.plan_code
  where c.id = p_clinic_id;
$$;

create or replace function public.clinic_usage_summary(p_clinic_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  if not (app.is_privileged() or app.is_member(p_clinic_id)) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select jsonb_build_object(
    'plan', p.code, 'plan_name', p.name, 'plan_name_ar', p.name_ar,
    'max_doctors', p.max_doctors,
    'active_doctors', (select count(*) from public.doctors d where d.clinic_id = c.id and d.is_active),
    'max_monthly_messages', p.max_monthly_messages,
    'messages_sent_this_month', coalesce((select count from public.usage_counters u where u.clinic_id = c.id
        and u.metric = 'whatsapp_messages_sent' and u.period_month = date_trunc('month', now())::date), 0),
    'messages_received_this_month', coalesce((select count from public.usage_counters u where u.clinic_id = c.id
        and u.metric = 'whatsapp_messages_received' and u.period_month = date_trunc('month', now())::date), 0),
    'ai_classifications_this_month', coalesce((select count from public.usage_counters u where u.clinic_id = c.id
        and u.metric = 'ai_classifications' and u.period_month = date_trunc('month', now())::date), 0),
    'features', p.features,
    'subscription_status', c.subscription_status, 'trial_ends_at', c.trial_ends_at
  ) into v
  from public.clinics c join public.plans p on p.code = c.plan_code where c.id = p_clinic_id;
  return v;
end $$;
grant execute on function public.clinic_usage_summary(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Outbound queue operations (used by the worker through service role, and by
-- staff for manual replies)
-- ---------------------------------------------------------------------------
create or replace function app.get_or_create_conversation(p_clinic_id uuid, p_phone text, p_patient_id uuid default null)
returns public.whatsapp_conversations language plpgsql security definer set search_path = '' as $$
declare v public.whatsapp_conversations; v_patient uuid;
begin
  v_patient := coalesce(p_patient_id,
    (select id from public.patients where clinic_id = p_clinic_id and phone = p_phone limit 1));
  insert into public.whatsapp_conversations (clinic_id, phone, patient_id)
  values (p_clinic_id, p_phone, v_patient)
  on conflict (clinic_id, phone) do update
    set patient_id = coalesce(public.whatsapp_conversations.patient_id, excluded.patient_id)
  returning * into v;
  return v;
end $$;

-- Create an outbound message + job in one transaction. Body may be empty for
-- reminders; the worker renders the template then.
create or replace function app.enqueue_outbound_message(
  p_clinic_id uuid, p_conversation_id uuid, p_body text, p_kind text,
  p_appointment_id uuid default null
) returns public.whatsapp_messages language plpgsql security definer set search_path = '' as $$
declare m public.whatsapp_messages;
begin
  insert into public.whatsapp_messages (clinic_id, conversation_id, appointment_id, direction, kind, body, status)
  values (p_clinic_id, p_conversation_id, p_appointment_id, 'outbound', p_kind, coalesce(p_body, ''), 'queued')
  returning * into m;
  insert into public.whatsapp_outbound_jobs (clinic_id, message_id) values (p_clinic_id, m.id);
  update public.whatsapp_conversations set last_outbound_at = now() where id = p_conversation_id;
  return m;
end $$;

-- Staff reply from the inbox (manual message)
create or replace function public.send_whatsapp_message(p_conversation_id uuid, p_body text)
returns public.whatsapp_messages language plpgsql security definer set search_path = '' as $$
declare c public.whatsapp_conversations;
begin
  select * into c from public.whatsapp_conversations where id = p_conversation_id;
  if not found then raise exception 'conversation not found' using errcode = 'P0002'; end if;
  perform app.assert_operate(c.clinic_id);
  if length(trim(coalesce(p_body, ''))) = 0 then raise exception 'empty message' using errcode = '22023'; end if;
  return app.enqueue_outbound_message(c.clinic_id, c.id, trim(p_body), 'manual', c.appointment_id);
end $$;
grant execute on function public.send_whatsapp_message(uuid, text) to authenticated;

create or replace function public.resolve_conversation(p_conversation_id uuid)
returns public.whatsapp_conversations language plpgsql security definer set search_path = '' as $$
declare c public.whatsapp_conversations;
begin
  select * into c from public.whatsapp_conversations where id = p_conversation_id;
  if not found then raise exception 'conversation not found' using errcode = 'P0002'; end if;
  perform app.assert_operate(c.clinic_id);
  update public.whatsapp_conversations
     set state = 'idle', context = '{}'::jsonb, resolved_at = now(), unread_count = 0
   where id = c.id returning * into c;
  return c;
end $$;
grant execute on function public.resolve_conversation(uuid) to authenticated;

create or replace function public.mark_conversation_read(p_conversation_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare c public.whatsapp_conversations;
begin
  select * into c from public.whatsapp_conversations where id = p_conversation_id;
  if not found then return; end if;
  perform app.assert_operate(c.clinic_id);
  update public.whatsapp_conversations set unread_count = 0 where id = c.id;
end $$;
grant execute on function public.mark_conversation_read(uuid) to authenticated;

-- Worker: claim due jobs (SKIP LOCKED makes concurrent workers safe)
create or replace function public.claim_outbound_jobs(p_limit int default 20, p_clinic_id uuid default null)
returns setof public.whatsapp_outbound_jobs language plpgsql security definer set search_path = '' as $$
begin
  if not app.is_privileged() and (p_clinic_id is null or not app.can_operate(p_clinic_id)) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query
  with due as (
    select id from public.whatsapp_outbound_jobs
    where status = 'pending' and next_attempt_at <= now()
      and (p_clinic_id is null or clinic_id = p_clinic_id)
    order by next_attempt_at
    limit greatest(1, least(p_limit, 100))
    for update skip locked
  )
  update public.whatsapp_outbound_jobs j
     set status = 'processing', locked_at = now(), attempts = j.attempts + 1
    from due where j.id = due.id
  returning j.*;
end $$;
grant execute on function public.claim_outbound_jobs(int, uuid) to authenticated, service_role;

-- Recover jobs stuck in processing (worker crashed) after 10 minutes
create or replace function app.release_stale_jobs()
returns int language sql security definer set search_path = '' as $$
  with r as (
    update public.whatsapp_outbound_jobs
       set status = 'pending', locked_at = null, next_attempt_at = now()
     where status = 'processing' and locked_at < now() - interval '10 minutes'
    returning 1)
  select count(*)::int from r;
$$;

create or replace function public.complete_outbound_job(p_job_id uuid, p_provider_message_id text, p_body text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare j public.whatsapp_outbound_jobs;
begin
  select * into j from public.whatsapp_outbound_jobs where id = p_job_id;
  if not found then return; end if;
  if not app.is_privileged() and not app.can_operate(j.clinic_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  update public.whatsapp_outbound_jobs set status = 'done', locked_at = null, last_error = null where id = j.id;
  update public.whatsapp_messages
     set status = 'sent', sent_at = now(), status_updated_at = now(),
         provider_message_id = coalesce(p_provider_message_id, provider_message_id),
         body = coalesce(p_body, body), error = null
   where id = j.message_id;
  update public.appointment_reminders set status = 'sent', sent_at = now() where message_id = j.message_id;
  perform app.increment_usage(j.clinic_id, 'whatsapp_messages_sent', 1);
end $$;
grant execute on function public.complete_outbound_job(uuid, text, text) to authenticated, service_role;

create or replace function public.fail_outbound_job(p_job_id uuid, p_error text, p_retryable boolean default true)
returns void language plpgsql security definer set search_path = '' as $$
declare j public.whatsapp_outbound_jobs; v_dead boolean;
begin
  select * into j from public.whatsapp_outbound_jobs where id = p_job_id;
  if not found then return; end if;
  if not app.is_privileged() and not app.can_operate(j.clinic_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  v_dead := (not p_retryable) or j.attempts >= j.max_attempts;
  update public.whatsapp_outbound_jobs
     set status = case when v_dead then 'dead' else 'pending' end,
         locked_at = null, last_error = left(p_error, 500),
         next_attempt_at = now() + make_interval(mins => power(2, least(j.attempts, 6))::int)
   where id = j.id;
  update public.whatsapp_messages
     set status = case when v_dead then 'failed' else 'queued' end,
         error = left(p_error, 500), status_updated_at = now()
   where id = j.message_id;
  if v_dead then
    update public.appointment_reminders set status = 'failed', error = left(p_error, 500) where message_id = j.message_id;
  end if;
end $$;
grant execute on function public.fail_outbound_job(uuid, text, boolean) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Reminder scheduling (runs from pg_cron every minute; idempotent)
-- ---------------------------------------------------------------------------
create or replace function public.enqueue_due_reminders()
returns int language plpgsql security definer set search_path = '' as $$
declare v_n int := 0; r record; v_conv public.whatsapp_conversations; v_msg public.whatsapp_messages;
begin
  if not app.is_privileged() then raise exception 'forbidden' using errcode = '42501'; end if;

  -- 1. Materialise reminders that are due now (within the clinic's window)
  insert into public.appointment_reminders (clinic_id, appointment_id, hours_before, due_at)
  select a.clinic_id, a.id, h, a.starts_at - make_interval(hours => h)
  from public.appointments a
  join public.clinic_settings s on s.clinic_id = a.clinic_id
  join public.clinic_whatsapp_configs w on w.clinic_id = a.clinic_id and w.is_active
  join public.patients p on p.id = a.patient_id
  cross join lateral unnest(s.reminder_hours_before) as h
  where s.reminders_enabled
    and a.status in ('scheduled', 'pending_confirmation', 'confirmed')
    and a.starts_at > now()
    and not p.whatsapp_opt_out
    and (a.starts_at - make_interval(hours => h)) <= now()
    and (a.starts_at - make_interval(hours => h)) > now() - make_interval(mins => s.reminder_window_minutes)
  on conflict (appointment_id, hours_before) do nothing;

  -- 2. Enqueue a message for each pending reminder that has none yet
  for r in
    select rem.id as reminder_id, rem.clinic_id, a.id as appointment_id, a.patient_id, p.phone
    from public.appointment_reminders rem
    join public.appointments a on a.id = rem.appointment_id
    join public.patients p on p.id = a.patient_id
    where rem.status = 'pending' and rem.message_id is null
    for update of rem skip locked
  loop
    if app.message_quota_remaining(r.clinic_id) <= 0 then
      update public.appointment_reminders set status = 'skipped', error = 'plan message quota exhausted' where id = r.reminder_id;
      continue;
    end if;
    v_conv := app.get_or_create_conversation(r.clinic_id, r.phone, r.patient_id);
    v_msg  := app.enqueue_outbound_message(r.clinic_id, v_conv.id, '', 'reminder', r.appointment_id);
    update public.appointment_reminders set message_id = v_msg.id where id = r.reminder_id;
    v_n := v_n + 1;
  end loop;

  perform app.release_stale_jobs();
  return v_n;
end $$;
grant execute on function public.enqueue_due_reminders() to service_role;

-- Demo / manual: send a reminder for one appointment right now (ignores timing)
create or replace function public.send_reminder_now(p_appointment_id uuid)
returns public.whatsapp_messages language plpgsql security definer set search_path = '' as $$
declare a public.appointments; p public.patients; v_conv public.whatsapp_conversations; v_msg public.whatsapp_messages;
begin
  select * into a from public.appointments where id = p_appointment_id;
  if not found then raise exception 'appointment not found' using errcode = 'P0002'; end if;
  perform app.assert_operate(a.clinic_id);
  if a.status in ('cancelled', 'completed', 'no_show') then
    raise exception 'appointment is not active' using errcode = '22023';
  end if;
  if not exists (select 1 from public.clinic_whatsapp_configs w where w.clinic_id = a.clinic_id and w.is_active) then
    raise exception 'whatsapp_not_configured' using errcode = '22023';
  end if;
  if app.message_quota_remaining(a.clinic_id) <= 0 then
    raise exception 'plan_limit: monthly message quota exhausted' using errcode = 'P0001';
  end if;
  select * into p from public.patients where id = a.patient_id;
  v_conv := app.get_or_create_conversation(a.clinic_id, p.phone, p.id);
  -- Idempotent against double clicks / duplicate invocations: reuse a reminder queued in the last minute
  select m.* into v_msg from public.whatsapp_messages m
   where m.appointment_id = a.id and m.kind = 'reminder' and m.direction = 'outbound'
     and m.created_at > now() - interval '60 seconds'
   order by m.created_at desc limit 1;
  if found then return v_msg; end if;
  v_msg  := app.enqueue_outbound_message(a.clinic_id, v_conv.id, '', 'reminder', a.id);
  insert into public.appointment_reminders (clinic_id, appointment_id, hours_before, due_at, message_id)
  values (a.clinic_id, a.id, 0, now(), v_msg.id)
  on conflict (appointment_id, hours_before) do update set message_id = excluded.message_id, status = 'pending', due_at = now();
  return v_msg;
end $$;
grant execute on function public.send_reminder_now(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- pg_cron: enqueue reminders + ping the worker every minute
-- ---------------------------------------------------------------------------
create or replace function app.ping_worker()
returns void language plpgsql security definer set search_path = '' as $$
declare v_url text := app.setting('worker_url'); v_secret text := app.setting('worker_secret');
begin
  if v_url is null then return; end if;
  perform net.http_post(
    url := v_url,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-worker-secret', coalesce(v_secret, '')),
    body := jsonb_build_object('limit', 50, 'source', 'pg_cron'),
    timeout_milliseconds := 20000
  );
end $$;

select cron.schedule('clinic-enqueue-reminders', '* * * * *', $$select public.enqueue_due_reminders();$$);
select cron.schedule('clinic-ping-whatsapp-worker', '* * * * *', $$select app.ping_worker();$$);
