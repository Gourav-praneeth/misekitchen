import { describe, expect, it } from 'vitest'
import { templateFromMeal, dishesFromTemplate, isMealTemplate, mealServingChanges, undoMealServings, removeMealGroup, restoreMealGroup, mealCount, transferMealGroup, transferMeal, weekOverview, applyMealPlanTemplate, copyMealPlanDay, groceryForMealPlan, localDateKey, mealPlanTemplateFromWeek, repeatMealPlanWeek, weekRepeatSummary, startOfWeek, weekDates } from './mealPlanner'
import type { InventoryItem, MealPlanEntry, Recipe } from './types'

const recipe: Recipe = {
  id: 'tacos', name: 'Tacos', description: '', time: 20, servings: 2, protein: 20,
  accent: '#fff', emoji: '🌮', ingredients: [
    { name: 'Chicken breast', amount: 1, unit: 'lb' },
    { name: 'Tortillas', amount: 4, unit: 'whole' },
  ],
}
const inventory: InventoryItem[] = [
  { id: 'chicken', name: 'Chicken breast', emoji: '🍗', quantity: 1, unit: 'lb', category: 'Protein', location: 'Fridge', expiresIn: 2 },
]

describe('weekly meal planning', () => {
  it('creates a Monday-through-Sunday week', () => {
    const dates = weekDates(startOfWeek(new Date(2026, 9, 9)))
    expect(dates.map(localDateKey)).toEqual(['2026-10-05', '2026-10-06', '2026-10-07', '2026-10-08', '2026-10-09', '2026-10-10', '2026-10-11'])
  })

  it('combines planned quantities only for ingredients absent from the kitchen', () => {
    const entries: MealPlanEntry[] = [
      { id: 'one', date: '2026-10-05', recipeId: 'tacos', servings: 2, mealSlot: 'dinner' },
      { id: 'two', date: '2026-10-06', recipeId: 'tacos', servings: 4, mealSlot: 'dinner' },
    ]
    expect(groceryForMealPlan(entries, [recipe], inventory)).toEqual([
      { name: 'Tortillas', amount: 12, unit: 'whole', checked: false },
    ])
  })

  it('considers an ingredient present regardless of its legacy measurement unit', () => {
    const milkRecipe: Recipe = { ...recipe, id: 'oats', ingredients: [{ name: 'Milk', amount: 0.5, unit: 'cups' }] }
    const entries: MealPlanEntry[] = [{ id: 'oats', date: '2026-10-05', recipeId: 'oats', servings: 2, mealSlot: 'dinner' }]
    const metricMilk: InventoryItem[] = [{ id: 'milk', name: 'Milk', emoji: '🥛', quantity: 100, unit: 'ml', category: 'Dairy', location: 'Fridge', expiresIn: 4 }]
    expect(groceryForMealPlan(entries, [milkRecipe], metricMilk)).toEqual([])
  })

  it('copies every meal slot to another day and replaces that day', () => {
    const entries: MealPlanEntry[] = [
      { id: 'breakfast-mon', date: '2026-10-05', recipeId: 'oats', servings: 1, mealSlot: 'breakfast' },
      { id: 'dinner-mon', date: '2026-10-05', recipeId: 'tacos', servings: 2, mealSlot: 'dinner' },
      { id: 'snack-tue', date: '2026-10-06', recipeId: 'fruit', servings: 1, mealSlot: 'snack' },
    ]
    expect(copyMealPlanDay(entries, '2026-10-05', '2026-10-06')).toEqual([
      entries[0], entries[1],
      { id: expect.stringMatching(/^breakfast-2026-10-06-/), date: '2026-10-06', recipeId: 'oats', servings: 1, mealSlot: 'breakfast' },
      { id: expect.stringMatching(/^dinner-2026-10-06-/), date: '2026-10-06', recipeId: 'tacos', servings: 2, mealSlot: 'dinner' },
    ])
  })

  it('repeats all meal slots into the following week', () => {
    const entries: MealPlanEntry[] = [
      { id: 'breakfast-2026-10-05', date: '2026-10-05', recipeId: 'oats', servings: 1, mealSlot: 'breakfast' },
      { id: 'lunch-2026-10-07', date: '2026-10-07', recipeId: 'salad', servings: 2, mealSlot: 'lunch' },
      { id: 'old-next-week', date: '2026-10-12', recipeId: 'old', servings: 4, mealSlot: 'dinner' },
    ]
    expect(repeatMealPlanWeek(entries, new Date(2026, 9, 5))).toEqual([
      ...entries,
      { id: expect.stringMatching(/^breakfast-2026-10-12-/), date: '2026-10-12', recipeId: 'oats', servings: 1, mealSlot: 'breakfast' },
      { id: expect.stringMatching(/^lunch-2026-10-14-/), date: '2026-10-14', recipeId: 'salad', servings: 2, mealSlot: 'lunch' },
    ])
  })

  it('saves a week as a reusable relative template', () => {
    const entries: MealPlanEntry[] = [
      { id: 'breakfast-2026-10-05', date: '2026-10-05', recipeId: 'oats', servings: 1, mealSlot: 'breakfast' },
      { id: 'dinner-2026-10-07', date: '2026-10-07', recipeId: 'tacos', servings: 4, mealSlot: 'dinner' },
      { id: 'outside', date: '2026-10-12', recipeId: 'salad', servings: 2, mealSlot: 'lunch' },
    ]
    expect(mealPlanTemplateFromWeek('family', ' Family week ', entries, new Date(2026, 9, 5))).toEqual({
      id: 'family', name: 'Family week', entries: [
        { dayOffset: 0, recipeId: 'oats', servings: 1, mealSlot: 'breakfast' },
        { dayOffset: 2, recipeId: 'tacos', servings: 4, mealSlot: 'dinner' },
      ],
    })
  })

  it('applies a template to another week and replaces that week', () => {
    const template = {
      id: 'family', name: 'Family week', entries: [
        { dayOffset: 0, recipeId: 'oats', servings: 1, mealSlot: 'breakfast' as const },
        { dayOffset: 2, recipeId: 'tacos', servings: 4, mealSlot: 'dinner' as const },
      ],
    }
    const entries: MealPlanEntry[] = [
      { id: 'keep', date: '2026-10-05', recipeId: 'salad', servings: 2, mealSlot: 'lunch' },
      { id: 'replace', date: '2026-10-13', recipeId: 'old', servings: 2, mealSlot: 'dinner' },
    ]
    expect(applyMealPlanTemplate(entries, template, new Date(2026, 9, 12))).toEqual([
      entries[0],
      { id: expect.stringMatching(/^breakfast-2026-10-12-/), date: '2026-10-12', recipeId: 'oats', servings: 1, mealSlot: 'breakfast' },
      { id: expect.stringMatching(/^dinner-2026-10-14-/), date: '2026-10-14', recipeId: 'tacos', servings: 4, mealSlot: 'dinner' },
    ])
  })
})

