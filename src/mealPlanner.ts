import {scaleFor,scaled} from './importModel'
import { normalizeFoodName } from './smartEntry'
import type { GroceryItem, InventoryItem, MealPlanEntry, MealPlanTemplate, MealSlot, Recipe } from './types'
import { convertAmount } from './measurements'
import { daysUntilDate, daysUntilExpiration } from './freshness'
import { pendingGroceries, isQuick, unfinishedDish } from './mealActions'
import { hasIngredient } from './inventoryPresence'

export function localDateKey(date: Date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function startOfWeek(date = new Date()) {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  const day = start.getDay()
  start.setDate(start.getDate() - (day === 0 ? 6 : day - 1))
  return start
}

export function weekDates(start: Date) {
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(start)
    date.setDate(start.getDate() + index)
    return date
  })
}

export function addWeeks(date: Date, amount: number) {
  const next = new Date(date)
  next.setDate(next.getDate() + amount * 7)
  return next
}

export const mealSlots: Array<{ value: MealSlot; label: string; emoji: string }> = [
  { value: 'breakfast', label: 'Breakfast', emoji: '🍳' },
  { value: 'lunch', label: 'Lunch', emoji: '🥗' },
  { value: 'dinner', label: 'Dinner', emoji: '🍽️' },
  { value: 'snack', label: 'Snack', emoji: '🍎' },
]

// Keep the intended meal, even when a busy week pushes it into the next one.
export function openRecommendationSlot(entries: MealPlanEntry[], recipe: Recipe, today: string) {
  const mealSlot = recipe.mealPrep?.slot ?? 'dinner'
  const taken = new Set(entries.filter(e => e.mealSlot === mealSlot).map(e => e.date))
  const day = new Date(today + 'T12:00:00')
  if (recipe.mealPrep?.overnight) day.setDate(day.getDate() + 1)
  while (taken.has(localDateKey(day))) day.setDate(day.getDate() + 1)
  return { date: localDateKey(day), mealSlot }
}

export function mealPlanEntryId(date: string, mealSlot: MealSlot) {
  return `${mealSlot}-${date}`
}

export function mealCount(entries: MealPlanEntry[]) {
  return new Set(entries.map(e => mealPlanEntryId(e.date, e.mealSlot))).size
}

// Two members may both see an empty slot. Only the display grouping uses
// the date and slot alone. Existing rows retain their original IDs.
export function dishId(date: string, slot: MealSlot) {
  return mealPlanEntryId(date, slot) + '-' + crypto.randomUUID()
}

function freshCopy(entry: MealPlanEntry, date: string, slot = entry.mealSlot): MealPlanEntry {
  return { date, id: dishId(date, slot), recipeId: entry.recipeId,
    servings: entry.servings, mealSlot: slot, ...portion(entry) }
}

export function copyMealPlanDay(entries: MealPlanEntry[], sourceDate: string, targetDate: string) {
  const source = entries.filter((entry) => entry.date === sourceDate)
  if (!source.length || sourceDate === targetDate) return entries
  return [
    ...entries.filter((entry) => entry.date !== targetDate),
    ...source.map((entry) => freshCopy(entry, targetDate)),
  ]
}

export function repeatMealPlanWeek(entries: MealPlanEntry[], sourceWeekStart: Date) {
  const sourceDates = weekDates(sourceWeekStart).map(localDateKey)
  const targetDates = weekDates(addWeeks(sourceWeekStart, 1)).map(localDateKey)
  const source = entries.filter((entry) => sourceDates.includes(entry.date))
  const copied = source.map((entry) => {
    const targetDate = targetDates[sourceDates.indexOf(entry.date)]
    return freshCopy(entry, targetDate)
  })
  return [...entries, ...copied.filter(copy => !entries.some(existing =>
    existing.date === copy.date && existing.mealSlot === copy.mealSlot))]
}

export function weekRepeatSummary(added: MealPlanEntry[], total: number, destination: Date) {
  const copied = mealCount(added)
  const skipped = total - copied
  const firstDay = weekDates(destination).findIndex(day => added.some(entry => entry.date === localDateKey(day)))
  const message = copied === 0 ? 'Nothing copied. All matching slots are already planned.'
    : copied + (copied === 1 ? ' meal copied' : ' meals copied') +
      (skipped ? ' · ' + skipped + ' already planned' : '')
  return { firstDay, message }
}

