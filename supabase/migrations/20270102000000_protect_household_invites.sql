-- Keep invitation credentials out of member-readable activity.
create or replace function public.create_household_invite(target_household_id uuid)
returns table (invite_code text, expires_at timestamptz)
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  generated_code text;
begin
  if not exists (
    select 1 from public.household_members
    where household_id = target_household_id and user_id = auth.uid() and role = 'owner'
  ) then
    raise exception 'Only the kitchen owner can create invite codes.';
  end if;
  perform 1 from public.households where id = target_household_id for update;
  update public.household_invites set active = false
  where household_id = target_household_id and active = true;
  loop
    generated_code := upper(encode(extensions.gen_random_bytes(5), 'hex'));
    exit when not exists (select 1 from public.household_invites where code = generated_code);
  end loop;
  perform public.log_household_activity(target_household_id, 'created', 'invite', null, 'Created a kitchen invite', '{}'::jsonb);
  return query
    insert into public.household_invites (household_id, code, created_by)
    values (target_household_id, generated_code, auth.uid())
    returning household_invites.code, household_invites.expires_at;
end;
$$;

create or replace function public.remove_household_member(target_household_id uuid, target_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  member_name text;
  member_role text;
begin
  if not exists (select 1 from public.household_members where household_id = target_household_id and user_id = auth.uid() and role = 'owner') then
    raise exception 'Only a kitchen owner can remove members.';
  end if;
  if target_user_id = auth.uid() then raise exception 'Switch ownership before removing yourself.'; end if;
  select membership.role, coalesce(profile.display_name, 'Kitchen member') into member_role, member_name
  from public.household_members membership join public.profiles profile on profile.id = membership.user_id
  where membership.household_id = target_household_id and membership.user_id = target_user_id;
  if member_role is null then raise exception 'That person is not a member of this kitchen.'; end if;
  if member_role = 'owner' then raise exception 'Change this owner to a member before removing them.'; end if;
  perform 1 from public.households where id = target_household_id for update;
  -- Invalidate outstanding invitations in the same transaction as removal.
  update public.household_invites set active = false
  where household_id = target_household_id and active;
  delete from public.household_members where household_id = target_household_id and user_id = target_user_id;
  update public.profiles profile
  set active_household_id = (
    select membership.household_id from public.household_members membership
    where membership.user_id = target_user_id order by membership.joined_at limit 1
  )
  where profile.id = target_user_id and profile.active_household_id = target_household_id;
  perform public.log_household_activity(target_household_id, 'removed', 'member', target_user_id::text, member_name || ' was removed from the kitchen', '{}'::jsonb);
end;
$$;

-- Retire codes that were previously recorded before redacting those records.
update public.household_invites as i set active = false
where i.active and exists (
  select 1 from public.household_activity a
  where a.household_id = i.household_id and a.entity_type = 'invite' and a.entity_id = i.code
);
update public.household_activity set entity_id = null
where entity_type = 'invite' and entity_id is not null;

-- Hosted defaults can grant execute directly to the API roles.
revoke execute on function public.log_household_activity(uuid,text,text,text,text,jsonb)
  from public, anon, authenticated;
revoke execute on function
  public.create_household_invite(uuid), public.get_active_household_invite(uuid),
  public.revoke_household_invite(uuid), public.join_household_by_code(text),
  public.remove_household_member(uuid,uuid), public.set_household_member_role(uuid,uuid,text),
  public.list_household_activity(uuid,integer), public.list_household_members(uuid)
  from public, anon;
grant execute on function
  public.create_household_invite(uuid), public.get_active_household_invite(uuid),
  public.revoke_household_invite(uuid), public.join_household_by_code(text),
  public.remove_household_member(uuid,uuid), public.set_household_member_role(uuid,uuid,text),
  public.list_household_activity(uuid,integer), public.list_household_members(uuid)
  to authenticated;
revoke all on table public.household_invites from public, anon, authenticated;
