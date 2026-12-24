create table public.recipe_favorites (
  user_id uuid references auth.users on delete cascade,
  household_id uuid references public.households on delete cascade,
  recipe_id text,
  primary key(user_id,household_id,recipe_id)
);
alter table public.recipe_favorites enable row level security;
grant select,insert,update,delete on public.recipe_favorites to authenticated;
create policy own_favorites on public.recipe_favorites for all to authenticated
  using (user_id=auth.uid() and public.is_household_member(household_id))
  with check (user_id=auth.uid() and public.is_household_member(household_id));

alter table public.household_recipes add column last_used timestamptz;

alter table public.meal_plan_entries
  add column occurrence text,
  add column meal_status text not null default 'pending' check(meal_status in ('pending','cooking','cooked','skipped')),
  add column completion jsonb;

-- Apply the recipe, its converted slots and template references in one transaction.
-- Existing household policies remain in force. Reject changes to a stale slot.
create function public.save_meal_workspace(kitchen uuid, changes jsonb)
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
      'occurrence',slot.occurrence,'status',slot.meal_status,'completedAt',slot.completion->>'cookedAt') else 'null'::jsonb end;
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
    if r->'after'->>'status'='cooked' and (slot.meal_status is distinct from 'cooked' or slot.occurrence is distinct from r->'after'->>'occurrence') then
      if event is null or event->>'id' is distinct from 'meal-'||(r->'after'->>'occurrence') then raise exception 'Missing completion'; end if;
      insert into cooking_history(household_id,id,recipe_id,recipe_name,recipe_emoji,servings,time_minutes,cooked_at,cooked_by_user_id,cooked_by_name)
      values(kitchen,event->>'id',r->'after'->>'recipeId',event->>'recipeName',event->>'recipeEmoji',(event->>'servings')::int,
        (event->>'timeMinutes')::int,(event->>'cookedAt')::timestamptz,auth.uid(),event->>'cookedByName')
      on conflict (household_id,id) do nothing;
    end if;
    insert into meal_plan_entries(household_id,id,plan_date,meal_slot,recipe_id,servings,occurrence,meal_status,completion)
    values(kitchen,r->>'id',(r->>'date')::date,r->>'mealSlot',r->'after'->>'recipeId',(r->'after'->>'servings')::int,
      r->'after'->>'occurrence',r->'after'->>'status',event)
    on conflict(household_id,id) do update set recipe_id=excluded.recipe_id,servings=excluded.servings,
      occurrence=excluded.occurrence,meal_status=excluded.meal_status,completion=excluded.completion;
  end loop;
  delete from household_recipes where household_id=kitchen and id in (select jsonb_array_elements_text(changes->'removedRecipes'));
  delete from meal_plan_templates where household_id=kitchen and id in (select jsonb_array_elements_text(changes->'removedTemplates'));
end $$;
revoke all on function public.save_meal_workspace(uuid,jsonb) from public;
grant execute on function public.save_meal_workspace(uuid,jsonb) to authenticated;

create table public.dish_reviewers(user_id uuid primary key references auth.users on delete cascade);
create table public.dish_labels(label text primary key, total bigint not null default 1);
create table public.dish_requests(
  label text primary key, requests bigint not null, draft text,
  state text not null default 'requested' check(state in ('requested','draft','approved','rejected')),
  updated_at timestamptz not null default clock_timestamp()
);
create table public.dish_art(label text primary key, svg text not null);
create table public.dish_reviews(label text, decision text, reviewer uuid, reviewed_at timestamptz default now());
alter table public.dish_reviewers enable row level security;
alter table public.dish_labels enable row level security;
alter table public.dish_requests enable row level security;
alter table public.dish_art enable row level security;
alter table public.dish_reviews enable row level security;

create function public.mise_icon_admin() returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.dish_reviewers where user_id=auth.uid())
$$;
create policy review_queue on public.dish_requests for select to authenticated using(public.mise_icon_admin());
create policy published_art on public.dish_art for select to authenticated using(true);
grant select on public.dish_requests,public.dish_art to authenticated;

create function public.suggest_dish(dish text) returns void language plpgsql security definer set search_path='' as $$
declare normalized text:=lower(trim(regexp_replace(dish,'[[:space:]]+',' ','g')));
begin
  if auth.uid() is null or length(normalized) not between 1 and 70 then raise exception 'Invalid suggestion'; end if;
  insert into public.dish_labels(label) values(normalized)
    on conflict(label) do update set total=public.dish_labels.total+1;
end $$;

create function public.rank_dish_requests() returns void language sql security definer set search_path='' as $$
  insert into public.dish_requests(label,requests)
  select label,total from public.dish_labels where not exists(select 1 from public.dish_art a where a.label=dish_labels.label)
  on conflict(label) do update set requests=excluded.requests
$$;
revoke all on function public.rank_dish_requests() from public,anon,authenticated;

create function public.review_dish(dish text,decision text,art text,expected timestamptz)
returns void language plpgsql security definer set search_path='' as $$
declare item public.dish_requests;
begin
  if not public.mise_icon_admin() then raise exception 'Admin access required'; end if;
  select * into item from public.dish_requests where label=dish for update;
  if not found or item.updated_at is distinct from expected then raise exception 'Stale review'; end if;
  if decision not in ('draft','approved','rejected') then raise exception 'Invalid action'; end if;
  if decision<>'rejected' and (art is null or length(art) not between 20 and 32000 or art !~ '^\s*<svg[[:space:]]'
    or art ~* '(<[!?]|&|href|url\s*\(|style|script|foreignobject|on[a-z]+\s*=|<(?!/)(?!(svg|path|rect|ellipse|circle|g|polyline|line|polygon)([[:space:]]|/|>)))')
    then raise exception 'Invalid illustration'; end if;
  if decision='approved' then
    if item.state<>'draft' or art is distinct from item.draft then raise exception 'Save before approving'; end if;
    insert into public.dish_art(label,svg) values(dish,art) on conflict(label) do update set svg=excluded.svg;
  end if;
  update public.dish_requests set state=decision,draft=case when decision='rejected' then null else art end,updated_at=clock_timestamp() where label=dish;
  insert into public.dish_reviews(label,decision,reviewer) values(dish,decision,auth.uid());
end $$;
revoke all on function public.suggest_dish(text), public.review_dish(text,text,text,timestamptz), public.mise_icon_admin() from public;
grant execute on function public.suggest_dish(text), public.review_dish(text,text,text,timestamptz), public.mise_icon_admin() to authenticated;
do $$
begin
  if exists(select from pg_extension where extname='pg_cron') then
    perform cron.schedule('mise-weekly-dish-requests','0 5 * * 1','select public.rank_dish_requests()');
  else
    raise notice 'Enable pg_cron and schedule public.rank_dish_requests() weekly.';
  end if;
end $$;
