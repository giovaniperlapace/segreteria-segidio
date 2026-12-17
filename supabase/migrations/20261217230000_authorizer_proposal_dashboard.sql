-- Remove account links without deleting the people, their address-book
-- associations or the proposals already assigned by authorizer_profile_id.
begin;
set local lock_timeout = '5s';

-- The previous client still selects profile_id. Keep a NULL-only placeholder
-- until it is retired. The existing audit trigger records the prior values.
update public.internal_references set profile_id = null where profile_id is not null;
alter table public.internal_references
  drop constraint internal_references_profile_id_fkey,
  drop constraint internal_references_profile_id_key,
  add constraint internal_references_no_account check (profile_id is null);
comment on column public.internal_references.profile_id is
  'Deprecated, always NULL. Account assignments exist only on invitation_proposals.';

-- The old dashboard uses this function to decide whether to show the address book.
create or replace function public.current_internal_reference_id() returns bigint
language sql stable set search_path = '' as $$ select null::bigint; $$;

create or replace function public.admin_manage_profile(
  actor_profile_id uuid,
  target_profile_id uuid,
  target_email citext,
  target_first_name text,
  target_last_name text,
  target_role public.app_role,
  target_active boolean,
  target_reference_id bigint default null,
  target_receives_response_notifications boolean default false
)
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  existing_profile public.profiles%rowtype;
  combined_name text;
begin
  perform pg_advisory_xact_lock(hashtext('public.admin_manage_profile'));

  if not exists (
    select 1
    from public.profiles p
    where p.id = actor_profile_id
      and p.role = 'manager'
      and p.active
  ) then
    raise exception 'MANAGER_REQUIRED';
  end if;

  -- Keep the signature compatible with callers passing NULL.
  if target_reference_id is not null then
    raise exception 'REFERENCE_LINK_DISABLED';
  end if;

  if length(trim(target_first_name)) = 0 then
    raise exception 'FIRST_NAME_REQUIRED';
  end if;

  if length(trim(target_last_name)) = 0 then
    raise exception 'LAST_NAME_REQUIRED';
  end if;

  if length(trim(target_email::text)) = 0 then
    raise exception 'EMAIL_REQUIRED';
  end if;

  combined_name = concat_ws(' ', trim(target_first_name), trim(target_last_name));

  select *
  into existing_profile
  from public.profiles p
  where p.id = target_profile_id;

  if existing_profile.id is not null
    and existing_profile.role = 'manager'
    and existing_profile.active
    and not (target_role = 'manager' and target_active)
    and (
      select count(*)
      from public.profiles p
      where p.role = 'manager'
        and p.active
    ) <= 1
  then
    raise exception 'LAST_ACTIVE_MANAGER';
  end if;

  perform set_config('app.actor_profile_id', actor_profile_id::text, true);

  insert into public.profiles (
    id,
    email,
    first_name,
    last_name,
    full_name,
    role,
    active,
    receives_response_notifications
  )
  values (
    target_profile_id,
    lower(trim(target_email::text))::citext,
    trim(target_first_name),
    trim(target_last_name),
    combined_name,
    target_role,
    target_active,
    target_receives_response_notifications and target_role = 'manager'
  )
  on conflict (id) do update
  set
    email = excluded.email,
    first_name = excluded.first_name,
    last_name = excluded.last_name,
    role = excluded.role,
    active = excluded.active,
    receives_response_notifications = excluded.receives_response_notifications;
end;
$$;

create or replace function public.check_invitation_authorizer() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select from public.profiles where id = new.authorizer_profile_id
                 and active and role = 'reference') then
    raise exception 'INVALID_AUTHORIZER';
  end if;
  return new;
end;
$$;

-- These helpers also govern history, invitation and contact group reads.
create or replace function public.can_access_contact(target_contact_id bigint)
returns boolean language sql stable set search_path = '' as $$
  select public.is_manager();
$$;
create or replace function public.can_access_event(target_event_id bigint)
returns boolean language sql stable set search_path = '' as $$
  select public.is_manager();
$$;

