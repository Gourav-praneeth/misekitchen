-- Each dish retains its own (household_id, id) primary key and version checks.
alter table public.meal_plan_entries
  drop constraint meal_plan_entries_household_id_plan_date_meal_slot_key;
