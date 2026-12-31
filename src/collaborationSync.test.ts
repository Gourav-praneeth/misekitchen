import type { MealPlanEntry } from './types'
import { sameMealGroup, transferMealGroup } from "./mealPlanner"
import { describe, expect, it } from 'vitest'
import { acceptKitchenCollections, acceptKitchenSnapshot, acknowledgeForcedCollections, changedKitchenCollections, changedSnapshotRows, forceKitchenCollections, kitchenFingerprints, pendingForcedCollections, rebasePendingKitchen, reconcilePlannerRows, removedSnapshotRowIds, retainExistingGroceryItemIds, unseenGroceryItemIds, type CollaborativeKitchenSnapshot } from './collaborationSync'

const empty: CollaborativeKitchenSnapshot = {
  inventory: [], grocery: [], stapleGroups: [], staples: [], recipes: [], mealPlan: [], mealPlanTemplates: [],
}

describe('household collection synchronization', () => {
  it('saves only the collection that changed', () => {
    const baseline = kitchenFingerprints(empty)
    const current = kitchenFingerprints({ ...empty, grocery: [{ name: 'Milk', amount: 1, unit: 'item', checked: false }] })
    expect(changedKitchenCollections(current, baseline)).toEqual(['grocery'])
  })

  it('treats staple groups and staple rows as one atomic collection', () => {
    const baseline = kitchenFingerprints(empty)
    const current = kitchenFingerprints({ ...empty, stapleGroups: [{ id: 'weekly', name: 'Weekly', sortOrder: 0 }] })
    expect(changedKitchenCollections(current, baseline)).toEqual(['staples'])
  })

  it('ignores grocery presentation metadata that is not persisted', () => {
    const baseline = kitchenFingerprints({ ...empty, grocery: [{ id: 'milk-item', name: 'Milk', amount: 1, unit: 'item', checked: false }] })
    const decorated = kitchenFingerprints({ ...empty, grocery: [{ id: 'milk-item', name: 'Milk', amount: 1, unit: 'item', checked: false, emoji: '🥛', createdAt: '2026-10-16T12:00:00Z' }] })
    expect(changedKitchenCollections(decorated, baseline)).toEqual([])
  })

  it('accepts only successfully saved collections and can force a pending snapshot', () => {
    const baseline = kitchenFingerprints(empty)
    const changed = kitchenFingerprints({ ...empty, inventory: [{ id: 'milk', name: 'Milk', emoji: '🥛', quantity: 1, unit: 'item', category: 'Dairy', location: 'Fridge', expiresIn: 5 }], grocery: [{ name: 'Oats', amount: 1, unit: 'bag', checked: false }] })
    const accepted = acceptKitchenCollections(baseline, changed, ['inventory'])
    expect(changedKitchenCollections(changed, accepted)).toEqual(['grocery'])
    expect(changedKitchenCollections(changed, accepted, true)).toHaveLength(6)
  })

  it('does not treat a remote row reorder as a household change', () => {
    const first = { ...empty, inventory: [
      { id: 'milk', name: 'Milk', emoji: '🥛', quantity: 1, unit: 'item', category: 'Dairy' as const, location: 'Fridge' as const, expiresIn: 5 },
      { id: 'oats', name: 'Oats', emoji: '🌾', quantity: 1, unit: 'item', category: 'Pantry' as const, location: 'Pantry' as const, expiresIn: 90 },
    ] }
    const reordered = { ...first, inventory: [...first.inventory].reverse() }
    expect(changedKitchenCollections(kitchenFingerprints(reordered), kitchenFingerprints(first))).toEqual([])
  })

  it('preserves unrelated concurrent additions by saving only local row deltas', () => {
    const baseline = [{ id: 'milk', name: 'Milk' }]
    const local = [...baseline, { id: 'oats', name: 'Oats' }]
    const remote = [...baseline, { id: 'eggs', name: 'Eggs' }]
    const upserts = changedSnapshotRows(local, baseline)
    const merged = [...remote.filter((row) => !upserts.some((upsert) => upsert.id === row.id)), ...upserts]
    expect(merged.map((row) => row.id).sort()).toEqual(['eggs', 'milk', 'oats'])
    expect(removedSnapshotRowIds(local, baseline)).toEqual([])
  })

  it('does not overwrite a remote edit when the same local row was unchanged', () => {
    const baseline = [{ id: 'milk', name: 'Milk' }]
    const local = [...baseline, { id: 'oats', name: 'Oats' }]
    expect(changedSnapshotRows(local, baseline)).toEqual([{ id: 'oats', name: 'Oats' }])
  })

  it('deletes only rows removed from the local baseline', () => {
    const baseline = [{ id: 'milk' }, { id: 'oats' }]
    const local = [{ id: 'oats' }]
    expect(removedSnapshotRowIds(local, baseline)).toEqual(['milk'])
  })

  it('restores rows against the baseline after an older deletion', () => {
    const rows = [{ id: 'legacy-row', name: 'Legacy row' }]
    expect(changedSnapshotRows(rows, rows)).toEqual([])
    expect(changedSnapshotRows(rows, [])).toEqual(rows)
  })

  it('advances only successfully saved collections in the baseline snapshot', () => {
    const baseline = { ...empty, inventory: [{ id: 'milk', name: 'Milk', emoji: '🥛', quantity: 1, unit: 'item', category: 'Dairy' as const, location: 'Fridge' as const, expiresIn: 5 }] }
    const current = { ...baseline, grocery: [{ id: 'oats', name: 'Oats', amount: 1, unit: 'bag', checked: false }] }
    expect(acceptKitchenSnapshot(baseline, current, ['grocery'])).toEqual(current)
    expect(acceptKitchenSnapshot(baseline, { ...current, inventory: [] }, ['grocery']).inventory).toEqual(baseline.inventory)
  })

  it('keeps a newer forced restore pending when an older save finishes', () => {
    const deletion = forceKitchenCollections({}, ['inventory'])
    const restoration = forceKitchenCollections(deletion, ['inventory'])
    expect(acknowledgeForcedCollections(restoration, deletion)).toEqual(restoration)
    expect(pendingForcedCollections(restoration)).toEqual(['inventory'])
    expect(acknowledgeForcedCollections(restoration, restoration)).toEqual({})
  })

  it('restores a legacy row without removing another member’s concurrent addition', () => {
    const baseline = [{ id: 'legacy-milk', name: 'Milk' }]
    const remoteAfterDeletion = [{ id: 'remote-eggs', name: 'Eggs' }]
    const restoredLocal = [...baseline]
    const restoredRows = changedSnapshotRows(restoredLocal, [])
    const reconciled = [
      ...remoteAfterDeletion.filter((row) => !restoredRows.some((upsert) => upsert.id === row.id)),
      ...restoredRows,
    ]

    expect(reconciled.map((row) => row.id).sort()).toEqual(['legacy-milk', 'remote-eggs'])
    expect(removedSnapshotRowIds(restoredLocal, baseline)).toEqual([])
  })

  it('rebases pending local changes without deleting another member’s new row', () => {
    const cached = { ...empty, grocery: [{ id: 'milk', name: 'Milk', amount: 1, unit: 'item', checked: false }] }
    const pending = { ...cached, grocery: [] }
    const latest = {
      ...cached,
      grocery: [
        ...cached.grocery,
        { id: 'remote-pears', name: 'Pears', amount: 1, unit: 'whole', checked: false },
      ],
    }

    expect(rebasePendingKitchen(latest, pending, cached).grocery).toEqual([
      { id: 'remote-pears', name: 'Pears', amount: 1, unit: 'whole', checked: false },
    ])
  })

  it('keeps remote edits when the pending row was unchanged locally', () => {
    const cached = { ...empty, grocery: [{ id: 'milk', name: 'Milk', amount: 1, unit: 'item', checked: false }] }
    const pending = structuredClone(cached)
    const latest = { ...cached, grocery: [{ ...cached.grocery[0], amount: 2 }] }

    expect(rebasePendingKitchen(latest, pending, cached).grocery[0].amount).toBe(2)
  })

  it('keeps a remote deletion when the offline row was unchanged locally', () => {
    const cached = { ...empty, inventory: [{ id: 'milk', name: 'Milk', emoji: '🥛', quantity: 1, unit: 'item', category: 'Dairy' as const, location: 'Fridge' as const, expiresIn: 7 }] }
    const pending = structuredClone(cached)
    const latest = { ...cached, inventory: [] }

    expect(rebasePendingKitchen(latest, pending, cached).inventory).toEqual([])
  })

  it('keeps an offline edit when another member deleted the same row', () => {
    const cached = { ...empty, grocery: [{ id: 'milk', name: 'Milk', amount: 1, unit: 'item', checked: false }] }
    const pending = { ...cached, grocery: [{ ...cached.grocery[0], amount: 3 }] }
    const latest = { ...cached, grocery: [] }

    expect(rebasePendingKitchen(latest, pending, cached).grocery).toEqual([
      { id: 'milk', name: 'Milk', amount: 3, unit: 'item', checked: false },
    ])
  })

  it('merges independent offline and remote additions', () => {
    const cached = structuredClone(empty)
    const pending = { ...cached, grocery: [{ id: 'local-oats', name: 'Oats', amount: 1, unit: 'bag', checked: false }] }
    const latest = { ...cached, grocery: [{ id: 'remote-milk', name: 'Milk', amount: 1, unit: 'carton', checked: false }] }

    expect(rebasePendingKitchen(latest, pending, cached).grocery.map((item) => item.id).sort()).toEqual(['local-oats', 'remote-milk'])
  })

  it('prefers a local pending edit over a concurrent edit to the same row', () => {
    const cached = { ...empty, grocery: [{ id: 'milk', name: 'Milk', amount: 1, unit: 'item', checked: false }] }
    const pending = { ...cached, grocery: [{ ...cached.grocery[0], amount: 3 }] }
    const latest = { ...cached, grocery: [{ ...cached.grocery[0], amount: 2 }] }

    expect(rebasePendingKitchen(latest, pending, cached).grocery[0].amount).toBe(3)
  })

  it('can force an unchanged legacy collection to save again', () => {
    const fingerprint = kitchenFingerprints(empty)
    const forced = forceKitchenCollections({}, ['grocery'])
    expect(changedKitchenCollections(fingerprint, fingerprint)).toEqual([])
    expect(pendingForcedCollections(forced)).toEqual(['grocery'])
  })

  it('shows new grocery rows only to another household member after their last visit', () => {
    const items = [
      { id: 'own', name: 'Milk', amount: 1, unit: 'item', checked: false, createdBy: 'member-a', createdAt: '2026-10-24T18:00:00Z' },
      { id: 'remote-new', name: 'Oats', amount: 1, unit: 'item', checked: false, createdBy: 'member-b', createdAt: '2026-10-24T18:05:00Z' },
      { id: 'remote-seen', name: 'Eggs', amount: 1, unit: 'item', checked: false, createdBy: 'member-b', createdAt: '2026-10-24T17:45:00Z' },
    ]
    expect([...unseenGroceryItemIds(items, 'member-a', '2026-10-24T18:00:00Z')]).toEqual(['remote-new'])
  })

  it('initializes an existing grocery list as already seen', () => {
    const items = [{ id: 'existing', name: 'Milk', amount: 1, unit: 'item', checked: false, createdBy: 'member-b', createdAt: '2026-10-24T18:00:00Z' }]
    expect([...unseenGroceryItemIds(items, 'member-a', null, new Date('2026-10-24T18:10:00Z').getTime())]).toEqual([])
  })

  it('does not relabel an edited item as new but does label a later re-addition', () => {
    const cutoff = '2026-10-24T18:00:00Z'
    const items = [
      { id: 'edited-existing', name: 'Oat milk', amount: 2, unit: 'cartons', checked: false, createdBy: 'member-b', createdAt: '2026-10-24T17:30:00Z' },
      { id: 'readded-later', name: 'Eggs', amount: 1, unit: 'dozen', checked: false, createdBy: 'member-b', createdAt: '2026-10-24T18:05:00Z' },
    ]

    expect([...unseenGroceryItemIds(items, 'member-a', cutoff)]).toEqual(['readded-later'])
  })

  it('removes deleted rows from the current New grocery state immediately', () => {
    const current = new Set(['deleted-remote', 'still-present'])
    const items = [{ id: 'still-present', name: 'Milk', amount: 1, unit: 'item', checked: false }]

    expect([...retainExistingGroceryItemIds(current, items)]).toEqual(['still-present'])
  })
})

