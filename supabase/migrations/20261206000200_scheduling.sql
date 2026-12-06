-- ============================================================================
-- 0200  Doctors, patients, appointments, availability, audit
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Doctors
-- ---------------------------------------------------------------------------
create table public.doctors (
  id                    uuid primary key default gen_random_uuid(),
  clinic_id             uuid not null references public.clinics(id) on delete cascade,
  full_name             text not null check (length(full_name) between 2 and 120),
  specialty             text,
  phone                 text,
  email                 text,
  appointment_minutes   int not null default 30 check (appointment_minutes between 5 and 240),
  color                 text not null default '#0a6970',
  is_active             boolean not null default true,
  notes                 text,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  unique (id, clinic_id)            -- enables composite FKs that pin tenant
);
create index doctors_clinic_idx on public.doctors(clinic_id);
create trigger doctors_touch before update on public.doctors
  for each row execute function app.touch_updated_at();

-- Plan limit: number of active doctors
create or replace function app.enforce_doctor_limit()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_max int; v_count int;
begin
  if tg_op = 'UPDATE' and (old.is_active = new.is_active or new.is_active = false) then
    return new;
  end if;
  select p.max_doctors into v_max
  from public.clinics c join public.plans p on p.code = c.plan_code where c.id = new.clinic_id;
  select count(*) into v_count from public.doctors
  where clinic_id = new.clinic_id and is_active and id <> new.id;
  if new.is_active and v_count >= v_max then
    raise exception 'plan_limit: this plan allows at most % active doctors', v_max using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger doctors_plan_limit before insert or update on public.doctors
  for each row execute function app.enforce_doctor_limit();

create table public.doctor_working_hours (
  id          uuid primary key default gen_random_uuid(),
  clinic_id   uuid not null references public.clinics(id) on delete cascade,
  doctor_id   uuid not null,
  weekday     smallint not null check (weekday between 0 and 6),
  starts_at   time not null,
  ends_at     time not null,
  check (ends_at > starts_at),
  foreign key (doctor_id, clinic_id) references public.doctors(id, clinic_id) on delete cascade,
  -- a doctor cannot have two overlapping windows on the same weekday
  exclude using gist (doctor_id with =, weekday with =, timerange(starts_at, ends_at, '[)') with &&)
);
create index dwh_doctor_idx on public.doctor_working_hours(doctor_id, weekday);