alter policy internal_references_select_access on public.internal_references
  using ((select public.is_manager()));
alter policy contact_references_select_access on public.contact_references
  using ((select public.is_manager()));
alter policy contact_references_reference_insert_self on public.contact_references
  with check (false);
alter policy contacts_insert_manager_or_creator on public.contacts
  with check ((select public.is_manager()));
alter policy groups_select_active_or_manager on public.groups
  using ((select public.is_manager()));
alter policy contact_languages_select_active_or_manager on public.contact_languages
  using ((select public.is_manager()));

-- The scheduled job runs as its owner. Supabase default grants can also
-- expose this maintenance function to API clients despite REVOKE FROM PUBLIC.
do $$begin
  if to_regprocedure('public.conclude_past_events()') is not null then
    revoke execute on function public.conclude_past_events() from authenticated, anon;
  end if;
end$$;

-- Derive counts from the exact same user-scoped rows as the event detail.
create function public.my_proposal_events()
returns table(event_id bigint, event_title text, event_starts_at timestamptz,
  pending_count bigint, approved_count bigint, excluded_count bigint)
language sql stable security invoker set search_path = '' as $$
  select p.event_id, p.event_title, p.event_starts_at,
    count(*) filter (where p.status = 'pending'),
    count(*) filter (where p.status = 'approved'),
    count(*) filter (where p.status = 'excluded')
  from public.my_invitation_proposals() p
  group by p.event_id, p.event_title, p.event_starts_at;
$$;

-- Open one read-only card by proposal, never by an arbitrary contact ID.
-- Exclude private addresses, personal notes and unrelated event history.
create function public.my_proposal_contact(p_event_id bigint, p_proposal_id bigint)
returns table(honorific_title text, first_name text, last_name text,
  institutional_role text, institution text, office_name text,
  city text, country text, email text, phone text, website text)
language sql stable security definer set search_path = '' as $$
  select c.honorific_title, c.first_name, c.last_name, c.institutional_role,
    c.institution, c.office_name, coalesce(nullif(c.office_city,''), c.city),
    coalesce(nullif(c.office_country,''), c.country), c.email::text, c.phone, c.website
  from public.invitation_proposals p
  join public.contacts c on c.id = p.contact_id and c.deleted_at is null
  where p.id = p_proposal_id and p.event_id = p_event_id
    and p.authorizer_profile_id = (select auth.uid())
    and (select public.current_profile_role()) = 'reference';
$$;

-- Reuse the per-decision RPC in one transaction. A stale selection, duplicate
-- or wrong owner in either set must roll back the entire submission.
create function public.review_invitation_proposals(
  p_event_id bigint, p_approved bigint[], p_excluded bigint[], p_note text
) returns integer language plpgsql security invoker set search_path = '' as $$
declare
  total integer := 0;
begin
  if public.current_profile_role() is distinct from 'reference'
     or coalesce(cardinality(p_approved || p_excluded), 0) = 0
  then raise exception 'INVALID_DECISION'; end if;
  if (select count(*) from public.my_invitation_proposals() p
      where p.event_id = p_event_id and p.status = 'pending'
      and p.id = any(p_approved || p_excluded)) <> cardinality(p_approved || p_excluded)
  then raise exception 'STALE_PROPOSALS'; end if;
  if cardinality(p_approved) > 0 then
    total := public.decide_invitation_proposals(p_event_id, p_approved, 'approved', p_note);
  end if;
  if cardinality(p_excluded) > 0 then
    total := total + public.decide_invitation_proposals(p_event_id, p_excluded, 'excluded', p_note);
  end if;
  return total;
end;
$$;

revoke all on function public.my_proposal_events(), public.my_proposal_contact(bigint,bigint),
  public.review_invitation_proposals(bigint,bigint[],bigint[],text) from public, anon;
grant execute on function public.my_proposal_events(), public.my_proposal_contact(bigint,bigint),
  public.review_invitation_proposals(bigint,bigint[],bigint[],text) to authenticated;
notify pgrst, 'reload schema';
commit;
