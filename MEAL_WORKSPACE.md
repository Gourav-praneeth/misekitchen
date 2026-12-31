# Recipes and Meal Plan rollout

## Release order

1. Test the migrations through `20261224000000_meal_workspace.sql` on a staging kitchen. Enable pg_cron before applying the migration to register the weekly job automatically. The app uses the new database function for recipe, template and meal saves.
2. Deploy the matching client and refresh older open tabs before enabling quick entries. Legacy clients lack status and quick meal support. Quick meals use the existing household recipe storage with IDs beginning with `quick-`. Their titles stay out of the shared icon catalog unless someone explicitly submits a label.
3. Grant review access to a designated **app administrator** by inserting the verified auth user ID into `public.dish_reviewers(user_id)` through the SQL editor. Kitchen ownership alone grants no review access. Reopen Recipes to load the permission. Remove the row to revoke access.
4. Confirm the job is present. If pg_cron was enabled after the migration, register the job once with the second statement below. With no scheduler, the last statement runs the same grouping manually.

```sql
select jobname, schedule, active from cron.job where jobname='mise-weekly-dish-requests';
select cron.schedule('mise-weekly-dish-requests','0 5 * * 1','select public.rank_dish_requests()');
select public.rank_dish_requests();
```

The schedule runs on Monday at 05:00 in the scheduler's time zone. Requests are cumulative. The job reads only explicitly submitted labels and counts, skips published labels, and preserves pending reviews. It never calls an image generation service.

## Reviewing illustrations

Use Recipes → Review icons. Open a request, paste an original SVG and save the draft. Check its appearance at 36 and 96 pixels before choosing Approve and publish. The picker accepts plain SVG shapes with hex colors and a viewBox. Avoid scripts, styles, links, embedded images, fonts, transforms and external references. Approved matches use the lowercased dish name with whitespace collapsed. Manual selections and recipe photos retain priority. Other sessions see the new catalog after reload.

## Verification

- Run `npm test`, `npm run lint` and `npm run build`. Try the demo at phone and desktop widths. Use only the keyboard to search, add a meal, change a slot, cancel and return to the invoking button. Check announcements and focus using a screen reader.
- Sign into two accounts in the same test kitchen. Favorite a recipe from one account. Verify the second member sees the recipe without the star. Schedule different meals into the same slot concurrently. Verify that the newer shared meal survives a stale save and unrelated offline changes sync when reconnected.
- Schedule a quick meal twice. Complete one, convert the other and verify history and grocery suggestions. Undo an immediate completion while the other member edits groceries. Check that the unrelated edit survives. Repeat a week twice and inspect the target.
- Submit two variations of a test label, run the ranking job twice and verify a count of two. Test reviewer and household member access separately. Reject an invalid draft, publish a valid one and recheck the fallback after reload.
- For a one-week pilot, compare time and actions to plan a familiar meal, days participants returned, and steps they skipped. Ask participants directly. This release adds no usage tracking.

If rollout fails, pause new edits and keep database records intact while repairing the client. Do not revert to an older writer that cannot distinguish quick meals from recipes.

## Meal Planner 2.1 rollout

Apply `20261231000000_planner_portions.sql` followed by `20261231010000_multiple_dishes.sql` after the recipe import migration and before deploying the matching client. Refresh existing tabs. Ordinary slot versions omit the leftover flag. Old clients cannot safely interpret prepared portions.

- Plan a fresh meal, increase servings to cover the whole batch and copy it to another slot with Use leftovers. Check that only the original batch contributes groceries and minutes. Serving leftovers should leave cooking history unchanged.
- Move a pending meal offline while another member fills its destination. Reconnect and verify that the shared source and destination survive together. Repeat with the other member moving the source elsewhere.
- Repeat a week and apply a template containing leftovers. Check the portion labels, servings and shopping list on both accounts.

- Add fried rice and chicken salad to one lunch. Verify one meal with two dishes on both devices. Replace or remove just the salad and check that the rice stays in place. Older clients only display one dish per slot.
- Move a two-dish lunch to a dinner that already has a dish. Verify all three dishes appear together. Copy the dinner, mark one dish cooked and verify the original can only be copied. Edit one source dish remotely during an offline group move and check that the meal stays together on reconnect.
- Mark today's multi-dish lunch cooked or skipped and undo it. Check both accounts for the original statuses and history. Repeat with one dish already cooked and one leftover. Only newly cooked fresh dishes should create history.
- Delete a multi-dish lunch and undo it. Verify that dinner and cooking history stay intact on both devices. Change one dish remotely with the confirmation open and check that the outdated deletion is blocked.
- Set a lunch with two different portion sizes to four servings per dish. Verify the counts and grocery preview on both devices. Undo once and verify both original counts return.
- Review groceries for lunch with a shared ingredient across two dishes. Verify the scaled total excludes dinner, leftovers, completed dishes and ingredients already in the kitchen. Confirm once and check that another member sees the updated list.

