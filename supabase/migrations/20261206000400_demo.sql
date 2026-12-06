-- ============================================================================
-- 0400  Demo mode: synthetic data generator + reset
--       Demo clinics share the schema with real clinics but are flagged
--       is_demo = true and use the mock WhatsApp provider.
-- ============================================================================

-- Local-time helper: build a timestamptz from a clinic-local date and time
create or replace function app.local_ts(p_date date, p_time time, p_tz text)
returns timestamptz language sql immutable as $$
  select (p_date::timestamp + p_time) at time zone p_tz;
$$;

create or replace function app.seed_demo_clinic(p_clinic_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  c public.clinics;
  v_tz text;
  v_today date;
  v_doc uuid[] := '{}';
  v_pat uuid[] := '{}';
  v_id uuid;
  v_conv public.whatsapp_conversations;
  v_msg public.whatsapp_messages;
  d int; k int; i int;
  v_day date; v_wd int; v_start time; v_end time; v_dur int; v_slot time;
  v_status public.appointment_status;
  v_appt public.appointments;
  v_tomorrow_appt uuid;
  names text[] := array[
    'أحمد محمود عبد الله','سارة حسن علي','محمد إبراهيم سعيد','نور الدين خالد','فاطمة محمد الشريف',
    'عمر طارق فهمي','ياسمين سمير','كريم عادل حسين','منى عبد الرحمن','يوسف مصطفى كامل',
    'هالة فؤاد','مصطفى أيمن رشاد','دينا ماجد','خالد سيد عثمان','ريهام أشرف',
    'طارق محمد البنا','آية حسام','محمود رضا','نهى عصام','حسن عبد العزيز',
    'ليلى مجدي','عبد الرحمن وليد','مريم جمال','إسلام ناصر','سلمى هشام'
  ];
  phones text[] := array[
    '+201001234501','+201001234502','+201001234503','+201001234504','+201001234505',
    '+201001234506','+201001234507','+201001234508','+201001234509','+201001234510',
    '+201001234511','+201001234512','+201001234513','+201001234514','+201001234515',
    '+201001234516','+201001234517','+201001234518','+201001234519','+201001234520',
    '+201001234521','+201001234522','+201001234523','+201001234524','+201001234525'
  ];
begin
  select * into c from public.clinics where id = p_clinic_id;
  if not found or not c.is_demo then
    raise exception 'not a demo clinic' using errcode = '22023';
  end if;
  v_tz := c.timezone;
  v_today := (now() at time zone v_tz)::date;

  perform set_config('app.actor_type', 'system', true);

  -- Wipe tenant data (order matters for FKs without cascade)
  delete from public.whatsapp_outbound_jobs where clinic_id = p_clinic_id;
  delete from public.appointment_reminders where clinic_id = p_clinic_id;
  delete from public.whatsapp_messages where clinic_id = p_clinic_id;
  delete from public.whatsapp_conversations where clinic_id = p_clinic_id;
  delete from public.appointment_events where clinic_id = p_clinic_id;
  delete from public.appointments where clinic_id = p_clinic_id;
  delete from public.patients where clinic_id = p_clinic_id;
  delete from public.doctor_working_hours where clinic_id = p_clinic_id;
  delete from public.doctors where clinic_id = p_clinic_id;
  delete from public.usage_counters where clinic_id = p_clinic_id;

  -- Settings & hours
  insert into public.clinic_settings (clinic_id, default_appointment_minutes, slot_step_minutes, reminder_hours_before, whatsapp_language)
  values (p_clinic_id, 30, 15, '{24}', 'ar')
  on conflict (clinic_id) do update set reminders_enabled = true, reminder_hours_before = '{24}';

  delete from public.clinic_business_hours where clinic_id = p_clinic_id;
  insert into public.clinic_business_hours (clinic_id, weekday, opens_at, closes_at, is_closed)
  select p_clinic_id, wd, '10:00', '22:00', wd = 5 from generate_series(0, 6) wd;

  insert into public.clinic_whatsapp_configs (clinic_id, provider, display_phone_number, phone_number_id, is_active)
  values (p_clinic_id, 'mock', '+20 100 000 0000', 'demo-' || left(p_clinic_id::text, 8), true)
  on conflict (clinic_id) do update set provider = 'mock', is_active = true;

  -- Doctors (4) with working hours
  insert into public.doctors (clinic_id, full_name, specialty, phone, appointment_minutes, color)
  values (p_clinic_id, 'د. أحمد الشاذلي', 'باطنة', '+201111111101', 30, '#0a6970') returning id into v_id;
  v_doc := v_doc || v_id;
  insert into public.doctor_working_hours (clinic_id, doctor_id, weekday, starts_at, ends_at)
  select p_clinic_id, v_id, wd, '16:00', '21:00' from unnest(array[0,1,2,3,6]) wd;

  insert into public.doctors (clinic_id, full_name, specialty, phone, appointment_minutes, color)
  values (p_clinic_id, 'د. منى عبد الرحمن', 'أطفال', '+201111111102', 20, '#c8432a') returning id into v_id;
  v_doc := v_doc || v_id;
  insert into public.doctor_working_hours (clinic_id, doctor_id, weekday, starts_at, ends_at)
  select p_clinic_id, v_id, wd, '10:00', '14:00' from unnest(array[0,1,2,3,4,6]) wd;

  insert into public.doctors (clinic_id, full_name, specialty, phone, appointment_minutes, color)
  values (p_clinic_id, 'د. كريم فؤاد', 'جلدية', '+201111111103', 30, '#a35a00') returning id into v_id;
  v_doc := v_doc || v_id;
  insert into public.doctor_working_hours (clinic_id, doctor_id, weekday, starts_at, ends_at)
  select p_clinic_id, v_id, wd, '17:00', '21:30' from unnest(array[1,3,6]) wd;

  insert into public.doctors (clinic_id, full_name, specialty, phone, appointment_minutes, color)
  values (p_clinic_id, 'د. هبة السيد', 'أسنان', '+201111111104', 45, '#157a3d') returning id into v_id;
  v_doc := v_doc || v_id;
  insert into public.doctor_working_hours (clinic_id, doctor_id, weekday, starts_at, ends_at)
  select p_clinic_id, v_id, wd, '12:00', '20:00' from unnest(array[0,2,4,6]) wd;

  -- Patients (25)
  for i in 1..array_length(names, 1) loop
    insert into public.patients (clinic_id, full_name, phone, preferred_language, notes)
    values (p_clinic_id, names[i], phones[i], case when i % 7 = 0 then 'en' else 'ar' end,
            case when i % 5 = 0 then 'يفضل مواعيد المساء' end)
    returning id into v_id;
    v_pat := v_pat || v_id;
  end loop;

  -- Appointments: 14 days back, 10 days ahead, per doctor/working day
  for d in -14..10 loop
    v_day := v_today + d;
    v_wd := extract(dow from v_day);
    for k in 1..array_length(v_doc, 1) loop
      select w.starts_at, w.ends_at, doc.appointment_minutes into v_start, v_end, v_dur
      from public.doctor_working_hours w join public.doctors doc on doc.id = w.doctor_id
      where w.doctor_id = v_doc[k] and w.weekday = v_wd limit 1;
      if v_start is null then continue; end if;

      -- 3 to 5 appointments per doctor per working day, spread over the shift
      for i in 0..(2 + ((d + k) % 3)) loop
        v_slot := v_start + make_interval(mins => v_dur * (i * 2 + ((d + k + i) % 2)));
        if v_slot + make_interval(mins => v_dur) > v_end then exit; end if;

        if d < 0 then
          v_status := case (abs(d) * 7 + k + i) % 10
                        when 0 then 'no_show' when 1 then 'cancelled' else 'completed' end;
        elsif d = 0 then
          v_status := case when v_slot < (now() at time zone v_tz)::time - interval '30 minutes'
                             then (case (k + i) % 6 when 0 then 'no_show' else 'completed' end)::public.appointment_status
                           else (case (k + i) % 3 when 0 then 'confirmed' when 1 then 'scheduled' else 'pending_confirmation' end)::public.appointment_status end;
        elsif d = 1 then
          v_status := case (k + i) % 3 when 0 then 'confirmed' else 'scheduled' end;
        else
          v_status := case (k + i) % 5 when 0 then 'confirmed' when 4 then 'cancelled' else 'scheduled' end;
        end if;

        insert into public.appointments (clinic_id, doctor_id, patient_id, starts_at, ends_at, status, source, notes,
                                         confirmed_at, cancelled_at)
        values (p_clinic_id, v_doc[k], v_pat[1 + ((d * 4 + k * 3 + i * 7) % array_length(v_pat, 1) + array_length(v_pat, 1)) % array_length(v_pat, 1)],
                app.local_ts(v_day, v_slot, v_tz), app.local_ts(v_day, v_slot, v_tz) + make_interval(mins => v_dur),
                v_status, 'demo',
                case when i = 0 then 'كشف أول مرة' when i = 2 then 'متابعة' end,
                case when v_status = 'confirmed' then now() - interval '2 hours' end,
                case when v_status = 'cancelled' then now() - interval '1 day' end)
        on conflict do nothing
        returning * into v_appt;
        if d = 1 and v_tomorrow_appt is null and v_appt.id is not null and v_status = 'scheduled' then
          v_tomorrow_appt := v_appt.id;
        end if;
      end loop;
    end loop;
  end loop;

  -- A sample WhatsApp history: one confirmed reminder, one escalated question
  select * into v_appt from public.appointments a
   where a.clinic_id = p_clinic_id and a.status = 'confirmed' and a.starts_at > now() order by a.starts_at limit 1;
  if found then
    v_conv := app.get_or_create_conversation(p_clinic_id, (select phone from public.patients where id = v_appt.patient_id), v_appt.patient_id);
    insert into public.whatsapp_messages (clinic_id, conversation_id, appointment_id, direction, kind, body, status, provider_message_id, sent_at, created_at)
    values (p_clinic_id, v_conv.id, v_appt.id, 'outbound', 'reminder',
            'تذكير بموعدك في ' || c.name || ' مع ' || (select full_name from public.doctors where id = v_appt.doctor_id) ||
            ' يوم ' || to_char(v_appt.starts_at at time zone v_tz, 'DD/MM') || ' الساعة ' || to_char(v_appt.starts_at at time zone v_tz, 'HH12:MI AM') ||
            E'.\nللتأكيد اكتب 1، للإلغاء اكتب 2، لتغيير الموعد اكتب 3.',
            'read', 'mock-' || gen_random_uuid(), now() - interval '3 hours', now() - interval '3 hours');
    insert into public.whatsapp_messages (clinic_id, conversation_id, appointment_id, direction, kind, body, status, provider_message_id, created_at)
    values (p_clinic_id, v_conv.id, v_appt.id, 'inbound', 'inbound', '1', 'received', 'mock-' || gen_random_uuid(), now() - interval '2 hours 50 minutes');
    insert into public.whatsapp_messages (clinic_id, conversation_id, appointment_id, direction, kind, body, status, provider_message_id, sent_at, created_at)
    values (p_clinic_id, v_conv.id, v_appt.id, 'outbound', 'reply', 'تم تأكيد موعدك. نراك قريبًا 🌿', 'delivered', 'mock-' || gen_random_uuid(), now() - interval '2 hours 49 minutes', now() - interval '2 hours 49 minutes');
    update public.whatsapp_conversations set appointment_id = v_appt.id, last_inbound_at = now() - interval '2 hours 50 minutes', last_outbound_at = now() - interval '2 hours 49 minutes' where id = v_conv.id;
    perform app.increment_usage(p_clinic_id, 'whatsapp_messages_sent', 2);
    perform app.increment_usage(p_clinic_id, 'whatsapp_messages_received', 1);
  end if;

  v_conv := app.get_or_create_conversation(p_clinic_id, phones[12], v_pat[12]);
  insert into public.whatsapp_messages (clinic_id, conversation_id, direction, kind, body, status, provider_message_id, created_at)
  values (p_clinic_id, v_conv.id, 'inbound', 'inbound', 'هل الدكتور بيكشف حالات السكر؟ وكام سعر الكشف؟', 'received', 'mock-' || gen_random_uuid(), now() - interval '40 minutes');
  insert into public.whatsapp_messages (clinic_id, conversation_id, direction, kind, body, status, provider_message_id, sent_at, created_at)
  values (p_clinic_id, v_conv.id, 'outbound', 'escalation', 'وصلتنا رسالتك، وهيتواصل معاك فريق العيادة في أقرب وقت للرد على استفسارك.', 'delivered', 'mock-' || gen_random_uuid(), now() - interval '39 minutes', now() - interval '39 minutes');
  update public.whatsapp_conversations
     set state = 'escalated', escalated_at = now() - interval '39 minutes', escalation_reason = 'question_for_staff',
         unread_count = 1, last_inbound_at = now() - interval '40 minutes', last_outbound_at = now() - interval '39 minutes'
   where id = v_conv.id;
  perform app.increment_usage(p_clinic_id, 'whatsapp_messages_sent', 1);
  perform app.increment_usage(p_clinic_id, 'whatsapp_messages_received', 1);
end $$;

-- Public RPC: reset demo data (owner/admin of a demo clinic only)
create or replace function public.reset_demo_clinic(p_clinic_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app.assert_manage(p_clinic_id);
  if not exists (select 1 from public.clinics where id = p_clinic_id and is_demo) then
    raise exception 'only demo clinics can be reset' using errcode = '22023';
  end if;
  perform app.seed_demo_clinic(p_clinic_id);
end $$;
grant execute on function public.reset_demo_clinic(uuid) to authenticated;

-- Seed helper used by supabase/seed.sql: create an auth user with a password
create or replace function app.seed_auth_user(p_id uuid, p_email text, p_password text, p_full_name text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                          confirmation_token, recovery_token, email_change_token_new, email_change, is_sso_user)
  values ('00000000-0000-0000-0000-000000000000', p_id, 'authenticated', 'authenticated', p_email,
          extensions.crypt(p_password, extensions.gen_salt('bf')), now(),
          '{"provider":"email","providers":["email"]}'::jsonb, jsonb_build_object('full_name', p_full_name),
          now(), now(), '', '', '', '', false)
  on conflict (id) do nothing;
  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), p_id, p_id::text,
          jsonb_build_object('sub', p_id::text, 'email', p_email, 'email_verified', true, 'phone_verified', false),
          'email', now(), now(), now())
  on conflict do nothing;
  insert into public.profiles (user_id, full_name) values (p_id, p_full_name)
  on conflict (user_id) do update set full_name = excluded.full_name;
end $$;