it('protects a concurrently filled slot while recovering unrelated offline meals', () => {
  const a = {id:'a',mealSlot:'lunch' as const,recipeId:'quick-a',date:'2026-12-24',servings:2}
  const b = {...a,id:'b',mealSlot:'dinner' as const}
  const remote = {...a,recipeId:'pizza'}
  const merged = rebasePendingKitchen({...empty,mealPlan:[remote]}, {...empty,mealPlan:[a,b]}, empty)
  expect(merged.mealPlan).toEqual(expect.arrayContaining([remote,b]))
  expect(merged.mealPlan).toHaveLength(2)
})

it('keeps both sides of an offline move together when the destination was filled remotely', () => {
  const source = { id: 'a', occurrence: 'meal', mealSlot: 'lunch' as const, date: '2026-12-25', servings: 2, recipeId: 'rice' }
  const target = {...source, id: 'b', date: '2026-12-26'}
  const remote = {...target, occurrence: 'other', recipeId: 'beans'}
  const cloud = {...empty, mealPlan: [source, remote]}
  const result = rebasePendingKitchen(cloud, {...empty, mealPlan: [target]}, {...empty, mealPlan: [source]})
  expect(result.mealPlan).toEqual(cloud.mealPlan)
})

it('does not duplicate a meal moved to different destinations on two devices', () => {
  const source = {id: 'a', occurrence: 'same', mealSlot: 'lunch' as const, date: '2026-12-25', servings: 2, recipeId: 'rice'}
  const cloud = {...empty, mealPlan: [{...source, id: 'b', date: '2026-12-26'}]}
  const pending = {...empty, mealPlan: [{...source, id: 'c', date: '2026-12-27'}]}
  expect(rebasePendingKitchen(cloud, pending, {...empty, mealPlan: [source]}).mealPlan).toEqual(cloud.mealPlan)
})