## Saved meals

The bookmark on a meal saves its dishes, serving counts and leftover flags. The existing template JSON stores `scope: "meal"` on each dish. Weekly templates keep their original format. Refresh older clients before sharing saved meals because they interpret every template as a replacement week.

Save a two-dish lunch, reload and use Templates → Use meal to add it alongside an existing dinner. Check that the original plan survives, each new dish starts pending and Undo removes only the addition. Repeat from the meal picker on a second device.

In Templates, choose Edit beside a saved meal. Add a recipe or enter a quick dish, remove another dish and adjust servings. Cancel once and confirm the original is unchanged. Save the edits and check that the same template updates on the second device. Previously scheduled meals should stay unchanged. Verify that applying the edited template uses the new servings and leftovers.

## Shared planner regression checks

Run `psql -X -f supabase/tests/shared_planner.sql` against a disposable, migrated test database with Supabase auth helpers. The script requires fixture creation privileges, switches to the authenticated role for member actions and rolls back its fixtures. It checks private favorites, shared groceries, saved meal changes, fresh and leftover completion, history, retries, Undo and stale moves.

Local PostgreSQL 17 validation passed with simulated auth identities. A separate two-connection test held one transaction open while the other waited on the household lock. Both independent additions to one lunch survived, and only the first of two competing moves committed. Device reconnection and mobile timing remain open.

On December 31, 2026, two signed-in members used the deployed client in separate browsers. Both received live grocery and inventory changes, a new snack, a serving edit and weekly template creation and removal. Grocery and meal Undo both restored a deletion already visible to the other member. After cleanup and reload both accounts showed 11 ingredients, an empty grocery list, no meals for the week and no templates. Activity history retains the test events.

## Meal Planner 2.1 rollout · December 31, 2026

Applied the planner portions and multiple dishes migrations together through the Supabase SQL editor. Verified the leftover column, removal of slot uniqueness and the deployed workspace writer. The project had no CLI migration history table. Reconcile migration history before any future CLI push.

Two signed-in members in Testing Kitchen added dishes to the same lunch, checked leftover exclusions in grocery preview and cooking history, changed servings, used Undo, edited and reused a saved meal, and moved lunch while adding another dish at the destination. All five dishes survived a reload in both browsers. An unrelated refresh invalidated an open dinner dialog. Planner refreshes now reuse unchanged dishes and templates so only affected dialogs become stale.

## Live offline validation · December 31, 2026

With Chrome’s Network panel set to Offline for one production tab, the first member moved a two-dish lunch from December 31 to January 1 and added lemons. The second member still saw the original lunch, added three servings of oats at the destination and added avocados. Restoring No throttling triggered automatic sync. Both accounts retained one January 1 lunch with separate one- and three-serving oats and twelve servings of chicken salad, an empty source slot and both groceries after reload. Test entries were removed. The test kitchen returned to 11 ingredients, zero groceries and an empty week.

## iPhone usability · December 31, 2026

In the installed app through iPhone Mirroring, selecting Household or a different kitchen dismissed the list and could focus the field behind it. Verified both selections by touch after switching short iOS lists to the native picker. A separate 320-pixel browser check measured each weekday button at 44 × 52 CSS pixels, up from 39 × 52, with no horizontal overflow.

Repeat next week opens the earliest copied day and reports the number of meals copied and skipped. If all corresponding slots are occupied, it stays on the source week and explains why nothing was copied.

On the physical iPhone, starting with Monday selected, entering one serving of overnight oats for breakfast on each weekday of January 4–8, 2027 took 19 taps and 15.553 seconds of active automation time. Starting from that completed plan, Repeat next week took one tap and 0.774 seconds for January 11–15. Both views showed five meals over five days, 50 cooking minutes and two missing items. The repeated plan opened on Monday.

This single run summed successful mirrored taps and their accessibility checks. It excludes setup, pauses, a mirroring interruption, and subsequent rendering and sync checks. These figures measure the interaction cost of reusing an existing plan. They do not estimate human decision time or the time to create a new menu.