export function mealPlanTemplateFromWeek(id: string, name: string, entries: MealPlanEntry[], sourceWeekStart: Date): MealPlanTemplate {
  const sourceDates = weekDates(sourceWeekStart).map(localDateKey)
  return {
    id,
    name: name.trim(),
    entries: entries.flatMap((entry) => {
      const dayOffset = sourceDates.indexOf(entry.date)
      return dayOffset < 0 ? [] : [{ dayOffset, recipeId: entry.recipeId, servings: entry.servings, mealSlot: entry.mealSlot, ...portion(entry) }]
    }),
  }
}

export function applyMealPlanTemplate(entries: MealPlanEntry[], template: MealPlanTemplate, targetWeekStart: Date) {
  if (isMealTemplate(template)) return entries
  const targetDates = weekDates(targetWeekStart).map(localDateKey)
  const replacements = template.entries.flatMap((entry) => {
    const date = targetDates[entry.dayOffset]
    if (!date) return []
    return [{ id: dishId(date, entry.mealSlot), date, recipeId: entry.recipeId, servings: entry.servings, mealSlot: entry.mealSlot, ...portion(entry) }]
  })
  return [...entries.filter((entry) => !targetDates.includes(entry.date)), ...replacements]
}

export function groceryForMealPlan(entries: MealPlanEntry[], recipes: Recipe[], inventory: InventoryItem[]): GroceryItem[] {
  const needs: Array<{ name: string; unit: string; amount: number }> = []
  entries.forEach((entry) => {
    if (!pendingGroceries(entry)) return
    const recipe = recipes.find((candidate) => candidate.id === entry.recipeId)
    if (!recipe) return
    const scale = scaleFor(recipe,entry.servings)
    recipe.ingredients.forEach((ingredient) => {
      const amount = scaled(ingredient,scale)
      const current = needs.find((need) => normalizeFoodName(need.name) === normalizeFoodName(ingredient.name) && convertAmount(amount, ingredient.unit, need.unit) !== null)
      if (current) current.amount += convertAmount(amount, ingredient.unit, current.unit) || 0
      else needs.push({ name: ingredient.name, unit: ingredient.unit, amount })
    })
  })

  return needs.flatMap((needed) => {
    if (hasIngredient(inventory, needed)) return []
    return [{ name: needed.name, unit: needed.unit, amount: Number(needed.amount.toPrecision(12)), checked: false }]
  })
}

function portion(entry: { leftover?: boolean }) {
  return entry.leftover ? { leftover: true } : {}
}

export function transferMeal(entries: MealPlanEntry[], source: MealPlanEntry, date: string,
  mealSlot: MealSlot, move: boolean, servings: number, leftover: boolean) {
  if (!entries.includes(source) || (source.date === date && source.mealSlot === mealSlot)) return entries
  if (move && source.status && source.status !== 'pending') return entries
  const target = {
    ...freshCopy(source, date, mealSlot), servings, leftover,
    occurrence: move ? source.occurrence || 'legacy:' + source.id : crypto.randomUUID(),
  }
  return [...entries.filter(e => !move || e !== source), target]
}

export function mealTiming(recipe: Recipe, inventory: InventoryItem[], date: string, now = new Date()) {
  const offset = daysUntilDate(date, now)
  const late: string[] = [], soon: string[] = []
  if (offset !== null && offset >= 0) {
    for (const item of inventory) {
      const days = daysUntilExpiration(item, now)
      if (days === null || !recipe.ingredients.some(i => hasIngredient([item], i))) continue
      if (days < offset) late.push(item.name)
      else if (days <= 3) soon.push(item.name)
    }
  }
  return { late, soon }
}

export function weekOverview(entries: MealPlanEntry[], recipes: Recipe[], inventory: InventoryItem[], now = new Date()) {
  const soon = new Set<string>()
  const warnings = new Map<string, string[]>()
  let minutes = 0, unknown = 0
  for (const entry of entries) {
    if (!pendingGroceries(entry)) continue
    const recipe = recipes.find(r => r.id === entry.recipeId)
    if (!recipe || isQuick(recipe) || !recipe.time) unknown++
    else minutes += recipe.time
    if (!recipe) continue
    const timing = mealTiming(recipe, inventory, entry.date, now)
    timing.soon.forEach(name => soon.add(name))
    const notes = []
    if (timing.late.length) notes.push('Past use-by on this date · ' + timing.late.join(', '))
    if (entries.some(e => e !== entry && !e.leftover && e.status !== 'skipped' && e.recipeId === entry.recipeId))
      notes.push('Repeated this week')
    if (notes.length) warnings.set(entry.id, notes)
  }
  return { minutes, unknown, soon: [...soon], warnings }
}

