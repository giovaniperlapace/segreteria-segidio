begin;
set local lock_timeout = '5s';

-- Independent assignments, one authorizer decision. The manager's existing
-- bulk override may record the same manual decision on several assignments.
create unique index invitation_proposals_first_decision
  on public.invitation_proposals(event_id,contact_id)
  where status <> 'pending' and decided_by_profile_id = authorizer_profile_id;

-- Keep the other assignments for audit without attributing a decision to
-- someone who never made it. The winning row contains the entire part map.
create view public.current_invitation_proposals with (security_invoker = true) as
select p.* from public.invitation_proposals p
where p.status <> 'pending' or not exists (
  select from public.invitation_proposals d
  where d.event_id = p.event_id and d.contact_id = p.contact_id and d.status <> 'pending'
);
revoke all on public.current_invitation_proposals from public, anon, authenticated;
grant select on public.current_invitation_proposals to authenticated, service_role;

-- Resolve the other assignees' decisions as owner to avoid RLS recursion.
-- Return only the invoking authorizer's own remaining IDs.
create function public.my_current_proposal_ids() returns setof bigint
language sql stable security definer set search_path = '' as $$
  select p.id from public.current_invitation_proposals p
  where p.authorizer_profile_id = (select auth.uid())
    and (select public.current_profile_role()) = 'reference';
$$;
revoke all on function public.my_current_proposal_ids() from public, anon;
grant execute on function public.my_current_proposal_ids() to authenticated;

alter policy invitation_proposals_select_access on public.invitation_proposals
  using ((select public.is_manager()) or id in (select public.my_current_proposal_ids()));
alter policy invitation_proposals_reference_update on public.invitation_proposals
  using (status = 'pending' and authorizer_profile_id = (select auth.uid())
    and id in (select public.my_current_proposal_ids()));

-- Use the same filter in the definer reads and manager candidate summary.
-- Preserve the installed definitions, rejecting unexpected schema drift.
do $$
declare
  fn regprocedure;
  definition text;
begin
  foreach fn in array array[
    'public.my_invitation_proposals()'::regprocedure,
    'public.my_proposal_contact(bigint,bigint)'::regprocedure,
    'public.my_proposal_edit_fields(bigint,bigint)'::regprocedure,
    'public.event_candidate_contacts_page(bigint,text,text,text,text,text,bigint[],bigint[],bigint[],text,text,integer,integer)'::regprocedure
  ] loop
    definition := pg_get_functiondef(fn);
    if strpos(definition, 'from public.invitation_proposals ') = 0 then
      raise exception 'Unexpected proposal query in %', fn;
    end if;
    execute replace(definition, 'from public.invitation_proposals ', 'from public.current_invitation_proposals ');
  end loop;
end$$;

-- An assignment requested again after a decision cannot reopen it.
create or replace function public.assign_invitation_proposals(
  p_event_id bigint, p_contacts bigint[], p_authorizers uuid[], p_note text
) returns integer language plpgsql security invoker set search_path = '' as $$
declare
  inserted integer;
begin
  if public.is_manager() is not true then raise exception 'MANAGER_REQUIRED'; end if;
  if coalesce(cardinality(p_authorizers),0) = 0 or exists (
    select from unnest(p_authorizers) a(id) where not exists (
      select from public.profiles p where p.id = a.id and p.active and p.role = 'reference'
    )
  ) then raise exception 'INVALID_AUTHORIZER'; end if;
  if coalesce(cardinality(p_contacts),0) = 0 or not exists (
    select from public.events where id = p_event_id
  ) or exists (
    select from unnest(p_contacts) c(id) where not exists (
      select from public.contacts where id = c.id and deleted_at is null
    ) or exists (
      select from public.event_invitations where event_id = p_event_id and contact_id = c.id
    )
  ) then raise exception 'INVALID_CANDIDATES'; end if;
  insert into public.invitation_proposals(event_id,contact_id,authorizer_profile_id,manager_note,created_by_profile_id)
    select distinct p_event_id,c.id,a.id,nullif(trim(p_note),''),auth.uid()
    from unnest(p_contacts) c(id) cross join unnest(p_authorizers) a(id)
    where not exists (
      select from public.invitation_proposals d
      where d.event_id = p_event_id and d.contact_id = c.id and d.status <> 'pending'
    )
    order by 2,3
    on conflict (event_id,contact_id,authorizer_profile_id) do nothing;
  get diagnostics inserted = row_count;
  return inserted;
end;
$$;

notify pgrst, 'reload schema';
commit;
