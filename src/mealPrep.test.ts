import { describe, expect, it } from 'vitest'
import { recipes, seedInventory } from './data'
import { groceryForMealPlan, openRecommendationSlot } from './mealPlanner'
import { matchRecipes } from './recipeIntelligence'
import type { MealPlanEntry } from './types'

const today = '2026-12-31'
const oats = recipes.find(r => r.id === 'mise-overnight-oats')!
const salad = recipes.find(r => r.id === 'mise-chicken-salad-meal-prep')!
const lunch: MealPlanEntry = {
  id: 'lunch', date: today, mealSlot: 'lunch', servings: 6, recipeId: salad.id,
}

describe('Meal prep recommendations', () => {
  it('keeps preparation within total kitchen time and supplies guidance for every collection recipe', () => {
    const collection = recipes.filter(r => r.mealPrep)
    expect(collection.length).toBeGreaterThanOrEqual(4)
    for (const recipe of collection) {
      expect(recipe.mealPrep!.minutes).toBeGreaterThan(0)
      expect(recipe.mealPrep!.minutes).toBeLessThanOrEqual(recipe.time)
      expect(recipe.mealPrep!.guidance).toBeTruthy()
      expect(recipe.servings).toBeGreaterThan(0)
    }
  })

  it('skips occupied lunches across the year boundary without blocking other meals', () => {
    const entries = [lunch, { ...lunch, id: 'second', date: '2027-01-01', leftover: true }]
    expect(openRecommendationSlot(entries, salad, today)).toEqual({ date: '2027-01-02', mealSlot: 'lunch' })
    expect(openRecommendationSlot(entries, { ...salad, mealPrep: undefined }, today)).toEqual({ date: today, mealSlot: 'dinner' })
  })

  it('allows for overnight chilling in the suggested date and recommendation text', () => {
    expect(openRecommendationSlot([], oats, today)).toEqual({ date: '2027-01-01', mealSlot: 'breakfast' })
    const [match] = matchRecipes([oats], [])
    expect(match.recommendationReasons).toContain('Chill overnight')
    expect(match.recommendationReasons).not.toContain('Ready in 10 minutes')
  })

  it('warns about tree nuts even when the catalog uses plural names', () => {
    const matches = matchRecipes(recipes, [], { diet: '', intolerances: ['Tree Nut'], excludedIngredients: [] })
    expect(matches.filter(r => r.preferenceWarnings.includes('May contain tree nut')).map(r => r.id).sort())
      .toEqual(['mise-blueberry-yogurt', 'mise-overnight-oats'])
  })

  it('keeps cooked chicken on both missing lists when only chicken breast is on hand', () => {
    const [match] = matchRecipes([salad], seedInventory)
    const chicken = { name: 'Cooked shredded chicken', unit: 'g' }
    expect(match.missing).toContainEqual(expect.objectContaining({ ...chicken, amount: 600 }))
    expect(groceryForMealPlan([lunch], recipes, seedInventory)).toContainEqual(expect.objectContaining({ ...chicken, amount: 300 }))
    const [withCooked] = matchRecipes([salad], [...seedInventory, { ...seedInventory[0], id: 'cooked', name: 'Rotisserie chicken' }])
    expect(withCooked.missing).not.toContainEqual(expect.objectContaining(chicken))
  })
})
