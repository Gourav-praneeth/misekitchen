import { Dropdown } from './Dropdown'
import { matchesCategory, recipeCategories } from './recipeDisplay'
import type { Recipe } from './types'

export function CategoryPicker({ recipes, value, onChange }: {
  recipes: Recipe[]
  value: string
  onChange: (category: string) => void
}) {
  return <Dropdown aria-label="Recipe category" value={value} onValueChange={onChange}
    options={['', ...recipeCategories].map(category => ({
      value: category,
      label: category || 'All categories',
      count: recipes.filter(recipe => matchesCategory(recipe, category)).length,
    }))} />
}
