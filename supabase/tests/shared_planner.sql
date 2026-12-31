-- Run with psql against a disposable migrated database with Supabase auth helpers.
\set ON_ERROR_STOP on
begin;
select gen_random_uuid() as member_a, gen_random_uuid() as member_b \gset
insert into auth.users(id,email) values (:'member_a','a@example.invalid'),(:'member_b','b@example.invalid');
select id as kitchen from public.households where created_by=:'member_a' \gset
insert into public.household_members(household_id,user_id) values (:'kitchen',:'member_b');
set local role authenticated;
set local request.jwt.claim.sub = :'member_a';
set local test.kitchen = :'kitchen';
insert into public.grocery_items(household_id,id,name) values (:'kitchen','milk','Milk');
insert into public.recipe_favorites values (:'member_a',:'kitchen','rice');
select public.save_meal_workspace(:'kitchen','{
 "templates":[{"id":"t","name":"Lunch","entries":[{"scope":"meal","recipeId":"rice","servings":2}]}],
 "slots":[{"id":"a","date":"2026-12-30","mealSlot":"lunch","before":null,
 "after":{"recipeId":"rice","servings":2,"occurrence":"a","status":"pending","completedAt":null}}]}');
set local request.jwt.claim.sub = :'member_b';
do $$
declare
 k uuid := current_setting('test.kitchen');
 rice jsonb := '{"recipeId":"rice","servings":2,"occurrence":"a","status":"pending","completedAt":null}';
 salad jsonb := '{"recipeId":"salad","servings":1,"occurrence":"b","status":"pending","completedAt":null,"leftover":true}';
 cooked jsonb := rice || '{"status":"cooked","completedAt":"2026-12-30T12:00:00Z"}';
 changes jsonb;
begin
 assert not exists(select from recipe_favorites where household_id=k);
 assert exists(select from meal_plan_templates where household_id=k and id='t');
 changes := '{"priorTemplates":[{"id":"t","name":"Lunch","entries":[{"scope":"meal","recipeId":"rice","servings":2}]}],
   "templates":[{"id":"t","name":"New lunch","entries":[{"scope":"meal","recipeId":"rice","servings":3}]}]}';
 perform save_meal_workspace(k,changes);
 perform save_meal_workspace(k,changes);
 update grocery_items set checked=true where household_id=k and id='milk';
 assert found;
 changes := jsonb_build_object('slots',jsonb_build_array(
   jsonb_build_object('id','b','date','2026-12-30','mealSlot','lunch','before',null,'after',salad || '{"status":"cooked"}'),
   jsonb_build_object('id','a','date','2026-12-30','mealSlot','lunch','before',rice,'after',cooked,
    'completion','{"id":"meal-a","recipeName":"Rice","recipeEmoji":"R","servings":2,"timeMinutes":20,"cookedAt":"2026-12-30T12:00:00Z","cookedByName":"B"}'::jsonb)));
 perform save_meal_workspace(k,changes);
 perform save_meal_workspace(k,changes);
 assert (select count(*) from meal_plan_entries where household_id=k and meal_status='cooked')=2;
 assert (select count(*) from cooking_history where household_id=k)=1;
 begin
   perform save_meal_workspace(k,jsonb_build_object('removedTemplates',jsonb_build_array('t'),
    'slots',jsonb_build_array(jsonb_build_object('id','b','before',salad || '{"status":"cooked"}','after',null),
    jsonb_build_object('id','a','before',rice,'after',null))));
   raise exception 'Stale save accepted';
 exception when raise_exception then
   if sqlerrm not like 'Meal changed on another device%' then raise; end if;
 end;
 assert (select count(*) from meal_plan_entries where household_id=k)=2;
 perform save_meal_workspace(k,jsonb_build_object('slots',jsonb_build_array(
   jsonb_build_object('id','a','date','2026-12-30','mealSlot','lunch','before',cooked,'after',rice),
   jsonb_build_object('id','b','date','2026-12-30','mealSlot','lunch','before',salad || '{"status":"cooked"}','after',salad))));
 assert not exists(select from cooking_history where household_id=k);
 -- A retry at the same destination is safe. A second move from a stale
 -- device must not recreate the occurrence at another destination.
 changes := jsonb_build_object('slots',jsonb_build_array(
   jsonb_build_object('id','c','date','2026-12-31','mealSlot','dinner','before',null,'after',rice),
   jsonb_build_object('id','a','before',rice,'after',null)));
 perform save_meal_workspace(k,changes);
 perform save_meal_workspace(k,changes);
end $$;
set local request.jwt.claim.sub = :'member_a';
do $$
declare k uuid := current_setting('test.kitchen');
begin
 begin
   perform save_meal_workspace(k,'{"slots":[
    {"id":"d","date":"2027-01-01","mealSlot":"lunch","before":null,"after":{"recipeId":"rice","servings":2,"occurrence":"a","status":"pending","completedAt":null}},
    {"id":"a","before":{"recipeId":"rice","servings":2,"occurrence":"a","status":"pending","completedAt":null},"after":null}]}');
   raise exception 'Concurrent move duplicated rice';
 exception when raise_exception then
   if sqlerrm not like 'Meal changed on another device%' then raise; end if;
 end;
 assert (select count(*) from meal_plan_entries where household_id=k and meal_status='pending')=2;
 begin
   perform save_meal_workspace(k,'{"priorTemplates":[{"id":"t","name":"Lunch","entries":[{"scope":"meal","recipeId":"rice","servings":2}]}],"removedTemplates":["t"]}');
   raise exception 'Stale deletion accepted';
 exception when raise_exception then
   if sqlerrm not like 'Meal changed on another device%' then raise; end if;
 end;
 assert exists(select from meal_plan_templates where household_id=k and name='New lunch');
 assert exists(select from grocery_items where household_id=k and checked);
 assert exists(select from recipe_favorites where household_id=k);
end $$;
rollback;
