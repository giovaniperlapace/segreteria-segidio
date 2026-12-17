begin;
set local lock_timeout = '5s';

-- Serialize manager edits and conversion for the same event. Keep the existing
-- proposal assignments and audit trigger, including when reopening a decision.
create function public.revise_event_proposal(p_event bigint, p_contact bigint,
  p_versions jsonb, p_status text, p_parts text[])
returns void language plpgsql security invoker set search_path = '' as $$
declare
  parts jsonb;
  decisions jsonb;
  versions jsonb;
  approved boolean;
begin
  if public.is_manager() is not true then raise exception 'MANAGER_REQUIRED'; end if;
  select e.parts into strict parts from public.events e where e.id=p_event for update;
  select jsonb_object_agg(id,updated_at), bool_and(status='approved') into versions,approved
    from public.invitation_proposals where event_id=p_event and contact_id=p_contact and status <> 'pending';
  if versions is null or versions is distinct from (
    select jsonb_object_agg(key,value::timestamptz) from jsonb_each_text(p_versions)
  ) or exists (
    select from public.event_invitations where event_id=p_event and contact_id=p_contact
  ) then raise exception 'STALE_PROPOSALS'; end if;

  if p_status = 'approved' and approved and parts <> '[]' then
    select jsonb_object_agg(part->>'id', (part->>'id')=any(p_parts)) into decisions
      from jsonb_array_elements(parts) part;
    if coalesce(cardinality(p_parts),0)=0 or exists (
      select from unnest(p_parts) v where v is null or not decisions ? v
    ) then raise exception 'INVALID_PARTS'; end if;
  elsif p_status is null or not (p_status='pending' or (approved and p_status='excluded')) then
    raise exception 'INVALID_DECISION';
  end if;
  perform set_config('app.actor_profile_id',auth.uid()::text,true);
  update public.invitation_proposals set status=p_status::public.invitation_proposal_status,
    part_decisions=decisions, decision_note=null,
    decided_at=case when p_status <> 'pending' then now() end,
    decided_by_profile_id=case when p_status <> 'pending' then auth.uid() end
    where event_id=p_event and contact_id=p_contact and status <> 'pending';
end;
$$;

-- Recompute eligible parts under the same lock, so a concurrent withdrawal
-- cannot slip between reading the approval and creating an invitation.
create function public.convert_event_approvals(p_event bigint, p_contacts bigint[], p_parts text[])
returns integer language plpgsql security invoker set search_path = '' as $$
declare
  parts jsonb;
  eligible integer;
  added integer;
begin
  if public.is_manager() is not true then raise exception 'MANAGER_REQUIRED'; end if;
  select e.parts into strict parts from public.events e where e.id=p_event for update;
  with allowed as (
    select distinct p.contact_id, part->>'id' as part_id, position_in_event
    from public.current_invitation_proposals p
    join public.contacts c on c.id=p.contact_id and c.deleted_at is null
    left join lateral jsonb_array_elements(parts) with ordinality item(part,position_in_event)
      on (part->>'id')=any(p_parts)
      and (p.part_decisions is null or p.part_decisions->(part->>'id')='true')
    where p.event_id=p_event and p.status='approved'
      and (p_contacts is null or p.contact_id=any(p_contacts))
  ), candidates as (
    select contact_id, coalesce(jsonb_agg(jsonb_build_object(
      'id',part_id,'response','no_response') order by position_in_event)
      filter (where part_id is not null),'[]') as responses
    from allowed group by contact_id
  ), valid as (
    select * from candidates where parts='[]' or responses <> '[]'
  ), inserted as (
    insert into public.event_invitations(event_id,contact_id,part_responses,invitation_status,
      response_status,attendance_status,selected_by_profile_id,invitation_status_updated_at,
      invitation_status_updated_by_profile_id,updated_by_profile_id)
    select p_event,contact_id,responses,'selected','no_response','unknown',auth.uid(),now(),auth.uid(),auth.uid()
    from valid on conflict (event_id,contact_id) do nothing returning id
  )
  select (select count(*) from valid),count(*) into eligible,added from inserted;
  if eligible=0 or eligible <> cardinality(p_contacts) then raise exception 'STALE_PROPOSALS'; end if;
  return added;
end;
$$;

-- Reuse audited snapshots, including decisions made before this release.
create function public.event_proposal_history(p_event bigint)
returns table(log_id bigint, contact_id bigint, changed_at timestamptz, actor text,
  by_authorizer boolean, decision text, choices jsonb)
language sql stable security invoker set search_path = '' as $$
  select distinct on (a.occurred_at,p.contact_id,actor.id,a.new_data->>'status',a.new_data->'part_decisions')
    a.id,p.contact_id,a.occurred_at,actor.full_name::text,
    a.new_data->>'decided_by_profile_id'=a.new_data->>'authorizer_profile_id',
    a.new_data->>'status',a.new_data->'part_decisions'
  from public.invitation_proposals p
  join public.audit_logs a on a.table_name='invitation_proposals' and a.record_id=p.id::text
  left join public.profiles actor on actor.id=coalesce((a.new_data->>'decided_by_profile_id')::uuid,a.actor_profile_id)
  where public.is_manager() and p.event_id=p_event and a.action='update'
    and (a.old_data->'status',a.old_data->'part_decisions',a.old_data->'decided_at')
      is distinct from (a.new_data->'status',a.new_data->'part_decisions',a.new_data->'decided_at')
  order by a.occurred_at,p.contact_id,actor.id,a.new_data->>'status',a.new_data->'part_decisions',a.id;
$$;
revoke all on function public.revise_event_proposal(bigint,bigint,jsonb,text,text[]),
  public.convert_event_approvals(bigint,bigint[],text[]),public.event_proposal_history(bigint) from public,anon;
grant execute on function public.revise_event_proposal(bigint,bigint,jsonb,text,text[]),
  public.convert_event_approvals(bigint,bigint[],text[]),public.event_proposal_history(bigint) to authenticated;
notify pgrst,'reload schema';
commit;
