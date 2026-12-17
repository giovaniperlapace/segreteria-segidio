-- "reference" remains the stored role code for compatibility with the deployed
-- client. An authorizer is a profile, independently of any address book record.
begin;
set local lock_timeout = '5s';

alter table public.invitation_proposals
  add column authorizer_profile_id uuid references public.profiles(id),
  alter column reference_id drop not null;

-- Preserve the original reference for history. Fail the transaction rather than
-- guess an owner if a legacy assignment cannot be resolved.
alter table public.invitation_proposals disable trigger invitation_proposals_protect_reference_update;
alter table public.invitation_proposals disable trigger invitation_proposals_set_updated_at;
update public.invitation_proposals ip set authorizer_profile_id = r.profile_id
from public.internal_references r where r.id = ip.reference_id;
alter table public.invitation_proposals enable trigger invitation_proposals_set_updated_at;
alter table public.invitation_proposals enable trigger invitation_proposals_protect_reference_update;
alter table public.invitation_proposals
  alter column authorizer_profile_id set not null,
  add constraint invitation_proposals_authorizer_unique unique(event_id,contact_id,authorizer_profile_id);
create index invitation_proposals_authorizer_status_idx
  on public.invitation_proposals(authorizer_profile_id,status,id);
comment on table public.invitation_proposals is
  'One decision per event, contact and authorizer account. reference_id is legacy provenance only.';

-- Accept inserts from the previous release during rollout. Never derive the
-- recipient from a reference again after insertion.
create function public.check_invitation_authorizer() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.authorizer_profile_id is null and new.reference_id is not null then
    select profile_id into new.authorizer_profile_id from public.internal_references
    where id = new.reference_id and deleted_at is null and active;
  end if;
  if not exists (select from public.profiles where id = new.authorizer_profile_id
                 and active and role = 'reference') then
    raise exception 'INVALID_AUTHORIZER';
  end if;
  return new;
end;
$$;
create trigger check_invitation_authorizer before insert or update of authorizer_profile_id
  on public.invitation_proposals for each row execute function public.check_invitation_authorizer();

alter policy invitation_proposals_select_access on public.invitation_proposals
  using ((select public.is_manager()) or (
    (select public.current_profile_role()) = 'reference'
    and authorizer_profile_id = (select auth.uid())
  ));
alter policy invitation_proposals_reference_update on public.invitation_proposals
  using ((select public.current_profile_role()) = 'reference'
    and authorizer_profile_id = (select auth.uid()) and status = 'pending')
  with check ((select public.current_profile_role()) = 'reference'
    and authorizer_profile_id = (select auth.uid()) and status in ('approved','excluded')
    and decided_by_profile_id = (select auth.uid()) and decided_at is not null);

create or replace function public.protect_invitation_proposal_reference_update()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if current_user = 'service_role' or public.is_manager() then
    return new;
  end if;
  if public.current_profile_role() is distinct from 'reference'
    or old.authorizer_profile_id is distinct from auth.uid()
    or old.status <> 'pending' or new.status not in ('approved','excluded')
    or new.decided_by_profile_id is distinct from auth.uid()
    or (to_jsonb(new) - array['status','decision_note','decided_by_profile_id','decided_at'])
       is distinct from (to_jsonb(old) - array['status','decision_note','decided_by_profile_id','decided_at'])
  then
    raise exception 'INVALID_AUTHORIZER_UPDATE';
  end if;
  new.decided_at := now();
  perform set_config('app.actor_profile_id', auth.uid()::text, true);
  return new;
end;
$$;

-- The previous client joins events for legacy, explicitly linked assignments.
-- New proposals alone do not open event files, contacts or other invitations.
create or replace function public.can_access_event(target_event_id bigint)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(public.is_manager(), false) or exists (
    select from public.event_invitations ei
    join public.contact_references cr on cr.contact_id = ei.contact_id
    where ei.event_id = target_event_id and cr.reference_id = public.current_internal_reference_id()
  ) or exists (
    select from public.invitation_proposals ip where ip.event_id = target_event_id
      and ip.authorizer_profile_id = auth.uid()
      and ip.reference_id = public.current_internal_reference_id()
  );
$$;

create function public.my_invitation_proposals()
returns table(id bigint, event_id bigint, event_title text, event_starts_at timestamptz,
  contact_name text, contact_detail text, manager_note text,
  status public.invitation_proposal_status, decision_note text)
language sql stable security definer set search_path = '' as $$
  select ip.id, ip.event_id, e.title, e.starts_at,
    coalesce(nullif(trim(concat_ws(' ',c.first_name,c.last_name)),''), nullif(c.institution,''), 'Contatto senza nome'),
    concat_ws(' · ',nullif(c.institutional_role,''),nullif(c.institution,'')),
    ip.manager_note, ip.status, ip.decision_note
  from public.invitation_proposals ip
  join public.contacts c on c.id = ip.contact_id and c.deleted_at is null
  join public.events e on e.id = ip.event_id
  where ip.authorizer_profile_id = (select auth.uid())
    and (select public.current_profile_role()) = 'reference';