it('repeats once, preserving occupied slots and resetting completion', () => {
  const source: MealPlanEntry = { id:'a', date:'2026-10-05', mealSlot:'lunch', recipeId:'rice', servings:3, status:'cooked' }
  const week = new Date(2026,9,5)
  const copied = repeatMealPlanWeek([source], week)
  expect(copied[1].status).toBeUndefined()
  const occupied = [source, {...copied[1], recipeId:'pizza'}]
  expect(repeatMealPlanWeek(occupied, week)).toEqual(occupied)
})

describe('individual meals and leftovers', () => {
  const monday = new Date(2026, 9, 5)
  const source: MealPlanEntry = { id: 'dinner-2026-10-05', occurrence: 'first', date: '2026-10-05',
    mealSlot: 'dinner', recipeId: recipe.id, servings: 4 }
  const tuesday = '2026-10-06'
  it('moves a pending occurrence without overwriting an occupied or stale slot', () => {
    const rows = [source]
    const moved = transferMeal(rows, source, tuesday, 'lunch', true, 4, false)
    expect(moved).toEqual([{...source, id: expect.stringMatching(/^lunch-2026-10-06-/), date: tuesday, mealSlot: 'lunch', leftover: false}])
    expect(transferMeal(rows, source, source.date, 'dinner', true, 4, false)).toBe(rows)
    expect(transferMeal(rows, {...source}, tuesday, 'lunch', true, 4, false)).toBe(rows)
  })
  it('copies completed meals as independent pending portions, preserving leftovers in templates and repeats', () => {
    const cooked = {...source, status: 'cooked' as const}
    const rows = transferMeal([cooked], cooked, tuesday, 'lunch', false, 2, true)
    expect(rows[1].occurrence).not.toBe(source.occurrence)
    expect(rows[1].status).toBeUndefined()
    expect(groceryForMealPlan(rows, [recipe], [])).toEqual([])
    const template = mealPlanTemplateFromWeek('test', 'Week', rows, monday)
    const applied = applyMealPlanTemplate([], template, monday)
    expect(applied[1].leftover).toBe(true)
    expect(repeatMealPlanWeek(rows, monday)[3].leftover).toBe(true)
    expect(groceryForMealPlan(applied, [recipe], inventory)[0].amount).toBe(8)
    expect(weekOverview(applied, [recipe], inventory, monday).minutes).toBe(20)
  })
  it('counts expiring food once, warns only after its date and identifies repeated cooks', () => {
    const rows = [source, {...source,id:'wed',date:'2026-10-07'}, {...source,id:'thu',date:'2026-10-08'}]
    const result = weekOverview(rows, [recipe], inventory, monday)
    expect(result.soon).toEqual(['Chicken breast'])
    expect(result.warnings.get('wed')).toEqual(['Repeated this week'])
    expect(result.warnings.get('thu')?.join()).toContain('Chicken breast')
    expect(result.minutes).toBe(60)
  })
})

