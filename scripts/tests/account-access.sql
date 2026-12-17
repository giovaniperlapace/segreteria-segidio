-- Only for an isolated PostgreSQL cluster. Run with psql -v ON_ERROR_STOP=1.
create role anon;
create role authenticated;
create role service_role bypassrls;
create schema auth;
create table auth.users(id uuid primary key, raw_app_meta_data jsonb);
create function auth.jwt() returns jsonb language sql stable as $$
  select current_setting('request.jwt.claims', true)::jsonb;
$$;
create function auth.uid() returns uuid language sql stable as $$
  select (auth.jwt()->>'sub')::uuid;
$$;
grant usage on schema auth to authenticated;
\ir ../../supabase/migrations/20260602163000_initial_mvp_schema.sql
\ir ../../supabase/migrations/20260606100000_soft_delete_contacts_references.sql
\ir ../../supabase/migrations/20261217210000_account_access.sql

begin;
insert into auth.users values
  ('00000000-0000-0000-0000-000000000001','{}'),
  ('00000000-0000-0000-0000-000000000002','{"segidio_invited":true}');
insert into public.profiles(id,full_name,email,role) values
  ('00000000-0000-0000-0000-000000000001','Admin','admin@example.org','manager'),
  ('00000000-0000-0000-0000-000000000002','Ref','ref@example.org','reference');
insert into public.internal_references(full_name, profile_id)
  values ('Ref','00000000-0000-0000-0000-000000000002');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000001","amr":[{"method":"otp"}]}';
do $$begin
  assert public.is_manager();
  assert not has_table_privilege('authenticated','public.account_access','select');
  assert not has_table_privilege('anon','public.account_access','update');
end$$;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000002","email":"ref@example.org","amr":[{"method":"oauth"}]}';
do $$begin
  assert not public.account_session_allowed();
  assert public.current_internal_reference_id() is null;
  assert (select count(*) from public.profiles) = 0;
end$$;
reset role;
update public.account_access set method='google';
set local role authenticated;
do $$begin
  assert public.account_session_allowed() and not public.is_manager();
  assert public.current_internal_reference_id() is not null;
  assert (select count(*) from public.profiles) = 1;
end$$;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000002","email":"ref@example.org","amr":[{"method":"password"}]}';
do $$begin assert not public.account_session_allowed(); end$$;
reset role;
update public.account_access set method='password', link_digest='test', expires_at=now();
set local role authenticated;
do $$begin assert public.account_session_allowed(); end$$;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000002","email":"ref@example.org","amr":[{"method":"otp"}]}';
do $$begin assert not public.account_session_allowed(); end$$;
reset role;
update public.profiles set active=false where role='reference';
do $$begin assert not exists(select from public.account_access where link_digest is not null); end$$;
rollback;
