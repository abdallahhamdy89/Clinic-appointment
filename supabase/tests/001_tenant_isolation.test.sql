-- pgTAP tests: tenant isolation, authorization and appointment integrity.
-- Run with: supabase test db
begin;
select plan(31);

-- Helpers to impersonate users ------------------------------------------------
create or replace function test_as(p_uid text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
create or replace function test_as_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '', true);
  perform set_config('role', 'anon', true);
end $$;

\set A_OWNER '11111111-1111-1111-1111-111111111111'
\set A_RECEP '11111111-1111-1111-1111-111111111112'
\set B_OWNER '22222222-2222-2222-2222-222222222221'
\set CLINIC_A 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
\set CLINIC_B 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'

-- ---------------------------------------------------------------------------
-- 1. Read isolation
-- ---------------------------------------------------------------------------
select test_as(:'A_OWNER');
select is((select count(*) from public.clinics), 1::bigint, 'A owner sees exactly one clinic');
select is((select count(*) from public.clinics where id = :'CLINIC_B'), 0::bigint, 'A owner cannot see clinic B');
select is((select count(*) from public.appointments where clinic_id = :'CLINIC_B'), 0::bigint, 'A owner sees no appointments of clinic B');
select is((select count(*) from public.patients where clinic_id = :'CLINIC_B'), 0::bigint, 'A owner sees no patients of clinic B');
select is((select count(*) from public.doctors where clinic_id = :'CLINIC_B'), 0::bigint, 'A owner sees no doctors of clinic B');
select throws_ok($$ select count(*) from public.clinic_whatsapp_secrets $$, '42501', null, 'WhatsApp secrets are not readable through the API at all');
select is((select count(*) from public.whatsapp_messages where clinic_id = :'CLINIC_B'), 0::bigint, 'A owner sees no WhatsApp messages of clinic B');
select ok((select count(*) from public.appointments where clinic_id = :'CLINIC_A') > 0, 'A owner sees own appointments');

select test_as(:'B_OWNER');
select is((select count(*) from public.appointments where clinic_id = :'CLINIC_A'), 0::bigint, 'B owner sees no appointments of clinic A');
select is((select count(*) from public.clinic_members where clinic_id = :'CLINIC_A'), 0::bigint, 'B owner sees no members of clinic A');

select test_as_anon();
select is((select count(*) from public.clinics), 0::bigint, 'anonymous sees nothing');

-- ---------------------------------------------------------------------------
-- 2. Write isolation (direct table access)
-- ---------------------------------------------------------------------------
select test_as(:'A_OWNER');
select throws_ok(
  $$ insert into public.patients (clinic_id, full_name, phone) values ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'Intruder', '+201000000001') $$,
  '42501', null, 'A owner cannot insert a patient into clinic B');
select throws_ok(
  $$ insert into public.appointments (clinic_id, doctor_id, patient_id, starts_at, ends_at)
     select clinic_id, id, (select id from public.patients p where p.clinic_id = d.clinic_id limit 1), now() + interval '3 days', now() + interval '3 days 30 minutes'
     from public.doctors d where d.clinic_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' limit 1 $$,
  '42501', null, 'appointments cannot be inserted directly, even in own clinic');
with u as (update public.doctors set full_name = 'x' where clinic_id = :'CLINIC_B' returning 1)
select is((select count(*) from u), 0::bigint, 'update on clinic B doctors affects zero rows');

-- ---------------------------------------------------------------------------
-- 3. RPC authorization
-- ---------------------------------------------------------------------------
select throws_ok(
  $$ select public.book_appointment('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'bbbbbbbb-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000101', now() + interval '2 days') $$,
  '42501', null, 'A owner cannot book into clinic B through the RPC');
select throws_ok($$ select public.dashboard_stats('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb') $$, '42501', null, 'A owner cannot read clinic B stats');
select throws_ok($$ select * from public.get_available_slots('bbbbbbbb-0000-0000-0000-000000000001', current_date + 2) $$, '42501', null, 'A owner cannot read clinic B slots');
select throws_ok($$ select public.reset_demo_clinic('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb') $$, '42501', null, 'A owner cannot reset clinic B');
select throws_ok($$ select public.enqueue_due_reminders() $$, '42501', null, 'regular users cannot run the scheduler');

-- Receptionist can book but cannot manage doctors
select test_as(:'A_RECEP');
select throws_ok(
  $$ insert into public.doctors (clinic_id, full_name) values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Dr New') $$,
  '42501', null, 'receptionist cannot add doctors');

-- ---------------------------------------------------------------------------
-- 4. Appointment integrity through the RPCs (as receptionist of clinic A)
-- ---------------------------------------------------------------------------
create temp table t as
  select d.id as doctor_id, (select id from public.patients p where p.clinic_id = d.clinic_id order by full_name limit 1) as p1,
         (select id from public.patients p where p.clinic_id = d.clinic_id order by full_name desc limit 1) as p2,
         (select slot_start from public.get_available_slots(d.id, ((now() at time zone 'Africa/Cairo')::date + 2)) limit 1) as slot
  from public.doctors d where d.clinic_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' and d.is_active order by d.full_name limit 1;

select ok((select slot from t) is not null, 'there is an available slot in two days');
select lives_ok($$ select public.book_appointment('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', (select doctor_id from t), (select p1 from t), (select slot from t), null, 'pgTAP booking') $$, 'receptionist books a free slot');
select throws_ok($$ select public.book_appointment('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', (select doctor_id from t), (select p2 from t), (select slot from t)) $$,
  '23P01', null, 'double booking the same slot is rejected');
select throws_ok($$ select public.book_appointment('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', (select doctor_id from t), (select p2 from t), (select slot from t) + interval '10 minutes') $$,
  '23P01', null, 'overlapping booking is rejected');
select throws_ok($$ select public.book_appointment('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', (select doctor_id from t), (select p2 from t), (((now() at time zone 'Africa/Cairo')::date + 2)::timestamp + time '03:00') at time zone 'Africa/Cairo') $$,
  '22023', null, 'booking outside working hours is rejected');
select is((select count(*) from public.appointment_events e join public.appointments a on a.id = e.appointment_id where a.notes = 'pgTAP booking' and e.event_type = 'created' and e.actor_type = 'user'), 1::bigint,
  'booking is audited with the user as actor');
select lives_ok($$ select public.cancel_appointment((select id from public.appointments where notes = 'pgTAP booking'), 'test') $$, 'receptionist cancels');
select lives_ok($$ select public.book_appointment('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', (select doctor_id from t), (select p2 from t), (select slot from t)) $$, 'slot is free again after cancellation');

-- ---------------------------------------------------------------------------
-- 5. Outbound queue failure handling (as receptionist of clinic A)
-- ---------------------------------------------------------------------------
select lives_ok($$ select public.send_reminder_now((select id from public.appointments where notes = 'pgTAP booking' and status <> 'cancelled' union all select id from public.appointments where clinic_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' and status = 'scheduled' and starts_at > now() order by 1 limit 1)) $$,
  'receptionist enqueues a reminder');
select lives_ok($$ select public.fail_outbound_job((select id from public.whatsapp_outbound_jobs where clinic_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' order by created_at desc limit 1), 'pgTAP transient', true) $$,
  'retryable failure is recorded');
select is((select status::text from public.whatsapp_outbound_jobs where clinic_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' order by created_at desc limit 1), 'pending',
  'retryable failure puts the job back to pending');

select * from finish();
rollback;