it('keeps two dishes together through day, week and template copies', () => {
  const monday = new Date(2026,9,5)
  const lunch: MealPlanEntry = { id:'lunch-2026-10-05', date:'2026-10-05', mealSlot:'lunch', recipeId:'rice', servings:2 }
  const dinner: MealPlanEntry = {...lunch, id:'dinner-2026-10-05', mealSlot:'dinner', recipeId:'salad'}
  const dishes = transferMeal([lunch,dinner], dinner, lunch.date, 'lunch', true, 3, false)
  const template = mealPlanTemplateFromWeek('week','Week',dishes,monday)
  for (const group of [dishes, copyMealPlanDay(dishes,lunch.date,'2026-10-06').slice(2),
    repeatMealPlanWeek(dishes,monday).slice(2), applyMealPlanTemplate([],template,monday)]) {
    expect(mealCount(group)).toBe(1)
    expect(new Set(group.map(e=>e.id)).size).toBe(2)
    expect(group.map(e=>e.recipeId)).toEqual(['rice','salad'])
    expect(group.map(e=>e.servings)).toEqual([2,3])
    const recipes = group.map(e=>({...recipe,id:e.recipeId}))
    expect(groceryForMealPlan(group, recipes, inventory)[0].amount).toBe(10)
  }
})

