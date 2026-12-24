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
