begin;
set local lock_timeout = '5s';

create function public.my_proposal_edit_fields(p_event_id bigint, p_proposal_id bigint)
returns table(honorific_title text, first_name text, last_name text,
  institutional_role text, institution text, email text, email_2 text,
  phone text, mobile_phone text, city text, country text)
language sql stable security definer set search_path = '' as $$
  select c.honorific_title, c.first_name, c.last_name, c.institutional_role, c.institution,
    c.email::text, c.email_2::text, c.phone, c.mobile_phone,
    coalesce(nullif(c.office_city,''), c.city), coalesce(nullif(c.office_country,''), c.country)
  from public.invitation_proposals p
  join public.contacts c on c.id = p.contact_id and c.deleted_at is null
  where p.id = p_proposal_id and p.event_id = p_event_id
    and p.authorizer_profile_id = (select auth.uid())
    and (select public.current_profile_role()) = 'reference';
$$;
revoke all on function public.my_proposal_edit_fields(bigint,bigint) from public, anon;
grant execute on function public.my_proposal_edit_fields(bigint,bigint) to authenticated;

create or replace function public.edit_my_proposal_contact(
  p_event_id bigint, p_proposal_id bigint, p_original jsonb, p_values jsonb
) returns void language plpgsql security definer set search_path = '' as $$
declare
  target bigint;
  original jsonb;
  v record;
begin
  if public.current_profile_role() is distinct from 'reference' then
    raise exception 'CONTACT_UNAVAILABLE';
  end if;
  select c.id into target from public.invitation_proposals p
    join public.contacts c on c.id = p.contact_id and c.deleted_at is null
    where p.event_id = p_event_id and p.id = p_proposal_id
      and p.authorizer_profile_id = auth.uid()
    for share of p for update of c;
  if target is null then raise exception 'CONTACT_UNAVAILABLE'; end if;

  select to_jsonb(card) into original from public.my_proposal_edit_fields(p_event_id,p_proposal_id) card;
  if original is null or original is distinct from p_original then raise exception 'CONTACT_CHANGED'; end if;
  if jsonb_typeof(p_values) is distinct from 'object'
    or not (p_values ?& array(select jsonb_object_keys(original)))
    or exists (select from jsonb_each(p_values) x where not (original ? x.key)
      or jsonb_typeof(x.value) not in ('string','null'))
  then raise exception 'INVALID_CONTACT'; end if;

  select * into v from jsonb_to_record(p_values) as x(honorific_title text, first_name text,
    last_name text, institutional_role text, institution text, email_2 text,
    email text, phone text, mobile_phone text, city text, country text);
  if coalesce(trim(v.first_name),'') = '' and coalesce(trim(v.last_name),'') = ''
    and coalesce(trim(v.institution),'') = '' then raise exception 'CONTACT_NAME_REQUIRED'; end if;
  if v.email is distinct from (original->>'email') and v.email is not null
     and v.email !~ '^[^[:space:]@]+@[^[:space:]@]+$' then raise exception 'INVALID_EMAIL'; end if;
  if v.email_2 is distinct from (original->>'email_2') and v.email_2 is not null
     and v.email_2 !~ '^[^[:space:]@]+@[^[:space:]@]+$' then raise exception 'INVALID_EMAIL'; end if;
  if original = p_values then return; end if;
  perform set_config('app.actor_profile_id', auth.uid()::text, true);
  update public.contacts set
    honorific_title = v.honorific_title, first_name = coalesce(v.first_name,''),
    last_name = coalesce(v.last_name,''), institutional_role = v.institutional_role,
    institution = v.institution, email_2 = v.email_2, email = v.email,
    phone = v.phone, mobile_phone = v.mobile_phone,
    -- Match the office-first fallback of the read-only card.
    office_city = case when nullif(office_city,'') is not null then v.city else office_city end,
    city = case when nullif(office_city,'') is null then v.city else city end,
    office_country = case when nullif(office_country,'') is not null then v.country else office_country end,
    country = case when nullif(office_country,'') is null then v.country else country end,
    updated_by_profile_id = auth.uid()
  where id = target;
end;
$$;
revoke all on function public.edit_my_proposal_contact(bigint,bigint,jsonb,jsonb) from public, anon;
grant execute on function public.edit_my_proposal_contact(bigint,bigint,jsonb,jsonb) to authenticated;
notify pgrst, 'reload schema';
commit;
