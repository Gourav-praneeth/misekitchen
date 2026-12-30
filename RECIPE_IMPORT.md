# Recipe link imports

Use Recipes → Import link in a signed-in kitchen. Paste a public recipe page, preview it and save each dish separately. Use one ingredient or step per line. Prefix section headings with a hash and space. “As written” means the original batch. Supply the original serving count under Edit before scaling.

The reader uses the existing Supabase URL and publishable key. It requires the recipe_import migration. No paid API or new secret is needed. For local demo kitchens, `npm run dev` serves recipe previews on localhost only, with a shared limit of 15 attempts per ten minutes. The authenticated reader runs on Vercel. Set VITE_DISABLE_RECIPE_IMPORT=true and rebuild to hide new imports while retaining editing. The API uses an account quota of 15 attempts per ten minutes and logs failure categories without links or page contents.

The preview holds drafts in tab storage by user, kitchen and dish. Only explicit saves write recipes, using household policies and an updated_at comparison. Retrying an interrupted save reuses the ID. Updates retain plan and favorite references. Existing shopping lists remain unchanged. Database nulls represent absent recipe values and grocery amounts. Zero in a plan or history means a batch with no known serving count. The client uses zero for absent numbers and the unit “as needed” for unmeasured items.

## Compatibility check

The original reader returned both sections on 16 of 20 public pages, partial details on one and no recipe on three. Replaying the same HTML after adding support for unlabelled, line-separated blog recipes returned both sections on all 18 individual recipe pages. Extracted ingredient lines and non-heading steps were checked against page text after removing scripts, markup, whitespace and punctuation and comparing letters and digits. This checks text agreement, not the accuracy of every measurement or the completeness of optional fields.

The two remaining URLs are collections. When a page has no complete recipe and contains recognizable recipe cards or tagged roundup lists, Mise offers a same-site dish picker. Choose a dish and press Preview to request only that page. Each preview uses the existing request quota. The trial found 24 pancake links and 57 breakfast links. American blueberry pancakes and Overnight Oats were fetched and previewed as spot checks. The other linked dishes were not tested. The pancake page also provides optional partial details.

| Publisher | Both sections | Collections |
| --- | ---: | ---: |
| BBC Good Food | 3 | 1 |
| Love and Lemons | 3 | 1 |
| RecipeTin Eats | 4 | 0 |
| Swasthi’s Recipes | 4 | 0 |
| Smitten Kitchen | 4 | 0 |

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

## Video recipes

Use Import link with a YouTube watch, share or Shorts URL, or an Instagram Reel or post. Tracking parameters are removed. YouTube uses public oEmbed metadata by default. A server-only YOUTUBE_API_KEY enables descriptions via YouTube Data API v3 within its quota. Leave it unset to avoid setting up a project. Instagram needs a pasted caption, transcript or local media. No platform login, paid API, remote video downloader or private caption access is used.

Select a recipe link found in the text to preview that website, or preview the text itself. Review the draft, quantities, creator and source before saving. Only confirmed recipes enter the kitchen. Draft previews can be restored from session storage. The existing recipe details JSON holds video attribution.

Local English scanning uses Tesseract.js (images up to 12 MB or up to 16 sampled frames) and Whisper.cpp tiny.en Q5_1 (speech, about 32 MB on first use). Clips must be browser-decodable, up to 10 minutes and 150 MB. Models and runtime assets require network access on first use. The browser needs cross-origin isolation for speech. Keep the headers in vercel.json in sync with Vite. Files are processed on device. No media bytes are sent to the importer. Scans time out after four minutes. Text can be corrected or pasted manually if a scan fails.
