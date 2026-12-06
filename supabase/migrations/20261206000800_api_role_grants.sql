-- Supabase Cloud projects do not grant table/sequence privileges to the API roles
-- (anon, authenticated, service_role) the way the local stack's default privileges do.
-- Without these grants PostgREST answers "permission denied" before RLS is even consulted.
-- RLS policies remain the real access control; these grants only let the roles reach the tables.

grant usage on schema public to anon, authenticated, service_role;

grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
grant select on all tables in schema public to anon;
grant usage, select on all sequences in schema public to authenticated, service_role;

-- Server-side secrets: only the service role may ever read these (RLS has no policies either).
revoke all on public.clinic_whatsapp_secrets from anon, authenticated;
revoke all on public.platform_settings from anon, authenticated;

-- Future tables/sequences created by migrations get the same grants.
do $$
begin
  execute 'alter default privileges for role postgres in schema public grant select, insert, update, delete on tables to authenticated, service_role';
  execute 'alter default privileges for role postgres in schema public grant select on tables to anon';
  execute 'alter default privileges for role postgres in schema public grant usage, select on sequences to authenticated, service_role';
exception when insufficient_privilege then
  raise notice 'skipping default privileges (not a member of postgres)';
end $$;