it('keeps an offline group move together if a member changes one source dish', () => {
  const rice = {id:'rice', occurrence:'a', mealSlot:'lunch' as const, date:'2026-12-25', servings:2, recipeId:'rice'}
  const salad = {...rice,id:'salad',occurrence:'b',recipeId:'salad'}
  const dishes = [rice,salad]
  const cloud = {...empty, mealPlan:[rice,{...salad, servings:4}]}
  const pending = {...empty, mealPlan:transferMealGroup(dishes, dishes, '2026-12-26', 'lunch', true)}
  expect(rebasePendingKitchen(cloud, pending, {...empty,mealPlan:dishes}).mealPlan).toEqual(cloud.mealPlan)
})

describe('planner dialogs across kitchen refreshes', () => {
  const dinner: MealPlanEntry = { id: 'd', mealSlot: 'dinner', recipeId: 'rice', date: '2026-12-31', servings: 2 } as const
  const lunch = { ...dinner, mealSlot: 'lunch', id: 'l' } as const

  it('keeps dinner open after lunch is deleted and server defaults arrive', () => {
    const rows = reconcilePlannerRows([lunch, dinner], [{ ...dinner, status: 'pending', leftover: false }])
    expect(rows).toHaveLength(1)
    expect(sameMealGroup(rows, [dinner])).toBe(true)
  })

  it('invalidates drafts after actual edits and drops acknowledged transfer metadata', () => {
    for (const edit of [{ servings: 3 }, { leftover: true }, { status: 'skipped' as const }, { id: 'new' }]) {
      expect(sameMealGroup(reconcilePlannerRows([dinner], [{ ...dinner, ...edit }]), [dinner])).toBe(false)
    }
    expect(reconcilePlannerRows([{ ...dinner, transferGroup: 'move' }], [dinner])[0]).toBe(dinner)
  })

  it('ignores template key order but detects a serving change', () => {
    const entry = { dayOffset: 0, mealSlot: 'dinner', servings: 1, recipeId: 'rice' } as const
    const template = { id: 't', name: 'Dinner', entries: [entry] }
    const refreshed = { ...template, entries: [{ servings: 1, dayOffset: 0, recipeId: 'rice', mealSlot: 'dinner' as const }] }
    expect(reconcilePlannerRows([template], [refreshed])[0]).toBe(template)
    refreshed.entries[0].servings++
    expect(reconcilePlannerRows([template], [refreshed])[0]).toBe(refreshed)
  })
})

