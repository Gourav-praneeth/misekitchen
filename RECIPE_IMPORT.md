# Recipe link imports

Use Recipes → Import link in a signed-in kitchen. Paste a public recipe page, preview it and save each dish separately. Use one ingredient or step per line. Prefix section headings with a hash and space. “As written” means the original batch. Supply the original serving count under Edit before scaling.

The reader uses the existing Supabase URL and publishable key. It requires the recipe_import migration. No paid API or new secret is needed. Vite alone serves the UI. The authenticated reader runs on Vercel. Set VITE_DISABLE_RECIPE_IMPORT=true and rebuild to hide new imports while retaining editing. The API uses an account quota of 15 attempts per ten minutes and logs failure categories without links or page contents.

The preview holds drafts in tab storage by user, kitchen and dish. Only explicit saves write recipes, using household policies and an updated_at comparison. Retrying an interrupted save reuses the ID. Updates retain plan and favorite references. Existing shopping lists remain unchanged. Database nulls represent absent recipe values and grocery amounts. Zero in a plan or history means a batch with no known serving count. The client uses zero for absent numbers and the unit “as needed” for unmeasured items.

## Compatibility check

The reader fetched 20 public pages from five publishers. Sixteen returned both sections, one returned only publisher ingredient metadata, and three required manual entry. For the sixteen, every extracted ingredient and non-heading step matched text in the corresponding page after removing scripts, markup, whitespace and punctuation and comparing letters and digits. This checks text agreement, not the accuracy of every nutrition field or measurement. Roundups are not counted as complete recipes. Multiple dishes on one page were separately tested with synthetic cards and structured data.

| Publisher | Both sections | Partial | Manual |
| --- | ---: | ---: | ---: |
| BBC Good Food | 3 | 1 | 0 |
| Love and Lemons | 3 | 0 | 1 |
| RecipeTin Eats | 4 | 0 | 0 |
| Swasthi’s Recipes | 4 | 0 | 0 |
| Smitten Kitchen | 2 | 0 | 2 |

### Sample links

- https://www.bbcgoodfood.com/recipes/easy-pancakes
- https://www.bbcgoodfood.com/recipes/best-ever-chocolate-brownies-recipe
- https://www.bbcgoodfood.com/recipes/chicken-tikka-masala
- https://www.bbcgoodfood.com/recipes/collection/pancake-recipes
- https://www.loveandlemons.com/hummus-recipe/
- https://www.loveandlemons.com/banana-bread-recipe/
- https://www.loveandlemons.com/how-to-cook-rice/
- https://www.loveandlemons.com/healthy-breakfast-ideas/
- https://www.recipetineats.com/chicken-fried-rice/
- https://www.recipetineats.com/butter-chicken/
- https://www.recipetineats.com/how-to-cook-rice/
- https://www.recipetineats.com/garlic-bread/
- https://www.indianhealthyrecipes.com/dal-fry-recipe/
- https://www.indianhealthyrecipes.com/jeera-rice-recipe/
- https://www.indianhealthyrecipes.com/paneer-butter-masala-restaurant-style/
- https://www.indianhealthyrecipes.com/masala-dosa-recipe/
- https://smittenkitchen.com/2006/11/dream-a-little-dream-of-scone/
- https://smittenkitchen.com/2008/09/majestic-and-moist-honey-cake/
- https://smittenkitchen.com/2010/09/peach-shortbread/
- https://smittenkitchen.com/2008/02/best-chocolate-pudding/
