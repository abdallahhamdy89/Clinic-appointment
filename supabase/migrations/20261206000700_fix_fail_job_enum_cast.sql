-- fail_outbound_job assigned a text CASE expression to enum columns, which Postgres rejects
-- ("column status is of type job_status but expression is of type text"). Jobs the worker
-- tried to fail therefore stayed in 'processing'. Cast the expressions explicitly.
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
     set status = (case when v_dead then 'dead' else 'pending' end)::public.job_status,
         locked_at = null, last_error = left(p_error, 500),
         next_attempt_at = now() + make_interval(mins => power(2, least(j.attempts, 6))::int)
   where id = j.id;
  update public.whatsapp_messages
     set status = (case when v_dead then 'failed' else 'queued' end)::public.message_status,
         error = left(p_error, 500), status_updated_at = now()
   where id = j.message_id;
  if v_dead then
    update public.appointment_reminders set status = 'failed', error = left(p_error, 500) where message_id = j.message_id;
  end if;
end $$;
