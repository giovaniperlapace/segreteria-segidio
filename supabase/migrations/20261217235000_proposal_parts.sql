begin;
set local lock_timeout = '5s';
alter table public.invitation_proposals add column part_decisions jsonb;

create function public.my_event_proposals(p_event_id bigint)
returns table(id bigint, event_id bigint, event_title text, event_starts_at timestamptz,
  contact_name text, contact_detail text, manager_note text,
  status public.invitation_proposal_status, decision_note text, parts jsonb, part_decisions jsonb)
language sql stable security definer set search_path = '' as $$
  select m.*, e.parts, p.part_decisions
  from public.my_invitation_proposals() m
  join public.events e on e.id = m.event_id
  join public.invitation_proposals p on p.id = m.id
  where m.event_id = p_event_id;
$$;

-- Validate even direct API updates. Managers may override a decision.
create function public.validate_proposal_parts() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  parts jsonb;
begin
  if public.current_profile_role() is distinct from 'reference' then
    if new.status is distinct from old.status then new.part_decisions := null; end if;
    return new;
  end if;
  select e.parts into strict parts from public.events e where e.id = old.event_id for share;
  if parts = '[]' then
    if new.part_decisions is not null then raise exception 'INVALID_PARTS'; end if;
  elsif jsonb_typeof(new.part_decisions) is distinct from 'object'
    or (select count(*) from jsonb_each(new.part_decisions)) <> jsonb_array_length(parts)
    or exists (select from jsonb_array_elements(parts) part
      where jsonb_typeof(new.part_decisions -> (part->>'id')) is distinct from 'boolean')
    or (new.status = 'approved') <> exists (
      select from jsonb_each(new.part_decisions) where value = 'true'::jsonb)
  then raise exception 'STALE_PROPOSALS'; end if;
  return new;
end;
$$;
create trigger invitation_proposals_validate_parts before update on public.invitation_proposals
  for each row execute function public.validate_proposal_parts();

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
    or (to_jsonb(new) - array['part_decisions','status','decision_note','decided_by_profile_id','decided_at'])
       is distinct from (to_jsonb(old) - array['part_decisions','status','decision_note','decided_by_profile_id','decided_at'])
  then
    raise exception 'INVALID_AUTHORIZER_UPDATE';
  end if;
  new.decided_at := now();
  perform set_config('app.actor_profile_id', auth.uid()::text, true);
  return new;
end;
$$;

create function public.review_proposal_parts(p_event_id bigint, p_choices jsonb, p_note text)
returns integer language plpgsql security invoker set search_path = '' as $$
declare
  changed integer;
begin
  if public.current_profile_role() is distinct from 'reference'
    or jsonb_typeof(p_choices) is distinct from 'object' or p_choices = '{}'
  then raise exception 'INVALID_DECISION'; end if;
  update public.invitation_proposals p
    set part_decisions = c.value,
        status = (case when exists (select from jsonb_each(c.value) v where v.value = 'true'::jsonb)
          then 'approved' else 'excluded' end)::public.invitation_proposal_status,
        decision_note = nullif(trim(p_note),''),
        decided_by_profile_id = auth.uid(), decided_at = now()
    from jsonb_each(p_choices) c
    where p.event_id = p_event_id and p.id::text = c.key
      and p.authorizer_profile_id = auth.uid() and p.status = 'pending'
      and exists (select from public.my_invitation_proposals() m where m.id = p.id);
  get diagnostics changed = row_count;
  if changed <> (select count(*) from jsonb_each(p_choices)) then raise exception 'STALE_PROPOSALS'; end if;
  return changed;
end;
$$;
revoke all on function public.my_event_proposals(bigint), public.review_proposal_parts(bigint,jsonb,text),
  public.validate_proposal_parts() from public, anon, authenticated;
grant execute on function public.my_event_proposals(bigint), public.review_proposal_parts(bigint,jsonb,text) to authenticated;
notify pgrst, 'reload schema';
commit;
