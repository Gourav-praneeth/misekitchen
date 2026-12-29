begin;
alter table public.household_recipes
 add column import_details jsonb,
 alter column servings drop not null,
 alter column time_minutes drop not null,
 alter column protein_grams drop not null;
alter table public.grocery_items alter column amount drop not null,
 add constraint grocery_unmeasured check (amount is not null or unit='as needed');
-- Zero in a plan or history entry denotes one unscaled batch with unknown yield.
alter table public.meal_plan_entries drop constraint meal_plan_entries_servings_check,
 add constraint meal_plan_entries_servings_check check(servings between 0 and 10000);
alter table public.cooking_history drop constraint cooking_history_servings_check,
 add constraint cooking_history_servings_check check(servings >= 0);

create table public.recipe_reader_quota (
 account uuid primary key references auth.users(id) on delete cascade,
 started timestamptz not null,
 attempts integer not null
);
alter table public.recipe_reader_quota enable row level security;
revoke all on public.recipe_reader_quota from anon,authenticated;
create function public.allow_recipe_import() returns boolean
 language plpgsql security definer set search_path='' as $$
declare allowed boolean;
begin
 if auth.uid() is null then return false; end if;
 insert into public.recipe_reader_quota as q values(auth.uid(),now(),1)
 on conflict(account) do update set
 attempts=case when q.started <= now()-interval '10 minutes' then 1 else q.attempts+1 end,
 started=case when q.started <= now()-interval '10 minutes' then now() else q.started end
 returning attempts<=15 into allowed;
 return allowed;
end $$;
revoke all on function public.allow_recipe_import() from public,anon;
grant execute on function public.allow_recipe_import() to authenticated;
commit;
