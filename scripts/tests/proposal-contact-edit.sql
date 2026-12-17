-- Only in an isolated database with the application schema. No email or Auth requests.
\set ON_ERROR_STOP on
begin;
insert into auth.users(id) select ('10000000-0000-0000-0000-00000000000'||n)::uuid from generate_series(1,4) n;
insert into public.profiles(id,first_name,last_name,email,role,active)
  values ('10000000-0000-0000-0000-000000000001','Test','Manager','manager@example.test','manager',true),
         ('10000000-0000-0000-0000-000000000002','Test','A','a@example.test','reference',true),
         ('10000000-0000-0000-0000-000000000004','Test','Off','off@example.test','reference',false);
select public.admin_manage_profile('10000000-0000-0000-0000-000000000001',
  '10000000-0000-0000-0000-000000000003','b@example.test','Test','B','reference',true);
insert into public.events(id,title,starts_at) overriding system value values (-1,'Event A',now()),(-2,'Event B',now());
insert into public.contacts(id,first_name,last_name) overriding system value
  values (-1,'First','Contact'),(-2,'Second','Contact'),(-3,'Private','Person');
insert into public.internal_references(id,first_name,full_name) overriding system value values (-1,'Other','Other');
insert into public.contact_references(contact_id,reference_id) values (-1,-1);
set local role authenticated;
set local request.jwt.claims = '{"sub":"10000000-0000-0000-0000-000000000001"}';
update public.contacts set notes='private', website='https://example.test', office_name='Office', office_city='Rome', city='Other' where id=-1;
select public.assign_invitation_proposals(-1,array[-1],array['10000000-0000-0000-0000-000000000002'::uuid],null);
set local request.jwt.claims = '{"sub":"10000000-0000-0000-0000-000000000002"}';
do $$
declare i bigint; orig jsonb; edited jsonb;
begin
  assert not has_function_privilege('anon','public.edit_my_proposal_contact(bigint,bigint,jsonb,jsonb)','execute');
  select id into strict i from public.my_event_proposals(-1);
  select to_jsonb(c) into strict orig from public.my_proposal_edit_fields(-1,i) c;
  edited := orig || '{"first_name":"Updated","city":"Milan","email":"a@example.test","email_2":"b@example.test","mobile_phone":"+39000"}';
  begin
    perform public.edit_my_proposal_contact(-1,i,orig,edited || '{"notes":"x"}');
    raise exception 'private field accepted';
  exception when others then if sqlerrm <> 'INVALID_CONTACT' then raise; end if; end;
  perform public.edit_my_proposal_contact(-1,i,orig,edited);
  assert (select to_jsonb(c) from public.my_proposal_edit_fields(-1,i) c) = edited;
  begin
    perform public.edit_my_proposal_contact(-1,i,orig,orig);
    raise exception 'stale edit accepted';
  exception when others then if sqlerrm <> 'CONTACT_CHANGED' then raise; end if; end;
  perform set_config('request.jwt.claims','{"sub":"10000000-0000-0000-0000-000000000003"}',true);
  begin
    perform public.edit_my_proposal_contact(-1,i,edited,orig);
    raise exception 'wrong owner accepted';
  exception when others then if sqlerrm <> 'CONTACT_UNAVAILABLE' then raise; end if; end;
end; $$;
reset role;
do $$begin
  assert exists(select from contacts where id=-1 and notes='private' and website='https://example.test' and office_name='Office' and city='Other' and office_city='Milan');
  assert exists(select from contact_versions where contact_id=-1 and changed_by_profile_id='10000000-0000-0000-0000-000000000002');
  assert exists(select from invitation_proposals where contact_id=-1 and status='pending');
end;$$;
rollback;
