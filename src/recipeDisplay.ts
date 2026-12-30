import { scaled } from './importModel'
import { formatAmount } from './measurements'
import type { Recipe, RecipeIngredient } from './types'

const categories = {
  Breakfast: /\b(breakfast|brunch|oats|oatmeal|pancakes?|waffles?|granola|omelettes?|omelets?|french toast|porridge|idli|dosa)\b/i,
  'Entrées': /\b(entrées?|entrees?|main( course| dish)?|dinner|lunch|pasta|spaghetti|lasagna|pizza|burgers?|tacos?|curry|biryani|dal|steak|fried rice|sandwich(es)?|roast chicken|butter chicken|salmon)\b/i,
  Salads: /\bsalads?\b/i,
  Soups: /\b(soups?|stews?|chowder|bisque|ramen|chili)\b/i,
  Appetizers: /\b(appetizers?|starters?|hummus|dips?|bruschetta|guacamole|salsa)\b/i,
  Sides: /\b(sides?|side dishes|garlic bread|mashed potatoes|coleslaw)\b/i,
  Snacks: /\b(snacks?|energy bites?|protein bars?|popcorn|crackers?)\b/i,
  Desserts: /\b(desserts?|sweets?|cakes?|cheesecakes?|cupcakes?|brownies?|cookies?|pies?|ice cream|pudding|tiramisu|mousse)\b/i,
  Drinks: /\b(drinks?|beverages?|smoothies?|shakes?|milkshakes?|lemonade|juice|cocktails?|mocktails?|latte|chai|lassi|iced tea)\b/i,
}
export const recipeCategories = [...Object.keys(categories), 'Other']

export function matchesCategory(recipe: Pick<Recipe, 'name' | 'details'>, category: string) {
  if (!category) return true
  const text = recipe.name + ' ' + (recipe.details?.tags || '')
  if (category === 'Other') return !Object.values(categories).some(pattern => pattern.test(text))
  return categories[category as keyof typeof categories]?.test(text) ?? false
}

export function ingredientColumns(item: RecipeIngredient, scale: number) {
  const needed = scaled(item, scale)
  const { original, prefix, unit, name } = item
  if (!original) return { label: name, quantity: [formatAmount(needed), unit].join(' ') }
  // Keep ambiguous ranges and unmeasured instructions intact.
  if (!prefix || !original.startsWith(prefix)) return { label: original, quantity: '' }
  let label = original.slice(prefix.length).trim()
  let measure = unit === 'item' ? '' : unit
  if (measure && label.startsWith(measure)) {
    label = label.slice(measure.length).trim().replace(/^of\s+/i, '')
  }
  if (!label) {
    label = name
    measure = ''
  }
  const amount = scale === 1 ? prefix : needed.toLocaleString('en-US', { maximumFractionDigits: 2, maximumSignificantDigits: needed < 0.01 ? 2 : undefined })
  return {
    label: label[0].toUpperCase() + label.slice(1),
    quantity: [amount, measure.replace(/^tablespoons?$/i, 'tbsp').replace(/^teaspoons?$/i, 'tsp')].join(' ').trim(),
  }
}
