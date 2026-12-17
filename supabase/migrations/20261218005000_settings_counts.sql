begin;
set local lock_timeout = '5s';

-- Check the active manager once, avoiding per-contact RLS calls during aggregation.
-- Keep the same scope as Settings, including standby and soft-deleted records.
create function public.manager_settings() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if public.is_manager() is not true then
    raise exception 'Manager required' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'languages', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', l.id, 'name', l.name, 'active', l.active,
        'sort_order', l.sort_order, 'contact_count', coalesce(c.total, 0)
      ) order by l.active desc, l.sort_order, l.name), '[]'::jsonb)
      from public.contact_languages l
      left join (
        select lower(regexp_replace(spoken_language, '^[[:space:]]+|[[:space:]]+$', '', 'g')) as lang,
               count(*) as total
        from public.contacts
        group by 1
      ) c on c.lang = lower(l.name) and c.lang <> ''
    ),
    'groups', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', g.id, 'name', g.name, 'active', g.active,
        'description', g.description, 'contact_count', coalesce(c.total, 0)
      ) order by g.active desc, g.name), '[]'::jsonb)
      from public.groups g
      left join (
        select group_id, count(*) as total from public.contact_groups group by group_id
      ) c on c.group_id = g.id
    )
  );
end;
$$;

revoke all on function public.manager_settings() from public, anon, authenticated;
grant execute on function public.manager_settings() to authenticated;
notify pgrst, 'reload schema';
commit;