describe('whole meal transfers', () => {
  const rice: MealPlanEntry = { id: 'rice', date: '2026-12-31', mealSlot: 'lunch', recipeId: 'rice', servings: 4, occurrence: 'a' }
  const salad = {...rice, id: 'salad', recipeId: 'salad', servings: 2, leftover: true, occurrence: 'b'}
  const dishes = [rice, salad]
  const date = '2027-01-04'
  it('moves every dish across weeks without replacing destination dishes', () => {
    const soup = {...rice, id: 'soup', date, mealSlot: 'dinner' as const, occurrence: 'c'}
    const result = transferMealGroup([...dishes,soup], dishes, date, 'dinner', true)
    expect(result[0]).toBe(soup)
    expect(result.slice(1)).toMatchObject([
      {date, mealSlot: 'dinner', occurrence: 'a', servings: 4},
      {date, mealSlot: 'dinner', occurrence: 'b', servings: 2, leftover: true},
    ])
    expect(new Set(result.map(e => e.id)).size).toBe(3)
    expect(mealCount(result)).toBe(1)
  })
  it('copies tracked meals as pending with independent occurrences and preserves leftovers', () => {
    const tracked = [{...rice,status: 'cooked' as const}, salad]
    expect(transferMealGroup(tracked, tracked, date, 'lunch', true)).toBe(tracked)
    const copied = transferMealGroup(tracked, tracked, date, 'lunch', false)
    expect(copied.slice(0,2)).toEqual(tracked)
    expect(copied[2].status).toBeUndefined()
    expect(copied[3].leftover).toBe(true)
    expect(new Set(copied.map(e => e.occurrence)).size).toBe(4)
  })
  it('rejects partial, stale and same-slot transfers', () => {
    expect(transferMealGroup(dishes, [rice], date, 'lunch', true)).toBe(dishes)
    expect(transferMealGroup(dishes, [rice,{...salad}], date, 'lunch', false)).toBe(dishes)
    expect(transferMealGroup(dishes, dishes, rice.date, 'lunch', false)).toBe(dishes)
  })
})

it('deletes only the reviewed meal and restores its dishes alongside new household changes', () => {
  const rice: MealPlanEntry = {id:'lunch-2026-12-31', date:'2026-12-31', mealSlot:'lunch',
    recipeId:'rice', servings:3, occurrence:'a', status:'cooked'}
  const salad = {...rice, id:'side', recipeId:'salad', occurrence:'b', leftover:true}
  const dinner = {...rice, mealSlot:'dinner' as const, id:'dinner', occurrence:'c'}
  const entries = [rice, salad, dinner]
  const dishes = [rice, salad]
  expect(removeMealGroup(entries, [rice])).toBe(entries)
  expect(removeMealGroup(entries, [rice, {...salad}])).toBe(entries)
  const removed = removeMealGroup(entries, dishes)
  expect(removed).toEqual([dinner])
  expect(restoreMealGroup(removed, dishes)).toEqual([dinner, rice, salad])
  const newLunch = {...rice, occurrence:'new', recipeId:'soup'}
  const restored = restoreMealGroup([dinner,newLunch],dishes)
  expect(restored.map(e => e.recipeId)).toEqual(['rice','soup','rice','salad'])
  expect(new Set(restored.map(e=>e.id)).size).toBe(4)
  expect(restoreMealGroup(restored, dishes)).toEqual(restored)
})

describe('whole meal servings', () => {
  const first: MealPlanEntry = {id:'a', occurrence:'one', date:'2026-12-31', mealSlot:'lunch', recipeId:recipe.id, servings:2}
  const second = {...first, id:'b', occurrence:'two', servings:3}
  it('sets one count per dish, rescales groceries and restores different starting values', () => {
    const dishes = [first,second]
    const changes = mealServingChanges(dishes,[recipe],4)
    const updated = dishes.map(dish => changes.get(dish) ?? dish)
    expect(updated.map(d => d.servings)).toEqual([4,4])
    expect(groceryForMealPlan(updated,[recipe],inventory)[0].amount).toBe(16)
    const restored = undoMealServings(updated,changes)
    expect(restored).toEqual(dishes)
    expect(groceryForMealPlan(restored,[recipe],inventory)[0].amount).toBe(10)
    expect(undoMealServings([{...updated[0], servings:6}], changes)[0].servings).toBe(6)
  })
  it('keeps completed, skipped and unscaled batches intact, and excludes leftovers from groceries', () => {
    const rows: MealPlanEntry[] = [{...first, status:'cooked'}, {...second,status:'skipped'},
      {...first,id:'c',recipeId:'unknown',servings:0}, {...second,id:'d',leftover:true}]
    const changes = mealServingChanges(rows,[recipe,{...recipe,id:'unknown',servings:0}],5)
    expect(changes.size).toBe(1)
    expect(changes.get(rows[3])?.servings).toBe(5)
    expect(groceryForMealPlan([...changes.values()],[recipe],inventory)).toEqual([])
  })
  it('rejects invalid and unchanged counts', () => {
    for(const count of [0, -2, 1.5, 10001, NaN, 2]) expect(mealServingChanges([first],[recipe],count).size).toBe(0)
  })
})

