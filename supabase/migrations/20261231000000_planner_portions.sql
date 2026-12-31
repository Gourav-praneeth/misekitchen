begin;
alter table public.meal_plan_entries add column leftover boolean not null default false;
-- Only true is encoded in slot versions so existing clients can still save ordinary meals.
create or replace function public.save_meal_workspace(kitchen uuid, changes jsonb)
returns void language plpgsql set search_path=public,pg_temp as $$
declare
  r jsonb;
  prior jsonb;
  event jsonb;
  slot public.meal_plan_entries;
  actual jsonb;
begin
  if not public.is_household_member(kitchen) then raise exception 'Membership required'; end if;
  perform pg_advisory_xact_lock(hashtextextended(kitchen::text,0));
  -- Check both ends before writing any rows. A missing source is only
  -- an idempotent move retry if this destination already exists. The slot
  -- version checks below still verify the destination's contents.
  if exists (
    select 1
    from jsonb_array_elements(changes->'slots') src
    join jsonb_array_elements(changes->'slots') dst
      on dst->'after'->>'occurrence' = coalesce(src->'before'->>'occurrence', 'legacy:' || (src->>'id'))
    where src->'before' <> 'null'::jsonb and src->'after' = 'null'::jsonb
      and not exists (select 1 from meal_plan_entries e
        where e.household_id=kitchen and e.id in (src->>'id', dst->>'id'))
  ) then
    raise exception 'Meal changed on another device. Refresh before moving it.';
  end if;
  -- Compare only touched templates. Matching final state means a retry.
  for r in select value from jsonb_array_elements(changes->'priorTemplates') loop
    select jsonb_build_object('id',t.id,'name',t.name,'entries',t.entries)
      into actual from meal_plan_templates t
      where t.household_id=kitchen and t.id=r->>'id' for update;
    if actual is distinct from r and actual is distinct from (
      select value from jsonb_array_elements(changes->'templates') where value->>'id'=r->>'id'
    ) then
      raise exception 'Meal changed on another device. Refresh before editing the template.';
    end if;
  end loop;
  for r in select value from jsonb_array_elements(changes->'recipes') loop
    insert into household_recipes(household_id,id,name,description,time_minutes,servings,protein_grams,accent,emoji,ingredients,instructions,recipe_source,external_id,source_url,image_url,last_used)
    values(kitchen,r->>'id',r->>'name',r->>'description',(r->>'time')::int,(r->>'servings')::int,(r->>'protein')::numeric,
      r->>'accent',r->>'emoji',r->'ingredients',coalesce(r->'instructions','[]'),case when r->>'source'='spoonacular' then 'spoonacular' else 'user' end,
      (r->>'externalId')::int,r->>'sourceUrl',r->>'imageUrl',(r->>'lastUsed')::timestamptz)
    on conflict(household_id,id) do update set name=excluded.name,description=excluded.description,time_minutes=excluded.time_minutes,
      servings=excluded.servings,protein_grams=excluded.protein_grams,accent=excluded.accent,emoji=excluded.emoji,
      ingredients=excluded.ingredients,instructions=excluded.instructions,recipe_source=excluded.recipe_source,
      external_id=excluded.external_id,source_url=excluded.source_url,image_url=excluded.image_url,last_used=excluded.last_used;
  end loop;
  for r in select value from jsonb_array_elements(changes->'templates') loop
    insert into meal_plan_templates(household_id,id,name,entries) values(kitchen,r->>'id',r->>'name',r->'entries')
    on conflict(household_id,id) do update set name=excluded.name, entries=excluded.entries;
  end loop;
  for r in select value from jsonb_array_elements(changes->'slots') loop
    prior:=r->'before';
    select * into slot from meal_plan_entries where household_id=kitchen and id=r->>'id' for update;
    actual:=case when found then jsonb_build_object('recipeId',slot.recipe_id,'servings',slot.servings,
      'occurrence',slot.occurrence,'status',slot.meal_status,'completedAt',slot.completion->>'cookedAt')
      || case when slot.leftover then '{"leftover":true}'::jsonb else '{}'::jsonb end else 'null'::jsonb end;
    if actual=r->'after' then continue; end if;
    if actual is distinct from prior then raise exception 'Meal changed on another device. Refresh before replacing it.'; end if;
    if r->'after'='null'::jsonb then
      delete from meal_plan_entries where household_id=kitchen and id=r->>'id';
      continue;
    end if;
    event:=r->'completion';
    if slot.meal_status='cooked' and slot.occurrence=r->'after'->>'occurrence' and r->'after'->>'status'<>'cooked' then
      delete from cooking_history where household_id=kitchen and id='meal-'||slot.occurrence;
    end if;
    if not coalesce((r->'after'->>'leftover')::boolean,false) and r->'after'->>'status'='cooked' and (slot.meal_status is distinct from 'cooked' or slot.occurrence is distinct from r->'after'->>'occurrence') then
      if event is null or event->>'id' is distinct from 'meal-'||(r->'after'->>'occurrence') then raise exception 'Missing completion'; end if;
      insert into cooking_history(household_id,id,recipe_id,recipe_name,recipe_emoji,servings,time_minutes,cooked_at,cooked_by_user_id,cooked_by_name)
      values(kitchen,event->>'id',r->'after'->>'recipeId',event->>'recipeName',event->>'recipeEmoji',(event->>'servings')::int,
        (event->>'timeMinutes')::int,(event->>'cookedAt')::timestamptz,auth.uid(),event->>'cookedByName')
      on conflict (household_id,id) do nothing;
    end if;
    insert into meal_plan_entries(household_id,id,plan_date,meal_slot,recipe_id,servings,occurrence,meal_status,completion,leftover)
    values(kitchen,r->>'id',(r->>'date')::date,r->>'mealSlot',r->'after'->>'recipeId',(r->'after'->>'servings')::int,
      r->'after'->>'occurrence',r->'after'->>'status',event,coalesce((r->'after'->>'leftover')::boolean,false))
    on conflict(household_id,id) do update set recipe_id=excluded.recipe_id,servings=excluded.servings,
      occurrence=excluded.occurrence,meal_status=excluded.meal_status,completion=excluded.completion,leftover=excluded.leftover;
  end loop;
  delete from household_recipes where household_id=kitchen and id in (select jsonb_array_elements_text(changes->'removedRecipes'));
  delete from meal_plan_templates where household_id=kitchen and id in (select jsonb_array_elements_text(changes->'removedTemplates'));
end $$;
commit;
