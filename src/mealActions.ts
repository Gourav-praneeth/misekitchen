import { cookingHistoryEntry } from './cookingHistory'
import { scaleFor } from './importModel'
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
  return !e.leftover && unfinishedDish(e)
}

export function unfinishedDish(entry: MealPlanEntry) {
  return entry.status !== 'cooked' && entry.status !== 'skipped'
}

export type TrackingStatus = 'cooking' | 'cooked' | 'skipped'

export function mealStatusChanges(dishes: MealPlanEntry[], recipes: Recipe[], status: TrackingStatus,
  actor: {userId?: string; name: string}, now = new Date()) {
  const changes = new Map<MealPlanEntry, MealPlanEntry>()
  for (const entry of dishes) {
    if (!unfinishedDish(entry) || changes.has(entry)) continue
    const recipe = recipes.find(r => r.id === entry.recipeId)
    if (status === 'cooked' && !entry.leftover && !recipe) return null
    const occurrence = entry.occurrence || crypto.randomUUID()
    const completion = status === 'cooked' && !entry.leftover && recipe
      ? cookingHistoryEntry({...recipe, time: isQuick(recipe) ? 0 : recipe.time},
          scaleFor(recipe, entry.servings), actor, now, 'meal-' + occurrence)
      : undefined
    changes.set(entry, {...entry, occurrence, status, completion})
  }
  return changes
}

export function restoreMealStatuses(rows: MealPlanEntry[], changes: Map<MealPlanEntry, MealPlanEntry>) {
  const prior = new Map([...changes].map(([before, after]) => [after.occurrence, {before, after}]))
  return rows.map(row => {
    const change = prior.get(row.occurrence)
    if (!change || row.status !== change.after.status ||
        row.completion?.cookedAt !== change.after.completion?.cookedAt) return row
    return {...row, status: change.before.status, completion: change.before.completion}
  })
}