$$;

-- One atomic insert for all selected pairs. Invalid or stale selections must
-- not result in a silently shortened list.
create function public.assign_invitation_proposals(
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
    order by 2,3
    on conflict (event_id,contact_id,authorizer_profile_id) do nothing;
  get diagnostics inserted = row_count;
  return inserted;
end;
$$;

create function public.decide_invitation_proposals(
  p_event_id bigint, p_ids bigint[], p_decision public.invitation_proposal_status, p_note text
) returns integer language plpgsql security invoker set search_path = '' as $$
declare
  changed integer;
begin
  if public.current_profile_role() is distinct from 'reference'
    or p_decision is null or p_decision = 'pending' or coalesce(cardinality(p_ids),0) = 0
  then raise exception 'INVALID_DECISION'; end if;
  update public.invitation_proposals
    set status = p_decision, decision_note = nullif(trim(p_note),''),
        decided_by_profile_id = auth.uid(), decided_at = now()
    where event_id = p_event_id and id = any(p_ids)
      and authorizer_profile_id = auth.uid() and status = 'pending';
  get diagnostics changed = row_count;
  if changed <> cardinality(p_ids) then raise exception 'STALE_PROPOSALS'; end if;
  return changed;
end;
$$;
revoke all on function public.my_invitation_proposals(),
  public.assign_invitation_proposals(bigint,bigint[],uuid[],text),
  public.decide_invitation_proposals(bigint,bigint[],public.invitation_proposal_status,text) from public,anon;
grant execute on function public.my_invitation_proposals(),
  public.assign_invitation_proposals(bigint,bigint[],uuid[],text),
  public.decide_invitation_proposals(bigint,bigint[],public.invitation_proposal_status,text) to authenticated;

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
  selected_reference public.internal_references%rowtype;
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

  -- Only an explicit link from the references screen may change the address book.
  if target_role = 'reference' and target_reference_id is not null then
    select *
    into selected_reference
    from public.internal_references ir
    where ir.id = target_reference_id
    for update;

    if selected_reference.id is null then
      raise exception 'REFERENCE_NOT_FOUND';
    end if;

    if selected_reference.profile_id is not null
      and selected_reference.profile_id <> target_profile_id
    then
      raise exception 'REFERENCE_ALREADY_LINKED';
    end if;

    update public.internal_references
    set profile_id = null
    where profile_id = target_profile_id
      and id <> target_reference_id;

    update public.internal_references set profile_id = target_profile_id
      where id = target_reference_id;
  elsif target_role = 'manager' then
    update public.internal_references set profile_id = null where profile_id = target_profile_id;
  end if;
end;
$$;

-- Keep candidate filters on references, display decisions by account.
create or replace function public.event_candidate_contacts_page(
  p_event_id bigint,
  p_search text default '',
  p_status text default 'active',
  p_match text default 'and',
  p_priority text default 'all',
  p_missing text default 'all',
  p_group_ids bigint[] default '{}'::bigint[],
  p_reference_ids bigint[] default '{}'::bigint[],
  p_past_event_ids bigint[] default '{}'::bigint[],
  p_past_response text default 'all',
  p_past_attendance text default 'all',
  p_limit integer default 80,
  p_offset integer default 0
)
returns table(candidate jsonb, total_count bigint)
language sql
stable
as $$
  with normalized as (
    select
      nullif(lower(trim(coalesce(p_search, ''))), '') as search_term,
      case when p_status in ('active', 'standby', 'all') then p_status else 'active' end as status_filter,
      case when p_match = 'or' then 'or' else 'and' end as match_filter,
      case
        when p_priority in ('standard', 'important', 'critical') then p_priority
        else 'all'
      end as priority_filter,
      case when p_missing in ('yes', 'no') then p_missing else 'all' end as missing_filter,
      coalesce(p_group_ids, '{}'::bigint[]) as group_ids,
      coalesce(p_reference_ids, '{}'::bigint[]) as reference_ids,
      coalesce(p_past_event_ids, '{}'::bigint[]) as past_event_ids,
      case
        when p_past_response in ('no_response', 'attending', 'declined', 'maybe') then p_past_response
        else 'all'
      end as past_response,
      case
        when p_past_attendance in ('unknown', 'attended', 'absent') then p_past_attendance
        else 'all'
      end as past_attendance,
      greatest(1, least(coalesce(p_limit, 80), 200)) as page_limit,
      greatest(0, coalesce(p_offset, 0)) as page_offset
  ),
  decorated as (
    select
      c.id,
      c.first_name,
      c.last_name,
      c.institution,
      c.institutional_role,
      c.email,
      c.email_2,
      c.status,
      c.priority,
      coalesce(m.missing_fields, '{}'::text[]) as missing_fields,
      n.*,
      lower(
        coalesce(c.first_name, '') || ' ' ||
        coalesce(c.last_name, '') || ' ' ||
        coalesce(c.institution, '') || ' ' ||
        coalesce(c.institutional_role, '') || ' ' ||
        coalesce(c.email::text, '') || ' ' ||
        coalesce(c.email_2::text, '')
      ) as search_blob
    from public.contacts c
    cross join normalized n
    left join public.contacts_missing_required_data m on m.id = c.id
    where c.deleted_at is null
      and not exists (
        select 1
        from public.event_invitations ei
        where ei.event_id = p_event_id
          and ei.contact_id = c.id
      )
  ),
  evaluated as (
    select
      d.*,
      (
        case when d.search_term is not null then 1 else 0 end +
        case when d.status_filter = 'standby' then 1 else 0 end +
        case when d.priority_filter <> 'all' then 1 else 0 end +
        case when d.missing_filter <> 'all' then 1 else 0 end +
        case when cardinality(d.group_ids) > 0 then 1 else 0 end +
        case when cardinality(d.reference_ids) > 0 then 1 else 0 end +
        case when cardinality(d.past_event_ids) > 0 then 1 else 0 end
      ) as active_criteria,
      (
        case when d.search_term is not null and d.search_blob like '%' || d.search_term || '%' then 1 else 0 end +
        case when d.status_filter = 'standby' and d.status::text = 'standby' then 1 else 0 end +
        case when d.priority_filter <> 'all' and d.priority::text = d.priority_filter then 1 else 0 end +
        case
          when d.missing_filter = 'yes' and cardinality(d.missing_fields) > 0 then 1
          when d.missing_filter = 'no' and cardinality(d.missing_fields) = 0 then 1
          else 0
        end +
        case
          when cardinality(d.group_ids) > 0 and exists (
            select 1
            from public.contact_groups cg
            where cg.contact_id = d.id
              and cg.group_id = any(d.group_ids)
          ) then 1 else 0
        end +
        case
          when cardinality(d.reference_ids) > 0 and exists (
            select 1
            from public.contact_references cr
            where cr.contact_id = d.id
              and cr.reference_id = any(d.reference_ids)
          ) then 1 else 0
        end +
        case
          when cardinality(d.past_event_ids) > 0 and exists (
            select 1
            from public.event_invitations pei
            where pei.contact_id = d.id
              and pei.event_id = any(d.past_event_ids)
              and (d.past_response = 'all' or pei.response_status::text = d.past_response)
              and (d.past_attendance = 'all' or pei.attendance_status::text = d.past_attendance)
          ) then 1 else 0
        end
      ) as matching_criteria
    from decorated d
  ),
  filtered as (
    select *
    from evaluated e
    where
      (e.status_filter <> 'active' or e.status::text = 'active')
      and (
        e.active_criteria = 0
        or (e.match_filter = 'or' and e.matching_criteria > 0)
        or (e.match_filter = 'and' and e.matching_criteria = e.active_criteria)
      )
  ),
  counted as (
    select filtered.*, count(*) over () as total_rows
    from filtered
    order by lower(coalesce(last_name, '') || ' ' || coalesce(first_name, '') || ' ' || coalesce(institution, '')), id
    limit (select page_limit from normalized)
    offset (select page_offset from normalized)
  )
  select
    jsonb_build_object(
      'id', c.id,
      'name', coalesce(nullif(trim(c.first_name || ' ' || c.last_name), ''), nullif(c.institution, ''), 'Contatto senza nome'),
      'detail', array_to_string(array_remove(array[c.institutional_role, c.institution], null), ' · '),
      'email', coalesce(c.email::text, c.email_2::text),
      'status', c.status,
      'priority', c.priority,
      'groups', coalesce((
        select jsonb_agg(g.name order by g.name)
        from public.contact_groups cg
        join public.groups g on g.id = cg.group_id
        where cg.contact_id = c.id
      ), '[]'::jsonb),
      'references', coalesce((
        select jsonb_agg(ir.full_name order by ir.full_name)
        from public.contact_references cr
        join public.internal_references ir on ir.id = cr.reference_id
        where cr.contact_id = c.id
      ), '[]'::jsonb),
      'missingFields', to_jsonb(c.missing_fields),
      'proposalSummary', (
        select nullif(string_agg(a.full_name || ': ' || case ip.status
          when 'approved' then 'approvata' when 'excluded' then 'esclusa' else 'in attesa' end,
          '; ' order by a.full_name), '')
        from public.invitation_proposals ip
        join public.profiles a on a.id = ip.authorizer_profile_id
        where ip.event_id = p_event_id
          and ip.contact_id = c.id
      )
    ) as candidate,
    c.total_rows as total_count
  from counted c;
$$;

notify pgrst, 'reload schema';
commit;
