begin;
-- Keep the existing assignment and role checks. Expose only group names.
create function public.my_event_proposals_with_groups(p_event_id bigint)
returns table(id bigint, event_id bigint, event_title text, event_starts_at timestamptz,
  contact_name text, contact_detail text, manager_note text,
  status public.invitation_proposal_status, decision_note text, parts jsonb,
  part_decisions jsonb, group_names text[])
language sql stable security definer set search_path = '' as $$
  select m.*, array(
    select distinct g.name::text from public.contact_groups cg
    join public.groups g on g.id = cg.group_id
    where cg.contact_id = p.contact_id
    order by 1
  )
  from public.my_event_proposals(p_event_id) m
  join public.invitation_proposals p on p.id = m.id;
$$;
revoke all on function public.my_event_proposals_with_groups(bigint) from public, anon;
grant execute on function public.my_event_proposals_with_groups(bigint) to authenticated;
notify pgrst, 'reload schema';
commit;
