import { expect, it } from 'vitest'
import { quickMeal, convertedId, linkUpcoming, withOccurrences } from './mealActions'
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
