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
update public.events set parts='[{"id":"a","title":"A"},{"id":"b","title":"B"}]' where id=-1;
select public.assign_invitation_proposals(-1,array[-1,-2],array['10000000-0000-0000-0000-000000000002'::uuid],null);
select public.assign_invitation_proposals(-1,array[-1,-2,-3],array['10000000-0000-0000-0000-000000000003'::uuid],null);
set local request.jwt.claims = '{"sub":"10000000-0000-0000-0000-000000000003"}';
select set_config('test.shared',(select id::text from public.invitation_proposals where contact_id=-1),true);
set local request.jwt.claims = '{"sub":"10000000-0000-0000-0000-000000000002"}';
do $$
declare i bigint; j bigint;
begin
 select max(id),min(id) into i,j from public.my_event_proposals(-1);
 assert i > j;
 begin
 perform public.review_proposal_parts(-1,jsonb_build_object(i,jsonb_build_object('a',true)),null);
 raise exception 'incomplete accepted';
 exception when others then if sqlerrm <> 'STALE_PROPOSALS' then raise; end if; end;
 assert public.review_proposal_parts(-1,jsonb_build_object(i,jsonb_build_object('a',true,'b',false),j,jsonb_build_object('a',false,'b',false)),null)=2;
 assert exists(select from public.my_event_proposals(-1) where id=i and status='approved' and part_decisions='{"a":true,"b":false}');
 assert exists(select from public.my_event_proposals(-1) where id=j and status='excluded');
end; $$;
set local request.jwt.claims = '{"sub":"10000000-0000-0000-0000-000000000003"}';
do $$
declare remaining bigint;
begin
  assert (select pending_count=1 and approved_count=0 and excluded_count=0 from public.my_proposal_events() where event_id=-1);
  select id into strict remaining from public.my_event_proposals_with_groups(-1);
  begin
    perform public.review_proposal_parts(-1,jsonb_build_object(
      current_setting('test.shared'),jsonb_build_object('a',false,'b',true),
      remaining,jsonb_build_object('a',true,'b',false)),null);
    raise exception 'stale selection accepted';
  exception when others then if sqlerrm <> 'STALE_PROPOSALS' then raise; end if; end;
  assert (select status='pending' from public.my_event_proposals(-1) where id=remaining);
  assert public.review_proposal_parts(-1,jsonb_build_object(remaining,jsonb_build_object('a',true,'b',true)),null)=1;
end;$$;
set local request.jwt.claims = '{"sub":"10000000-0000-0000-0000-000000000001"}';
do $$begin
  assert public.assign_invitation_proposals(-1,array[-3],array['10000000-0000-0000-0000-000000000002'::uuid],null)=0;
  assert (select count(*) from public.current_invitation_proposals where event_id=-1)=3;
  assert not exists(select from public.event_candidate_contacts_page(-1) where candidate->>'proposalSummary' like '%in attesa%');
end;$$;
do $$
declare v jsonb;
begin
 select jsonb_object_agg(id,updated_at) into v from public.current_invitation_proposals where event_id=-1 and contact_id=-1;
 assert (select count(*)=1 from public.event_proposal_history(-1) where contact_id=-1 and by_authorizer);
 begin
 perform public.revise_event_proposal(-1,-1,v,'approved',array['x']);
 raise exception 'invalid part accepted';
 exception when others then if sqlerrm <> 'INVALID_PARTS' then raise; end if; end;
 perform public.revise_event_proposal(-1,-1,v,'approved',array['a','b']);
 assert (select part_decisions='{"a":true,"b":true}' from public.current_invitation_proposals where contact_id=-1);
 assert (select count(*)=2 from public.event_proposal_history(-1) where contact_id=-1);
 select jsonb_object_agg(id,updated_at) into v from public.current_invitation_proposals where event_id=-1 and contact_id=-1;
 perform public.revise_event_proposal(-1,-1,v,'approved',array['b']);
 assert (select count(*)=3 from public.event_proposal_history(-1) where contact_id=-1);
 assert (select count(*)=2 from public.event_proposal_history(-1) where contact_id=-1 and actor='Test Manager');
 select jsonb_object_agg(id,updated_at) into v from public.current_invitation_proposals where event_id=-1 and contact_id=-1;
 perform public.revise_event_proposal(-1,-1,v,'excluded','{}');
 begin
 perform public.convert_event_approvals(-1,array[-1,-3],array['a','b']);
 raise exception 'excluded contact converted';
 exception when others then if sqlerrm <> 'STALE_PROPOSALS' then raise; end if; end;
 assert not exists (select from public.event_invitations where event_id=-1);
 select jsonb_object_agg(id,updated_at) into v from public.current_invitation_proposals where event_id=-1 and contact_id=-1;
 perform public.revise_event_proposal(-1,-1,v,'pending','{}');
 assert (select count(*)=2 from public.current_invitation_proposals where contact_id=-1 and status='pending');
 assert (select count(*)=5 from public.event_proposal_history(-1) where contact_id=-1);
 assert public.convert_event_approvals(-1,array[-3],array['b'])=1;
 assert public.convert_event_approvals(-1,null,array['a','b'])=0;
 assert (select part_responses='[{"id":"b","response":"no_response"}]' from public.event_invitations where event_id=-1);
 select jsonb_object_agg(id,updated_at) into v from public.current_invitation_proposals where event_id=-1 and contact_id=-3;
 begin
 perform public.revise_event_proposal(-1,-3,v,'pending','{}');
 raise exception 'converted contact reopened';
 exception when others then if sqlerrm <> 'STALE_PROPOSALS' then raise; end if; end;
end;$$;
set local request.jwt.claims = '{"sub":"10000000-0000-0000-0000-000000000003"}';
do $$begin
 assert not exists(select from public.event_proposal_history(-1));
 assert exists(select from public.my_event_proposals(-1) where status='pending');
 begin
 perform public.revise_event_proposal(-1,-1,'{}','pending','{}');
 raise exception 'authorizer edited';
 exception when others then if sqlerrm <> 'MANAGER_REQUIRED' then raise; end if; end;
end;$$;
set local request.jwt.claims = '{"sub":"10000000-0000-0000-0000-000000000001"}';
select public.assign_invitation_proposals(-2,array[-1,-2],array['10000000-0000-0000-0000-000000000002'::uuid],null);
set local request.jwt.claims = '{"sub":"10000000-0000-0000-0000-000000000002"}';
select public.decide_invitation_proposals(-2,array(select id from public.my_event_proposals(-2)),'approved',null);
set local request.jwt.claims = '{"sub":"10000000-0000-0000-0000-000000000001"}';
do $$
declare v jsonb;
begin
 select jsonb_object_agg(id,updated_at) into v from public.current_invitation_proposals where event_id=-2 and contact_id=-1;
 perform public.revise_event_proposal(-2,-1,v,'pending','{}');
 assert public.convert_event_approvals(-2,null,'{}')=1;
 assert (select contact_id=-2 and invitation_status='selected' and part_responses='[]' from public.event_invitations where event_id=-2);
end;$$;
rollback;
