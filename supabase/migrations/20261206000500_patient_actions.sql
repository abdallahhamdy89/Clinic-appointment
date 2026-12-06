-- ============================================================================
-- 0500  Patient-initiated actions (called by the WhatsApp engine with the
--       service role). They tag audit events with actor_type = 'patient' and
--       enforce the business rules a patient must respect.
-- ============================================================================

-- Cloud API: reminders outside the 24h customer-service window must use an
-- approved message template. Stored per clinic (templates are per WABA).
alter table public.clinic_whatsapp_configs
  add column if not exists reminder_template_name text,
  add column if not exists reminder_template_language text not null default 'ar';

create or replace function app.assert_patient_owns(p_appointment public.appointments, p_patient_id uuid)
returns void language plpgsql immutable as $$
begin
  if p_appointment.patient_id <> p_patient_id then
    raise exception 'forbidden: appointment does not belong to this patient' using errcode = '42501';
  end if;
end $$;

create or replace function public.patient_confirm_appointment(p_appointment_id uuid, p_patient_id uuid)
returns public.appointments language plpgsql security definer set search_path = '' as $$
declare a public.appointments;
begin
  if not app.is_privileged() then raise exception 'forbidden' using errcode = '42501'; end if;
  perform set_config('app.actor_type', 'patient', true);
  select * into a from public.appointments where id = p_appointment_id for update;
  if not found then raise exception 'appointment not found' using errcode = 'P0002'; end if;
  perform app.assert_patient_owns(a, p_patient_id);
  if a.status not in ('scheduled', 'pending_confirmation', 'confirmed') then
    raise exception 'appointment_not_active' using errcode = '22023';
  end if;
  if a.starts_at < now() then raise exception 'appointment_in_past' using errcode = '22023'; end if;
  update public.appointments set status = 'confirmed', confirmed_at = coalesce(confirmed_at, now())
   where id = a.id returning * into a;
  return a;
end $$;

create or replace function public.patient_cancel_appointment(p_appointment_id uuid, p_patient_id uuid, p_reason text default 'cancelled_by_patient_whatsapp')
returns public.appointments language plpgsql security definer set search_path = '' as $$
declare a public.appointments;
begin
  if not app.is_privileged() then raise exception 'forbidden' using errcode = '42501'; end if;
  perform set_config('app.actor_type', 'patient', true);
  select * into a from public.appointments where id = p_appointment_id for update;
  if not found then raise exception 'appointment not found' using errcode = 'P0002'; end if;
  perform app.assert_patient_owns(a, p_patient_id);
  if a.status not in ('scheduled', 'pending_confirmation', 'confirmed') then
    raise exception 'appointment_not_active' using errcode = '22023';
  end if;
  update public.appointments
     set status = 'cancelled', cancelled_at = now(), cancellation_reason = p_reason
   where id = a.id returning * into a;
  return a;
end $$;

create or replace function public.patient_reschedule_appointment(p_appointment_id uuid, p_patient_id uuid, p_starts_at timestamptz)
returns public.appointments language plpgsql security definer set search_path = '' as $$
declare a public.appointments; s public.clinic_settings; v_end timestamptz; v_dur int;
begin
  if not app.is_privileged() then raise exception 'forbidden' using errcode = '42501'; end if;
  perform set_config('app.actor_type', 'patient', true);
  select * into a from public.appointments where id = p_appointment_id for update;
  if not found then raise exception 'appointment not found' using errcode = 'P0002'; end if;
  perform app.assert_patient_owns(a, p_patient_id);
  if a.status not in ('scheduled', 'pending_confirmation', 'confirmed') then
    raise exception 'appointment_not_active' using errcode = '22023';
  end if;
  select * into s from public.clinic_settings where clinic_id = a.clinic_id;
  if p_starts_at < now() + make_interval(mins => coalesce(s.min_booking_lead_minutes, 0)) then
    raise exception 'outside_working_hours: too soon' using errcode = '22023';
  end if;
  v_dur := extract(epoch from (a.ends_at - a.starts_at))::int / 60;
  v_end := p_starts_at + make_interval(mins => v_dur);
  if not app.within_working_hours(a.doctor_id, p_starts_at, v_end) then
    raise exception 'outside_working_hours: the doctor is not available at this time' using errcode = '22023';
  end if;
  perform app.assert_slot_free(a.doctor_id, p_starts_at, v_end, a.id);
  update public.appointments
     set starts_at = p_starts_at, ends_at = v_end, status = 'confirmed',
         confirmed_at = now(), cancelled_at = null, cancellation_reason = null
   where id = a.id returning * into a;
  return a;
end $$;

grant execute on function public.patient_confirm_appointment(uuid, uuid) to service_role;
grant execute on function public.patient_cancel_appointment(uuid, uuid, text) to service_role;
grant execute on function public.patient_reschedule_appointment(uuid, uuid, timestamptz) to service_role;

-- Inbound message recording (service role) – keeps the write path in SQL
create or replace function public.record_inbound_message(
  p_clinic_id uuid, p_phone text, p_body text, p_provider_message_id text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare c public.whatsapp_conversations; m public.whatsapp_messages;
begin
  if not app.is_privileged() then raise exception 'forbidden' using errcode = '42501'; end if;
  c := app.get_or_create_conversation(p_clinic_id, p_phone, null);
  insert into public.whatsapp_messages (clinic_id, conversation_id, appointment_id, direction, kind, body, status, provider_message_id)
  values (p_clinic_id, c.id, c.appointment_id, 'inbound', 'inbound', coalesce(p_body, ''), 'received', p_provider_message_id)
  on conflict (provider_message_id) do nothing
  returning * into m;
  update public.whatsapp_conversations
     set last_inbound_at = now(), unread_count = unread_count + 1
   where id = c.id returning * into c;
  perform app.increment_usage(p_clinic_id, 'whatsapp_messages_received', 1);
  return jsonb_build_object('conversation', to_jsonb(c), 'message', to_jsonb(m));
end $$;
grant execute on function public.record_inbound_message(uuid, text, text, text) to service_role;

-- Public wrappers for the worker/engine (service role only); the app schema
-- is not exposed through the REST API.
create or replace function public.app_enqueue_outbound(
  p_clinic_id uuid, p_conversation_id uuid, p_body text, p_kind text, p_appointment_id uuid default null
) returns public.whatsapp_messages language plpgsql security definer set search_path = '' as $$
begin
  if not app.is_privileged() then raise exception 'forbidden' using errcode = '42501'; end if;
  return app.enqueue_outbound_message(p_clinic_id, p_conversation_id, p_body, p_kind, p_appointment_id);
end $$;
grant execute on function public.app_enqueue_outbound(uuid, uuid, text, text, uuid) to service_role;

create or replace function public.app_increment_usage(p_clinic_id uuid, p_metric text, p_n int default 1)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not app.is_privileged() then raise exception 'forbidden' using errcode = '42501'; end if;
  perform app.increment_usage(p_clinic_id, p_metric, p_n);
end $$;
grant execute on function public.app_increment_usage(uuid, text, int) to service_role;
