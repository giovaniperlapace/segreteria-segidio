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
 select min(id),max(id) into i,j from public.my_event_proposals(-1);
 assert i < j;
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
rollback;
