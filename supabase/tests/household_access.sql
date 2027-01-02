-- Disposable migrated database only. All fixtures roll back.
\set ON_ERROR_STOP on
begin;
select gen_random_uuid() as owner_id, gen_random_uuid() as guest_id \gset
insert into auth.users(id,email) values (:'owner_id','owner@example.invalid'),(:'guest_id','guest@example.invalid');
select id as kitchen from public.households where created_by=:'owner_id' \gset
set local test.kitchen = :'kitchen';
set local test.owner = :'owner_id';
set local role authenticated;
set local request.jwt.claim.sub = :'owner_id';
insert into public.grocery_items(household_id,id,name) values (:'kitchen','test','Carrots');
select invite_code as expired from public.create_household_invite(:'kitchen') \gset
reset role;
update public.household_invites set expires_at=now()-interval '1 day' where code=:'expired';
set local test.expired = :'expired';
set local role authenticated;
set local request.jwt.claim.sub = :'guest_id';
do $$
begin
  assert not exists(select from public.grocery_items where household_id=current_setting('test.kitchen')::uuid);
  begin
    perform public.join_household_by_code(current_setting('test.expired'));
    raise exception 'Expected expired invite to be refused';
  exception when raise_exception then
    if sqlerrm not like '%invalid or expired%' then raise; end if;
  end;
end $$;
set local request.jwt.claim.sub = :'owner_id';
select invite_code as valid from public.create_household_invite(:'kitchen') \gset
set local request.jwt.claim.sub = :'guest_id';
select public.join_household_by_code(:'valid');
set local test.valid = :'valid';
do $$
begin
  assert not exists(select from public.household_activity
    where household_id=current_setting('test.kitchen')::uuid and entity_type='invite' and entity_id is not null);
  assert exists(select from public.grocery_items where household_id=current_setting('test.kitchen')::uuid);
  assert not exists(select from public.profiles where id=current_setting('test.owner')::uuid);
end $$;
set local request.jwt.claim.sub = :'owner_id';
select public.remove_household_member(:'kitchen',:'guest_id');
set local request.jwt.claim.sub = :'guest_id';
do $$
begin
  assert not exists(select from public.grocery_items where household_id=current_setting('test.kitchen')::uuid);
  update public.grocery_items set checked=true where household_id=current_setting('test.kitchen')::uuid;
  assert not found;
  begin
    perform public.join_household_by_code(current_setting('test.valid'));
    raise exception 'Expected previous invitation to be invalid after member removal';
  exception when raise_exception then
    if sqlerrm not like '%invalid or expired%' then raise; end if;
  end;
end $$;
rollback;