export function sameMealGroup(entries: MealPlanEntry[], dishes: MealPlanEntry[]) {
  const first = dishes[0]
  if (!first) return false
  const current = entries.filter(e => e.date === first.date && e.mealSlot === first.mealSlot)
  return current.length === dishes.length && current.every(e => dishes.includes(e))
}

export function canMoveMeal(dishes: MealPlanEntry[]) {
  return dishes.every(e => !e.status || e.status === 'pending')
}

export function transferMealGroup(entries: MealPlanEntry[], dishes: MealPlanEntry[], date: string,
  slot: MealSlot, move: boolean) {
  if (!date || !sameMealGroup(entries, dishes) || (move && !canMoveMeal(dishes))) return entries
  if (dishes[0].date === date && dishes[0].mealSlot === slot) return entries
  const transferGroup = crypto.randomUUID()
  const targets = dishes.map(dish => ({
    ...freshCopy(dish, date, slot),
    occurrence: move ? dish.occurrence || 'legacy:' + dish.id : crypto.randomUUID(),
    transferGroup,
  }))
  return [...entries.filter(e => !move || !dishes.includes(e)), ...targets]
}

export function removeMealGroup(entries: MealPlanEntry[], dishes: MealPlanEntry[]) {
  if (!sameMealGroup(entries, dishes)) return entries
  return entries.filter(entry => !dishes.includes(entry))
}

export function restoreMealGroup(entries: MealPlanEntry[], dishes: MealPlanEntry[]) {
  const restored = [...entries]
  for (const dish of dishes) {
    if (dish.occurrence && restored.some(e => e.occurrence === dish.occurrence)) continue
    const existing = restored.find(e => e.id === dish.id)
    if (!existing) restored.push(dish)
    else if (dish.occurrence) {
      // A newly planned dish can reclaim the slot's original ID during the Undo window.
      restored.push({...dish, id: dishId(dish.date, dish.mealSlot)})
    }
  }
  return restored
}

export function scalableDish(entry: MealPlanEntry, recipe?: Recipe) {
  return unfinishedDish(entry) && !!recipe?.servings
}

export function mealServingChanges(dishes: MealPlanEntry[], recipes: Recipe[], count: number) {
  const changes = new Map<MealPlanEntry, MealPlanEntry>()
  if (!Number.isInteger(count) || count < 1 || count > 10000) return changes
  for (const dish of dishes) {
    const recipe = recipes.find(r => r.id === dish.recipeId)
    if (!scalableDish(dish, recipe) || (dish.servings || recipe?.servings) === count) continue
    changes.set(dish, {...dish, occurrence: dish.occurrence || crypto.randomUUID(), servings: count})
  }
  return changes
}

export function undoMealServings(entries: MealPlanEntry[], changes: Map<MealPlanEntry, MealPlanEntry>) {
  return entries.map(entry => {
    const before = [...changes].find(([, after]) => after.id === entry.id &&
      after.occurrence === entry.occurrence && after.recipeId === entry.recipeId &&
      after.servings === entry.servings)?.[0]
    return before && unfinishedDish(entry) ? {...entry, servings: before.servings} : entry
  })
}

// Entries are the JSON payload persisted by the household template store.
// Existing weekly templates, including single-meal weeks, have no scope marker.
export function isMealTemplate(template: MealPlanTemplate) {
  return template.entries[0]?.scope === 'meal'
}

export function templateFromMeal(name: string, dishes: MealPlanEntry[]): MealPlanTemplate {
  return {
    id: 'saved-meal-' + crypto.randomUUID(),
    name: name.trim(),
    entries: dishes.map(entry => ({
      scope: 'meal', dayOffset: 0, mealSlot: entry.mealSlot, recipeId: entry.recipeId,
      servings: entry.servings, ...portion(entry),
    })),
  }
}

export function dishesFromTemplate(template: MealPlanTemplate, date: string, slot: MealSlot): MealPlanEntry[] {
  if (!isMealTemplate(template) || !date) return []
  return template.entries.map(entry => ({
    id: dishId(date, slot),
    occurrence: crypto.randomUUID(), date, mealSlot: slot, recipeId: entry.recipeId,
    servings: entry.servings, ...portion(entry),
  }))
}
