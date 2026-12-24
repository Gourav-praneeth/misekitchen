import type { RecipeMatch } from './recipeIntelligence'
import type { MealPlanEntry, Recipe } from './types'

// Quick meals share the existing household recipe store and its offline queue.
// Their stable ID also lets old template entries resolve a later conversion.
export const isQuick = (r: Recipe) => r.id.startsWith('quick-')
export const convertedId = (id: string) => 'recipe-' + id

export function quickMeal(name: string): RecipeMatch {
  return {
    id: 'quick-' + crypto.randomUUID(),
    name: name.trim(),
    emoji: 'auto',
    description: '',
    servings: 2,
    protein: 0,
    time: 20,
    ingredients: [],
    instructions: [],
    accent: '#668260',
    source: 'user',
    available: 0,
    missing: [],
    urgent: 0,
    score: 0,
    preferenceWarnings: [],
    recommendationReasons: [],
    planned: null,
    recentlyCookedDays: null,
  }
}

export function linkUpcoming(entries: MealPlanEntry[], quickId: string, today: string) {
  return entries.map((e) =>
    e.recipeId === quickId && e.date >= today && (!e.status || e.status === 'pending')
      ? { ...e, recipeId: convertedId(quickId) }
      : e,
  )
}

export function withOccurrences(entries: MealPlanEntry[], previous: MealPlanEntry[]) {
  return entries.map((e) => (e.occurrence || previous.includes(e) ? e : { ...e, occurrence: crypto.randomUUID() }))
}

export function pendingGroceries(e: MealPlanEntry) {
  return e.status !== 'skipped' && e.status !== 'cooked'
}