-- ---------------------------------------------------------------------------
-- Patients (administrative data only)
-- ---------------------------------------------------------------------------
create table public.patients (
  id                   uuid primary key default gen_random_uuid(),
  clinic_id            uuid not null references public.clinics(id) on delete cascade,
  full_name            text not null check (length(full_name) between 2 and 120),
  phone                text not null check (phone ~ '^\+[1-9][0-9]{7,14}$'),  -- E.164
  email                text check (email is null or email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  preferred_language   text not null default 'ar' check (preferred_language in ('ar', 'en')),
  notes                text,
  whatsapp_opt_out     boolean not null default false,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  unique (id, clinic_id),
  unique (clinic_id, phone)
);
create index patients_clinic_name_idx on public.patients(clinic_id, full_name);
create trigger patients_touch before update on public.patients
  for each row execute function app.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Appointments
-- ---------------------------------------------------------------------------
create table public.appointments (
  id                    uuid primary key default gen_random_uuid(),
  clinic_id             uuid not null references public.clinics(id) on delete cascade,
  doctor_id             uuid not null,
  patient_id            uuid not null,
  starts_at             timestamptz not null,
  ends_at               timestamptz not null,
  status                public.appointment_status not null default 'scheduled',
  source                public.appointment_source not null default 'reception',
  notes                 text,
  confirmed_at          timestamptz,
  cancelled_at          timestamptz,
  cancellation_reason   text,
  created_by            uuid references auth.users(id) on delete set null,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  check (ends_at > starts_at),
  check (ends_at - starts_at <= interval '8 hours'),
  foreign key (doctor_id, clinic_id)  references public.doctors(id, clinic_id),
  foreign key (patient_id, clinic_id) references public.patients(id, clinic_id),
  -- Hard guarantee against double booking of a doctor (active appointments only)
  exclude using gist (
    doctor_id with =,
    tstzrange(starts_at, ends_at, '[)') with &&
  ) where (status not in ('cancelled', 'no_show'))
);
create index appointments_clinic_start_idx on public.appointments(clinic_id, starts_at);
create index appointments_patient_idx on public.appointments(patient_id, starts_at desc);
create index appointments_status_start_idx on public.appointments(status, starts_at);
create trigger appointments_touch before update on public.appointments
  for each row execute function app.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Audit log of appointment changes
-- ---------------------------------------------------------------------------
create table public.appointment_events (
  id              bigint generated always as identity primary key,
  clinic_id       uuid not null references public.clinics(id) on delete cascade,
  appointment_id  uuid not null references public.appointments(id) on delete cascade,
  event_type      text not null,              -- created | status_changed | rescheduled | updated | cancelled
  old_status      public.appointment_status,
  new_status      public.appointment_status,
  actor_type      public.actor_type not null,
  actor_id        uuid,                       -- auth user id when actor_type = 'user'
  details         jsonb not null default '{}'::jsonb,
  created_at      timestamptz not null default now()
);
create index appointment_events_appt_idx on public.appointment_events(appointment_id, created_at desc);
create index appointment_events_clinic_idx on public.appointment_events(clinic_id, created_at desc);

-- Actor context: RPCs called by the system/patient set `app.actor_type`.
create or replace function app.current_actor_type()
returns public.actor_type language plpgsql stable as $$
declare v text := current_setting('app.actor_type', true);
begin
  if v is not null and v <> '' then return v::public.actor_type; end if;
  if auth.uid() is not null then return 'user'; end if;
  return 'system';
end $$;

create or replace function app.log_appointment_event()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_type text; v_details jsonb := '{}'::jsonb;
begin
  if tg_op = 'INSERT' then
    v_type := 'created';
    v_details := jsonb_build_object('starts_at', new.starts_at, 'ends_at', new.ends_at,
                                    'doctor_id', new.doctor_id, 'patient_id', new.patient_id, 'source', new.source);
  else
    if old.starts_at <> new.starts_at or old.ends_at <> new.ends_at or old.doctor_id <> new.doctor_id then
      v_type := 'rescheduled';
      v_details := jsonb_build_object('from_starts_at', old.starts_at, 'to_starts_at', new.starts_at,
                                      'from_doctor_id', old.doctor_id, 'to_doctor_id', new.doctor_id);
    elsif old.status <> new.status then
      v_type := case when new.status = 'cancelled' then 'cancelled' else 'status_changed' end;
      if new.cancellation_reason is not null then
        v_details := jsonb_build_object('reason', new.cancellation_reason);
      end if;
    elsif old.notes is distinct from new.notes or old.patient_id <> new.patient_id then
      v_type := 'updated';
    else
      return new; -- nothing audit-worthy
    end if;
  end if;

  insert into public.appointment_events
    (clinic_id, appointment_id, event_type, old_status, new_status, actor_type, actor_id, details)
  values
    (new.clinic_id, new.id, v_type,
     case when tg_op = 'UPDATE' then old.status end, new.status,
     app.current_actor_type(), auth.uid(), v_details);
  return new;
end $$;
create trigger appointments_audit after insert or update on public.appointments
  for each row execute function app.log_appointment_event();

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.doctors enable row level security;
alter table public.doctor_working_hours enable row level security;
alter table public.patients enable row level security;
alter table public.appointments enable row level security;
alter table public.appointment_events enable row level security;

create policy doctors_select on public.doctors for select to authenticated using (app.is_member(clinic_id));
create policy doctors_write  on public.doctors for all to authenticated
  using (app.can_manage(clinic_id)) with check (app.can_manage(clinic_id));

create policy dwh_select on public.doctor_working_hours for select to authenticated using (app.is_member(clinic_id));
create policy dwh_write  on public.doctor_working_hours for all to authenticated
  using (app.can_manage(clinic_id)) with check (app.can_manage(clinic_id));

create policy patients_select on public.patients for select to authenticated using (app.is_member(clinic_id));
create policy patients_write  on public.patients for all to authenticated
  using (app.can_operate(clinic_id)) with check (app.can_operate(clinic_id));

-- Appointments are read directly but written ONLY through the RPCs below.
create policy appointments_select on public.appointments for select to authenticated using (app.is_member(clinic_id));
create policy appointment_events_select on public.appointment_events for select to authenticated using (app.is_member(clinic_id));

-- ---------------------------------------------------------------------------
-- Availability
-- ---------------------------------------------------------------------------
-- Is [p_start, p_end) inside the doctor's working hours and the clinic's business hours?
create or replace function app.within_working_hours(p_doctor_id uuid, p_start timestamptz, p_end timestamptz)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare
  v_tz text; v_clinic uuid; v_local_start timestamp; v_local_end timestamp; v_wd int;
  v_ok boolean;
begin
  select d.clinic_id, c.timezone into v_clinic, v_tz
  from public.doctors d join public.clinics c on c.id = d.clinic_id where d.id = p_doctor_id;
  if v_tz is null then return false; end if;
  v_local_start := p_start at time zone v_tz;
  v_local_end   := p_end   at time zone v_tz;
  if v_local_start::date <> (v_local_end - interval '1 microsecond')::date then
    return false; -- must not cross midnight
  end if;
  v_wd := extract(dow from v_local_start);
  select exists (
    select 1
    from public.doctor_working_hours w
    left join public.clinic_business_hours bh on bh.clinic_id = v_clinic and bh.weekday = v_wd
    where w.doctor_id = p_doctor_id and w.weekday = v_wd
      and coalesce(bh.is_closed, false) = false
      and v_local_start::time >= greatest(w.starts_at, coalesce(bh.opens_at, w.starts_at))
      and v_local_end::time   <= least(w.ends_at,   coalesce(bh.closes_at, w.ends_at))
  ) into v_ok;
  return v_ok;
end $$;

create or replace function public.get_available_slots(
  p_doctor_id uuid,
  p_date date,
  p_duration_minutes int default null,
  p_exclude_appointment_id uuid default null,
  p_respect_lead_time boolean default false
) returns table (slot_start timestamptz, slot_end timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare
  d public.doctors; c public.clinics; s public.clinic_settings;
  v_dur int; v_step int; v_wd int; v_not_before timestamptz;
begin
  select * into d from public.doctors where id = p_doctor_id;
  if not found then raise exception 'doctor not found' using errcode = 'P0002'; end if;
  if not (app.is_privileged() or app.is_member(d.clinic_id)) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into c from public.clinics where id = d.clinic_id;
  select * into s from public.clinic_settings where clinic_id = d.clinic_id;
  v_dur  := coalesce(p_duration_minutes, d.appointment_minutes);
  v_step := coalesce(s.slot_step_minutes, 15);
  v_wd   := extract(dow from p_date);
  v_not_before := now() + case when p_respect_lead_time
                                then make_interval(mins => coalesce(s.min_booking_lead_minutes, 0))
                                else interval '0' end;

  return query
  with windows as (
    select greatest(w.starts_at, coalesce(bh.opens_at, w.starts_at)) as ws,
           least(w.ends_at, coalesce(bh.closes_at, w.ends_at))       as we
    from public.doctor_working_hours w
    left join public.clinic_business_hours bh on bh.clinic_id = d.clinic_id and bh.weekday = v_wd
    where w.doctor_id = d.id and w.weekday = v_wd and coalesce(bh.is_closed, false) = false
      and d.is_active
  ),
  grid as (
    select ((p_date::timestamp + ws + (n * make_interval(mins => v_step))) at time zone c.timezone) as st
    from windows, generate_series(0, 288) n
    -- compare as intervals since `time + interval` wraps around midnight
    where ws::interval + (n * make_interval(mins => v_step)) + make_interval(mins => v_dur) <= we::interval
  )
  select g.st, g.st + make_interval(mins => v_dur)
  from grid g
  where g.st >= v_not_before
    and not exists (
      select 1 from public.appointments a
      where a.doctor_id = d.id
        and a.status not in ('cancelled', 'no_show')
        and (p_exclude_appointment_id is null or a.id <> p_exclude_appointment_id)
        and tstzrange(a.starts_at, a.ends_at, '[)') && tstzrange(g.st, g.st + make_interval(mins => v_dur), '[)')
    )
  order by g.st;
end $$;

-- ---------------------------------------------------------------------------
-- Appointment RPCs (the only write path)
-- ---------------------------------------------------------------------------
create or replace function app.assert_slot_free(p_doctor_id uuid, p_start timestamptz, p_end timestamptz, p_exclude uuid)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if exists (
    select 1 from public.appointments a
    where a.doctor_id = p_doctor_id and a.status not in ('cancelled', 'no_show')
      and (p_exclude is null or a.id <> p_exclude)
      and tstzrange(a.starts_at, a.ends_at, '[)') && tstzrange(p_start, p_end, '[)')
  ) then
    raise exception 'slot_taken: the doctor already has an appointment in this time range' using errcode = '23P01';
  end if;
end $$;

create or replace function public.book_appointment(
  p_clinic_id uuid,
  p_doctor_id uuid,
  p_patient_id uuid,
  p_starts_at timestamptz,
  p_duration_minutes int default null,
  p_notes text default null,
  p_status public.appointment_status default 'scheduled',
  p_source public.appointment_source default 'reception',
  p_override_hours boolean default false
) returns public.appointments
language plpgsql security definer set search_path = '' as $$
declare
  d public.doctors; v_end timestamptz; v_appt public.appointments; v_dur int;
begin
  perform app.assert_operate(p_clinic_id);
  select * into d from public.doctors where id = p_doctor_id and clinic_id = p_clinic_id;
  if not found then raise exception 'doctor not found in this clinic' using errcode = 'P0002'; end if;
  if not d.is_active then raise exception 'doctor is inactive' using errcode = '22023'; end if;
  if not exists (select 1 from public.patients where id = p_patient_id and clinic_id = p_clinic_id) then
    raise exception 'patient not found in this clinic' using errcode = 'P0002';
  end if;
  if p_status not in ('scheduled', 'pending_confirmation', 'confirmed') then
    raise exception 'new appointments must be scheduled, pending_confirmation or confirmed' using errcode = '22023';
  end if;
  v_dur := coalesce(p_duration_minutes, d.appointment_minutes);
  v_end := p_starts_at + make_interval(mins => v_dur);
  if p_starts_at < now() - interval '5 minutes' then
    raise exception 'cannot book in the past' using errcode = '22023';
  end if;
  if not (p_override_hours and app.can_operate(p_clinic_id) and auth.uid() is not null)
     and not app.within_working_hours(p_doctor_id, p_starts_at, v_end) then
    raise exception 'outside_working_hours: the doctor is not available at this time' using errcode = '22023';
  end if;
  perform app.assert_slot_free(p_doctor_id, p_starts_at, v_end, null);

  insert into public.appointments
    (clinic_id, doctor_id, patient_id, starts_at, ends_at, status, source, notes, created_by, confirmed_at)
  values
    (p_clinic_id, p_doctor_id, p_patient_id, p_starts_at, v_end, p_status, p_source, nullif(trim(p_notes), ''), auth.uid(),
     case when p_status = 'confirmed' then now() end)
  returning * into v_appt;
  return v_appt;
end $$;

create or replace function public.reschedule_appointment(
  p_appointment_id uuid,
  p_starts_at timestamptz,
  p_doctor_id uuid default null,
  p_duration_minutes int default null,
  p_override_hours boolean default false,
  p_new_status public.appointment_status default null
) returns public.appointments
language plpgsql security definer set search_path = '' as $$
declare
  a public.appointments; d public.doctors; v_end timestamptz; v_doctor uuid; v_dur int;
begin
  select * into a from public.appointments where id = p_appointment_id for update;
  if not found then raise exception 'appointment not found' using errcode = 'P0002'; end if;
  perform app.assert_operate(a.clinic_id);
  if a.status in ('completed', 'no_show') then
    raise exception 'cannot reschedule a completed or no-show appointment' using errcode = '22023';
  end if;
  v_doctor := coalesce(p_doctor_id, a.doctor_id);
  select * into d from public.doctors where id = v_doctor and clinic_id = a.clinic_id and is_active;
  if not found then raise exception 'doctor not found in this clinic' using errcode = 'P0002'; end if;
  v_dur := coalesce(p_duration_minutes, extract(epoch from (a.ends_at - a.starts_at))::int / 60);
  v_end := p_starts_at + make_interval(mins => v_dur);
  if p_starts_at < now() - interval '5 minutes' then
    raise exception 'cannot reschedule into the past' using errcode = '22023';
  end if;
  if not (p_override_hours and auth.uid() is not null)
     and not app.within_working_hours(v_doctor, p_starts_at, v_end) then
    raise exception 'outside_working_hours: the doctor is not available at this time' using errcode = '22023';
  end if;
  perform app.assert_slot_free(v_doctor, p_starts_at, v_end, a.id);

  update public.appointments
     set starts_at = p_starts_at, ends_at = v_end, doctor_id = v_doctor,
         status = coalesce(p_new_status, case when a.status = 'cancelled' then 'scheduled' else a.status end),
         confirmed_at = case when coalesce(p_new_status, a.status) = 'confirmed' then coalesce(a.confirmed_at, now()) else null end,
         cancelled_at = null, cancellation_reason = null
   where id = a.id
  returning * into a;
  return a;
end $$;

create or replace function public.cancel_appointment(p_appointment_id uuid, p_reason text default null)
returns public.appointments
language plpgsql security definer set search_path = '' as $$
declare a public.appointments;
begin
  select * into a from public.appointments where id = p_appointment_id for update;
  if not found then raise exception 'appointment not found' using errcode = 'P0002'; end if;
  perform app.assert_operate(a.clinic_id);
  if a.status = 'cancelled' then return a; end if;
  if a.status = 'completed' then
    raise exception 'cannot cancel a completed appointment' using errcode = '22023';
  end if;
  update public.appointments
     set status = 'cancelled', cancelled_at = now(), cancellation_reason = nullif(trim(p_reason), '')
   where id = a.id returning * into a;
  return a;
end $$;

create or replace function public.set_appointment_status(p_appointment_id uuid, p_status public.appointment_status)
returns public.appointments
language plpgsql security definer set search_path = '' as $$
declare a public.appointments;
begin
  select * into a from public.appointments where id = p_appointment_id for update;
  if not found then raise exception 'appointment not found' using errcode = 'P0002'; end if;
  perform app.assert_operate(a.clinic_id);
  if p_status = 'cancelled' then
    return public.cancel_appointment(p_appointment_id, null);
  end if;
  if a.status = 'cancelled' and p_status <> 'scheduled' then
    -- re-activating requires the slot to be free again
    perform app.assert_slot_free(a.doctor_id, a.starts_at, a.ends_at, a.id);
  end if;
  update public.appointments
     set status = p_status,
         confirmed_at = case when p_status = 'confirmed' then coalesce(a.confirmed_at, now()) else a.confirmed_at end,
         cancelled_at = case when p_status = 'cancelled' then now() else null end
   where id = a.id returning * into a;
  return a;
end $$;

create or replace function public.update_appointment_details(
  p_appointment_id uuid, p_patient_id uuid default null, p_notes text default null
) returns public.appointments
language plpgsql security definer set search_path = '' as $$
declare a public.appointments;
begin
  select * into a from public.appointments where id = p_appointment_id for update;
  if not found then raise exception 'appointment not found' using errcode = 'P0002'; end if;
  perform app.assert_operate(a.clinic_id);
  if p_patient_id is not null and not exists (
    select 1 from public.patients where id = p_patient_id and clinic_id = a.clinic_id) then
    raise exception 'patient not found in this clinic' using errcode = 'P0002';
  end if;
  update public.appointments
     set patient_id = coalesce(p_patient_id, patient_id),
         notes = case when p_notes is null then notes else nullif(trim(p_notes), '') end
   where id = a.id returning * into a;
  return a;
end $$;

-- ---------------------------------------------------------------------------
-- Dashboard statistics (one round-trip)
-- ---------------------------------------------------------------------------
create or replace function public.dashboard_stats(p_clinic_id uuid, p_date date default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  c public.clinics; v_day date; v_start timestamptz; v_end timestamptz; v jsonb;
begin
  if not (app.is_privileged() or app.is_member(p_clinic_id)) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into c from public.clinics where id = p_clinic_id;
  v_day   := coalesce(p_date, (now() at time zone c.timezone)::date);
  v_start := (v_day::timestamp) at time zone c.timezone;
  v_end   := v_start + interval '1 day';

  select jsonb_build_object(
    'date', v_day,
    'today_total',      count(*) filter (where starts_at >= v_start and starts_at < v_end and status <> 'cancelled'),
    'today_confirmed',  count(*) filter (where starts_at >= v_start and starts_at < v_end and status = 'confirmed'),
    'today_pending',    count(*) filter (where starts_at >= v_start and starts_at < v_end and status in ('scheduled','pending_confirmation')),
    'today_completed',  count(*) filter (where starts_at >= v_start and starts_at < v_end and status = 'completed'),
    'today_cancelled',  count(*) filter (where starts_at >= v_start and starts_at < v_end and status = 'cancelled'),
    'today_no_show',    count(*) filter (where starts_at >= v_start and starts_at < v_end and status = 'no_show'),
    'upcoming_7d',      count(*) filter (where starts_at >= v_end and starts_at < v_end + interval '7 days' and status not in ('cancelled','no_show')),
    'pending_confirmations', count(*) filter (where starts_at >= now() and status = 'pending_confirmation'),
    'last_30d_total',   count(*) filter (where starts_at >= v_start - interval '30 days' and starts_at < v_start),
    'last_30d_no_show', count(*) filter (where starts_at >= v_start - interval '30 days' and starts_at < v_start and status = 'no_show'),
    'last_30d_cancelled', count(*) filter (where starts_at >= v_start - interval '30 days' and starts_at < v_start and status = 'cancelled'),
    'last_30d_completed', count(*) filter (where starts_at >= v_start - interval '30 days' and starts_at < v_start and status = 'completed'),
    'by_status_7d', (
      select coalesce(jsonb_object_agg(s, n), '{}'::jsonb) from (
        select status::text s, count(*) n from public.appointments
        where clinic_id = p_clinic_id and starts_at >= v_start and starts_at < v_end + interval '7 days'
        group by status) x)
  ) into v
  from public.appointments where clinic_id = p_clinic_id;
  return v;
end $$;

-- Grant execute on RPCs
grant execute on function public.get_available_slots(uuid, date, int, uuid, boolean) to authenticated, service_role;
grant execute on function public.book_appointment(uuid, uuid, uuid, timestamptz, int, text, public.appointment_status, public.appointment_source, boolean) to authenticated, service_role;
grant execute on function public.reschedule_appointment(uuid, timestamptz, uuid, int, boolean, public.appointment_status) to authenticated, service_role;
grant execute on function public.cancel_appointment(uuid, text) to authenticated, service_role;
grant execute on function public.set_appointment_status(uuid, public.appointment_status) to authenticated, service_role;
grant execute on function public.update_appointment_details(uuid, uuid, text) to authenticated, service_role;
grant execute on function public.dashboard_stats(uuid, date) to authenticated, service_role;
grant execute on function public.create_clinic(text, text, text, text, text, text) to authenticated;
grant execute on function public.add_member_by_email(uuid, text, public.member_role) to authenticated;
