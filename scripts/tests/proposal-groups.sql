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
insert into public.groups(id,name) overriding system value values (-1,'B'),(-2,'A'),(-3,'Private');
insert into public.contact_groups(contact_id,group_id) values (-1,-1),(-1,-2),(-3,-3);
set local role authenticated;
set local request.jwt.claims = '{"sub":"10000000-0000-0000-0000-000000000001"}';
update public.events set parts='[{"id":"a","title":"A"},{"id":"b","title":"B"}]' where id=-1;
select public.assign_invitation_proposals(-1,array[-1,-2],array['10000000-0000-0000-0000-000000000002'::uuid],null);
set local request.jwt.claims = '{"sub":"10000000-0000-0000-0000-000000000002"}';
do $$begin
assert (select count(*) from public.my_event_proposals_with_groups(-1))=2;
assert exists(select from public.my_event_proposals_with_groups(-1) where group_names=array['A','B']);
assert exists(select from public.my_event_proposals_with_groups(-1) where group_names='{}');
assert not has_function_privilege('anon','public.my_event_proposals_with_groups(bigint)','execute');
end;$$;
set local request.jwt.claims = '{"sub":"10000000-0000-0000-0000-000000000003"}';
do $$begin assert not exists(select from public.my_event_proposals_with_groups(-1)); end;$$;
rollback;