it('combines missing ingredients for a meal using each serving count and compatible units', () => {
  const rice = {...recipe, id:'rice', ingredients:[
    {name:'Rice', amount:1, unit:'cup'}, {name:'Oil', amount:1, unit:'tbsp'}]}
  const salad = {...recipe, id:'salad', ingredients:[
    {name:'Oil', amount:3, unit:'tsp'}, {name:'Chicken breast', amount:1, unit:'lb'}]}
  const first: MealPlanEntry = {id:'a',date:'2026-12-31',mealSlot:'lunch',recipeId:'rice',servings:4}
  const side = {...first,id:'b',recipeId:'salad',servings:2}
  const dishes: MealPlanEntry[] = [first,side,{...side,id:'c',leftover:true},
    {...side,id:'d',status:'cooked'}, {...side,id:'e',status:'skipped'},
    {...side,id:'f',recipeId:'quick-no-ingredients'}]
  expect(groceryForMealPlan(dishes,[rice,salad],inventory)).toEqual([
    {name:'Rice',amount:2,unit:'cup',checked:false},
    {name:'Oil',amount:3,unit:'tbsp',checked:false},
  ])
})

describe('saved meal templates', () => {
  const first: MealPlanEntry = {id:'a', occurrence:'old', date:'2026-12-31', mealSlot:'lunch',
    recipeId:'rice', servings:2, status:'cooked'}
  const side: MealPlanEntry = {...first, id:'b', occurrence:'side', recipeId:'salad',
    servings:3, status:'skipped', leftover:true}
  const week = startOfWeek(new Date(2026,11,31))
  it('round trips through template JSON and reuses all dishes independently as pending', () => {
    const template = JSON.parse(JSON.stringify(templateFromMeal('  Lunch combo  ', [first, side])))
    expect(template.name).toBe('Lunch combo')
    expect(isMealTemplate(template)).toBe(true)
    const copies = dishesFromTemplate(template,'2027-01-01','dinner')
    expect(copies).toMatchObject([
      {recipeId:'rice',servings:2,date:'2027-01-01',mealSlot:'dinner'},
      {recipeId:'salad',servings:3,date:'2027-01-01',mealSlot:'dinner',leftover:true},
    ])
    expect(copies.every(e=>!e.status && !e.completion)).toBe(true)
    const all = [first,side,...copies,...dishesFromTemplate(template,'2027-01-01','dinner')]
    expect(new Set(all.map(e=>e.occurrence)).size).toBe(6)
    expect(new Set(all.map(e=>e.id)).size).toBe(6)
  })
  it('never applies a meal as a replacement week or mistakes an old one-meal week for a meal', () => {
    const entries = [first, side]
    expect(applyMealPlanTemplate(entries,templateFromMeal('Meal',entries),week)).toBe(entries)
    const legacy = mealPlanTemplateFromWeek('week','Week',[first],week)
    expect(isMealTemplate(legacy)).toBe(false)
    expect(dishesFromTemplate(legacy,first.date,'lunch')).toEqual([])
  })
})

describe('repeat week feedback', () => {
  const monday = new Date(2027, 0, 4)
  const dish: MealPlanEntry = { id: 'a', recipeId: 'oats', date: '2027-01-08', mealSlot: 'breakfast', servings: 1 }
  it('opens the earliest copied day and counts meals rather than dishes', () => {
    const tuesday = { ...dish, date: '2027-01-05', id: 'b' }
    expect(weekRepeatSummary([dish, tuesday, { ...tuesday, id: 'c' }], 3, monday))
      .toEqual({ firstDay: 1, message: '2 meals copied · 1 already planned' })
  })
  it('explains when the destination has no matching openings', () => {
    expect(weekRepeatSummary([], 1, monday)).toEqual({
      firstDay: -1, message: 'Nothing copied. All matching slots are already planned.',
    })
  })
})
