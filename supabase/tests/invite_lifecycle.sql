-- Run as the database administrator. Fixtures exist only in a rolled-back
-- subtransaction. Only synthetic identities and their own kitchens are used.
do $test$
declare
  owner_id uuid := gen_random_uuid();
  guest_id uuid := gen_random_uuid();
  kitchen uuid;
  personal uuid;
  token text;
begin
  if has_function_privilege('anon','public.join_household_by_code(text)','execute')
    or has_function_privilege('authenticated','public.log_household_activity(uuid,text,text,text,text,jsonb)','execute')
    or has_table_privilege('authenticated','public.household_invites','select')
    then raise exception 'Invitation permissions not applied'; end if;
  begin
    insert into auth.users(id,email,raw_user_meta_data)
      values (owner_id,owner_id::text||'@example.invalid','{}'),(guest_id,guest_id::text||'@example.invalid','{}');
    select id into strict kitchen from public.households where created_by=owner_id;
    select id into strict personal from public.households where created_by=guest_id;
    set local role authenticated;
    perform set_config('request.jwt.claim.sub',owner_id::text,true);
    insert into public.grocery_items(household_id,id,name) values(kitchen,'test','Lime');
    select invite_code into strict token from public.create_household_invite(kitchen);
    if not exists(select 1 from public.get_active_household_invite(kitchen) where invite_code=token)
      then raise exception 'New invite not visible to owner'; end if;
    reset role;
    update public.household_invites set expires_at=now()-interval '1 second' where household_id=kitchen and code=token;
    set local role authenticated;
    if exists(select 1 from public.get_active_household_invite(kitchen))
      then raise exception 'Expired code still displayed'; end if;
    perform set_config('request.jwt.claim.sub',guest_id::text,true);
    begin
      perform public.join_household_by_code(token);
      raise exception 'Expired invite accepted';
    exception when raise_exception then
      if sqlerrm not like '%invalid or expired%' then raise; end if;
    end;
    perform set_config('request.jwt.claim.sub',owner_id::text,true);
    select invite_code into strict token from public.create_household_invite(kitchen);
    perform set_config('request.jwt.claim.sub',guest_id::text,true);
    perform public.join_household_by_code(token);
    if not exists(select 1 from public.grocery_items where household_id=kitchen)
      then raise exception 'Joined member missing access'; end if;
    if exists(select 1 from public.household_activity where household_id=kitchen and entity_type='invite' and entity_id is not null)
      then raise exception 'Invite identifier visible'; end if;
    perform set_config('request.jwt.claim.sub',owner_id::text,true);
    perform public.remove_household_member(kitchen,guest_id);
    if exists(select 1 from public.get_active_household_invite(kitchen))
      then raise exception 'Removal did not retire code'; end if;
    perform set_config('request.jwt.claim.sub',guest_id::text,true);
    if public.is_household_member(kitchen) or public.get_active_household_id() is distinct from personal
      or exists(select 1 from public.grocery_items where household_id=kitchen)
      then raise exception 'Member access or personal fallback incorrect'; end if;
    update public.grocery_items set checked=true where household_id=kitchen;
    if found then raise exception 'Former member still has write access'; end if;
    begin
      perform public.join_household_by_code(token);
      raise exception 'Previous code accepted after removal';
    exception when raise_exception then
      if sqlerrm not like '%invalid or expired%' then raise; end if;
    end;
    reset role;
    raise exception using errcode='ZM001', message='Rollback synthetic records';
  exception when sqlstate 'ZM001' then null;
  end;
  if exists(select from auth.users where id in (owner_id,guest_id))
    or exists(select from public.households where id in (kitchen,personal))
    then raise exception 'Fixture rollback failed'; end if;
end $test$;
select 'passed' as invite_lifecycle_and_rollback;