it('merges offline groceries and a group move with another serving of the same recipe at the destination', () => {
  const oats: MealPlanEntry = { id: 'a', occurrence: 'first', mealSlot: 'lunch', recipeId: 'oats', date: '2026-12-31', servings: 1 }
  const dishes = [oats, { ...oats, id: 'b', occurrence: 'second', recipeId: 'salad', servings: 12 }]
  const date = '2027-01-01'
  const remote = { ...oats, id: 'c', occurrence: 'third', date, servings: 3 }
  const moved = transferMealGroup(dishes, dishes, date, 'lunch', true)
  const lemons = { id: 'lemons', name: 'Lemons', amount: 1, unit: 'item', checked: false }
  const avocados = { ...lemons, id: 'avocados', name: 'Avocados' }
  const result = rebasePendingKitchen(
    { ...empty, mealPlan: [...dishes, remote], grocery: [avocados] },
    { ...empty, mealPlan: moved, grocery: [lemons] },
    { ...empty, mealPlan: dishes },
  )
  expect(result.mealPlan).toHaveLength(3)
  expect(result.mealPlan).toEqual(expect.arrayContaining([...moved, remote]))
  expect(result.grocery).toHaveLength(2)
  expect(result.grocery).toEqual(expect.arrayContaining([lemons, avocados]))
})
