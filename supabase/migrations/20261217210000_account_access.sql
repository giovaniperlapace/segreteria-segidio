begin;

-- Keep link digests out of profiles, audit snapshots and client queries.
create table public.account_access (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  method text not null check (method in ('legacy', 'pending', 'setting_password', 'google', 'password')),
  link_digest text unique,
  expires_at timestamptz,
  sent_at timestamptz not null default '-infinity',
  check ((link_digest is null) = (expires_at is null)),
  check (method <> 'google' or link_digest is null)
);
alter table public.account_access enable row level security;
revoke all on public.account_access from public, anon, authenticated;
grant select, insert, update on public.account_access to service_role;

-- New invitations start locked in the same transaction that grants the role.
-- Old releases and the emergency provisioning script do not set this marker.
create function public.initialize_account_access() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from auth.users where id = new.id
    and raw_app_meta_data ->> 'segidio_invited' = 'true') then
    insert into public.account_access(profile_id, method) values (new.id, 'pending');
  end if;
  return new;
end;
$$;
revoke all on function public.initialize_account_access() from public, anon, authenticated;
create trigger initialize_account_access after insert on public.profiles
  for each row execute function public.initialize_account_access();

-- A disabled profile must never regain a previously issued link on reactivation.
create function public.invalidate_account_link() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.account_access set link_digest = null, expires_at = null, sent_at = default
    where profile_id = new.id;
  return new;
end;
$$;
revoke all on function public.invalidate_account_link() from public, anon, authenticated;
create trigger invalidate_account_link after update of active, email on public.profiles
  for each row when (not new.active or old.email is distinct from new.email)
  execute function public.invalidate_account_link();

-- The old release can still serve existing profiles until they choose a method.
-- Once activated, enforce the signed Auth method even for direct PostgREST access.
create function public.account_session_allowed() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case
      when a.method is null or a.method = 'legacy' then true
      when a.method in ('pending','setting_password') then false
      else lower(p.email::text) = lower(auth.jwt()->>'email') and (
        (auth.jwt()->'amr') @> '[{"method":"oauth"}]'::jsonb
        or (a.method = 'password' and (auth.jwt()->'amr') @> '[{"method":"password"}]'::jsonb)
      )
    end
    from public.profiles p left join public.account_access a on a.profile_id = p.id
    where p.id = auth.uid() and p.active
  ), false);
$$;
revoke all on function public.account_session_allowed() from public, anon;
grant execute on function public.account_session_allowed() to authenticated, service_role;

create or replace function public.current_profile_role() returns public.app_role
language sql stable security definer set search_path = '' as $$
  select p.role from public.profiles p
  where p.id = (select auth.uid()) and p.active and (select public.account_session_allowed());
$$;

create or replace function public.current_internal_reference_id() returns bigint
language sql stable security definer set search_path = '' as $$
  select ir.id from public.internal_references ir
  where ir.profile_id = (select auth.uid()) and ir.active and ir.deleted_at is null
    and (select public.account_session_allowed())
  limit 1;
$$;

-- Also cover policies which use auth.uid() directly.
create policy profiles_session on public.profiles as restrictive for select to authenticated
  using ((select public.account_session_allowed()));
create policy references_session on public.internal_references as restrictive for select to authenticated
  using ((select public.account_session_allowed()));
create policy contact_creator_session on public.contacts as restrictive for insert to authenticated
  with check ((select public.account_session_allowed()));

notify pgrst, 'reload schema';
commit;
