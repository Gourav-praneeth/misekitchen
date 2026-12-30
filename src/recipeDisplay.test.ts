import { expect, it } from 'vitest'
import { parseLine } from './importModel'
import { ingredientColumns, matchesCategory } from './recipeDisplay'

it('keeps preparation notes, count units and scaled quantities separate', () => {
  expect(ingredientColumns(parseLine('⅓ cup tahini'), 1).quantity).toBe('⅓ cup')
  const peas = parseLine('1½ cups cooked chickpeas (drained and rinsed)')
  expect(ingredientColumns(peas, 1)).toEqual({label: 'Cooked chickpeas (drained and rinsed)', quantity: '1½ cups'})
  expect(ingredientColumns(peas, 2).quantity).toBe('3 cups')
  expect(ingredientColumns(parseLine('1 garlic clove'), 1)).toEqual({label: 'Garlic clove', quantity: '1'})
  expect(ingredientColumns(parseLine('2 tablespoons olive oil'), 1).quantity).toBe('2 tbsp')
  expect(ingredientColumns(parseLine('Salt to taste'), 1)).toEqual({label: 'Salt to taste', quantity: ''})
})
it('matches dish names and tags, including multiple categories', () => {
  expect(matchesCategory({name:'Overnight oats'}, 'Breakfast')).toBe(true)
  expect(matchesCategory({name:'Chicken salad meal prep'}, 'Salads')).toBe(true)
  expect(matchesCategory({name:'Chicken salad meal prep'}, 'Drinks')).toBe(false)
  expect(matchesCategory({name:'Family recipe'}, 'Other')).toBe(true)
  const dish = {name:'Hummus', details: {tags:'Appetizer, Snack'} as import('./importModel').Details}
  expect(matchesCategory(dish, 'Appetizers')).toBe(true)
  expect(matchesCategory(dish, 'Snacks')).toBe(true)
})
