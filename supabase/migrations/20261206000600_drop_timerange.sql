-- Replace the custom range type public.timerange with a built-in int4range expression.
-- Why: a range type auto-creates a constructor function that Postgres will not drop
-- independently of the type, which made `supabase db reset --linked` fail with
-- "cannot drop function timerange(...) because type timerange requires it".
-- Same semantics: a doctor cannot have two overlapping windows on the same weekday.

alter table public.doctor_working_hours
  drop constraint doctor_working_hours_doctor_id_weekday_timerange_excl;

create or replace function app.minute_of_day(p time)
returns integer language sql immutable strict parallel safe set search_path = '' as $$
  select (extract(hour from p) * 60 + extract(minute from p))::integer
$$;

alter table public.doctor_working_hours
  add constraint doctor_working_hours_no_overlap
  exclude using gist (
    doctor_id with =,
    weekday with =,
    int4range(app.minute_of_day(starts_at), app.minute_of_day(ends_at), '[)') with &&
  );

drop type public.timerange;
