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
do $$
declare
  a uuid := '10000000-0000-0000-0000-000000000002';
  b uuid := '10000000-0000-0000-0000-000000000003';
begin
  assert public.is_manager();
  assert not exists (select from public.internal_references where profile_id in (a,b));
  assert not has_function_privilege('anon','public.my_invitation_proposals()','execute');
  assert public.assign_invitation_proposals(-1,array[-1,-2],array[a,b],'note') = 4;
  assert public.assign_invitation_proposals(-1,array[-1,-2],array[a,b],'duplicate') = 0;
  assert public.assign_invitation_proposals(-2,array[-1],array[a],null) = 1;
  assert not exists(select from public.event_invitations where event_id in (-1,-2));
  assert (select candidate->>'proposalSummary' from public.event_candidate_contacts_page(-1)
    where candidate->>'id' = '-1') like '%Test A%Test B%';
  begin
    perform public.assign_invitation_proposals(-1,array[-3],array[a,'10000000-0000-0000-0000-000000000004'::uuid],null);
    raise exception 'inactive recipient accepted';
  exception when others then if sqlerrm <> 'INVALID_AUTHORIZER' then raise; end if; end;
  begin
    perform public.assign_invitation_proposals(-1,array[-3],array[auth.uid()],null);
    raise exception 'manager recipient accepted';
  exception when others then if sqlerrm <> 'INVALID_AUTHORIZER' then raise; end if; end;
end$$;
set local request.jwt.claims = '{"sub":"10000000-0000-0000-0000-000000000002"}';
do $$
declare
  own bigint;
  other_event bigint;
begin
  assert public.current_internal_reference_id() is null;
  assert (select count(*) from public.my_invitation_proposals()) = 3;
  assert (select count(*) from public.invitation_proposals) = 3;
  assert not exists(select from public.contacts);
  assert not exists(select from public.events);
  assert not exists(select from public.contact_references);
  select id into own from public.invitation_proposals where event_id=-1 and contact_id=-1;
  select id into other_event from public.invitation_proposals where event_id=-2;
  begin
    perform public.assign_invitation_proposals(-1,array[-3],array[auth.uid()],null);
    raise exception 'non-manager created proposal';
  exception when others then if sqlerrm <> 'MANAGER_REQUIRED' then raise; end if; end;
  begin
    update public.invitation_proposals set manager_note='changed',status='approved',decided_by_profile_id=auth.uid(),decided_at=now() where id=own;
    raise exception 'manager note changed';
  exception when others then if sqlerrm <> 'INVALID_AUTHORIZER_UPDATE' then raise; end if; end;
  begin
    perform public.decide_invitation_proposals(-1,array[own,other_event],'approved',null);
    raise exception 'mixed event approved';
  exception when others then if sqlerrm <> 'STALE_PROPOSALS' then raise; end if; end;
  assert public.decide_invitation_proposals(-1,array[own],'approved','yes') = 1;
  assert public.decide_invitation_proposals(-1,array(select id from public.invitation_proposals where event_id=-1 and status='pending'),'excluded','no') = 1;
  assert (select count(*) from public.my_invitation_proposals() where status='pending') = 1;
  begin
    perform public.decide_invitation_proposals(-1,array[own],'excluded',null);
    raise exception 'overwritten';
  exception when others then if sqlerrm <> 'STALE_PROPOSALS' then raise; end if; end;
end$$;
reset role;
select set_config('test.other_id',(select id::text from public.invitation_proposals where event_id=-2),true);
set local role authenticated;
set local request.jwt.claims = '{"sub":"10000000-0000-0000-0000-000000000003"}';
do $$begin
  assert (select count(*) from public.my_invitation_proposals() where status='pending') = 2;
  begin
    perform public.decide_invitation_proposals(-2,array[current_setting('test.other_id')::bigint],'approved',null);
    raise exception 'other authorizer decision';
  exception when others then if sqlerrm <> 'STALE_PROPOSALS' then raise; end if; end;
  assert public.decide_invitation_proposals(-1,array(select id from public.my_invitation_proposals()),'approved',null) = 2;
end$$;
reset role;
update public.profiles set active=false where id='10000000-0000-0000-0000-000000000003';
set local role authenticated;
do $$begin
  assert not exists(select from public.my_invitation_proposals());
  assert not exists(select from public.invitation_proposals);
end$$;
reset role;
do $$begin
  assert (select count(*) from public.invitation_proposals where event_id=-1 and status='approved')=3;
  assert (select count(*) from public.contact_references where contact_id in (-1,-2))=1;
  assert not exists(select from public.event_invitations where event_id=-1);
  assert exists(select from public.audit_logs where table_name='invitation_proposals' and action='update'
    and actor_profile_id='10000000-0000-0000-0000-000000000002');
end$$;
rollback;
