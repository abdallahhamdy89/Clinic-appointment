-- ============================================================================
-- Local development / demo seed. Synthetic data only.
-- Credentials below are for the LOCAL stack and the demo clinic only.
-- ============================================================================

-- Platform settings: how pg_cron reaches the worker edge function locally
insert into public.platform_settings (key, value) values
  ('worker_url',    'http://host.docker.internal:54421/functions/v1/whatsapp-worker'),
  ('worker_secret', 'local-dev-worker-secret-change-me')
on conflict (key) do update set value = excluded.value;

-- Users
select app.seed_auth_user('11111111-1111-1111-1111-111111111111', 'demo@clinic.local',      'demo1234', 'مدير العيادة التجريبية');
select app.seed_auth_user('11111111-1111-1111-1111-111111111112', 'reception@clinic.local', 'demo1234', 'ريسبشن العيادة');
select app.seed_auth_user('22222222-2222-2222-2222-222222222221', 'owner@otherclinic.local','demo1234', 'Owner of Clinic B');

-- Clinic A: the demo clinic (mock WhatsApp provider, demo data, resettable)
insert into public.clinics (id, slug, name, name_ar, phone, timezone, default_locale, is_demo, plan_code, subscription_status)
values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'nile-clinic', 'Nile Medical Clinic', 'عيادة النيل الطبية', '+20 100 000 0000', 'Africa/Cairo', 'ar', true, 'growth', 'active');
insert into public.clinic_members (clinic_id, user_id, role) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-1111-1111-1111-111111111111', 'owner'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-1111-1111-1111-111111111112', 'receptionist');
select app.seed_demo_clinic('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');

-- Clinic B: a second tenant used to demonstrate isolation
insert into public.clinics (id, slug, name, name_ar, timezone, default_locale, is_demo, plan_code)
values ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'cairo-dental', 'Cairo Dental Center', 'مركز القاهرة للأسنان', 'Africa/Cairo', 'en', true, 'starter');
insert into public.clinic_settings (clinic_id) values ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb');
insert into public.clinic_business_hours (clinic_id, weekday, opens_at, closes_at, is_closed)
select 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', d, '09:00', '18:00', d = 5 from generate_series(0, 6) d;
insert into public.clinic_members (clinic_id, user_id, role) values
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '22222222-2222-2222-2222-222222222221', 'owner');
insert into public.clinic_whatsapp_configs (clinic_id, provider, display_phone_number, phone_number_id)
values ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'mock', '+20 100 000 0001', 'demo-clinic-b');
insert into public.doctors (id, clinic_id, full_name, specialty, appointment_minutes, color)
values ('bbbbbbbb-0000-0000-0000-000000000001', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'Dr. Samir Hanna', 'Dentist', 30, '#0a6970');
insert into public.doctor_working_hours (clinic_id, doctor_id, weekday, starts_at, ends_at)
select 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'bbbbbbbb-0000-0000-0000-000000000001', d, '10:00', '17:00' from unnest(array[0,1,2,3,4,6]) d;
insert into public.patients (id, clinic_id, full_name, phone, preferred_language)
values ('bbbbbbbb-0000-0000-0000-000000000101', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'Mark Adel', '+201009990001', 'en');
