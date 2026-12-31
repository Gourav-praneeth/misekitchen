import { expect, it } from 'vitest'
import { mealStatusChanges, restoreMealStatuses, quickMeal, convertedId, linkUpcoming, withOccurrences } from './mealActions'
import { groceryForMealPlan, repeatMealPlanWeek } from './mealPlanner'
import { mealRemindersForToday, defaultMealReminderPreferences } from './mealReminders'
import type { MealPlanEntry } from './types'

const quick = quickMeal('Biryani')
const today = '2026-12-24'
const lunch: MealPlanEntry = { id: 'lunch', recipeId: quick.id, mealSlot: 'lunch', date: today, servings: 4 }
it('converts only pending linked meals, preserving their serving count', () => {
  const unchanged: MealPlanEntry[] = [
    { ...lunch, date: '2026-12-23' },
    { ...lunch, status: 'cooking' },
    { ...lunch, status: 'cooked' },
    { ...lunch, status: 'skipped' },
    { ...lunch, recipeId: quickMeal('Biryani').id },
  ]
  const linked = linkUpcoming([...unchanged, lunch, { ...lunch, date: '2026-12-25' }], quick.id, today)
  expect(linked.slice(0, unchanged.length)).toEqual(unchanged)
  expect(linked.slice(-2).every((e) => e.recipeId === convertedId(quick.id) && e.servings === 4)).toBe(true)
  expect(linkUpcoming(linked, quick.id, today)).toEqual(linked)
})
it('resets copied meals and keeps the original occurrence', () => {
  const source = { ...lunch, occurrence: 'one', status: 'cooked' as const }
  const next = withOccurrences(repeatMealPlanWeek([source], new Date(2026, 11, 21)), [source])
  expect(next[0]).toBe(source)
  expect(next[1].occurrence).toBeTruthy()
  expect(next[1].occurrence).not.toBe('one')
  expect(next[1].status).toBeUndefined()
})
it('excludes finished and skipped meals from reminders and shopping', () => {
  const entries: MealPlanEntry[] = [
    { ...lunch, status: 'cooked' },
    { ...lunch, status: 'skipped' },
  ]
  const recipe = { ...quick, ingredients: [{ name: 'Rice', amount: 1, unit: 'cup' }] }
  expect(groceryForMealPlan(entries, [recipe], [])).toEqual([])
  expect(
    mealRemindersForToday(entries, [recipe], new Date(2026, 11, 24, 12), {
      ...defaultMealReminderPreferences,
      enabled: true,
    }),
  ).toEqual([])
})

it('keeps one eighth when suggesting ingredients for the week', () => {
  const recipe = { ...quick, servings: 4, ingredients: [{ name: 'Salt', amount: 0.125, unit: 'tsp' }] }
  expect(groceryForMealPlan([lunch], [recipe], [])[0].amount).toBe(0.125)
})

it('tracks a whole lunch once, excluding finished dishes and leftovers from new cooking history', () => {
  const fresh = {...lunch, occurrence: 'fresh', status: 'cooking' as const}
  const leftover = {...lunch, id: 'b', leftover: true, occurrence: 'leftover'}
  const done = {...lunch, id: 'c', status: 'cooked' as const}
  const skipped = {...lunch, id: 'd', status: 'skipped' as const}
  const rows = [fresh, leftover, done, skipped]
  const changes = mealStatusChanges(rows, [quick], 'cooked', {name:'Sam'})!
  expect(changes.size).toBe(2)
  expect(changes.get(fresh)?.completion).toMatchObject({id:'meal-fresh',servings:4,timeMinutes:0})
  expect(changes.get(leftover)?.completion).toBeUndefined()
  const updated = rows.map(e => changes.get(e) ?? e)
  expect(updated.map(e => e.status)).toEqual(['cooked','cooked','cooked','skipped'])
  expect(restoreMealStatuses(updated, changes)).toEqual(rows)
  expect(mealStatusChanges(updated, [quick], 'cooked', {name:'Sam'})?.size).toBe(0)
})

it('skips the remaining dishes without recording a cook and respects a newer change on undo', () => {
  const rows = [lunch,{...lunch,id:'b',status:'cooking' as const}]
  const changes = mealStatusChanges(rows, [quick], 'skipped', {name:'Sam'})!
  const updated = [...changes.values()]
  expect(updated.every(e => e.status === 'skipped' && !e.completion)).toBe(true)
  updated[0] = {...updated[0],status:'cooked'}
  expect(restoreMealStatuses(updated,changes).map(e => e.status)).toEqual(['cooked','cooking'])
})

it('does not partially complete a group with a missing recipe', () => {
  expect(mealStatusChanges([lunch,{...lunch,id:'b',recipeId:'missing'}],[quick],'cooked',{name:'Sam'})).toBeNull()
})
