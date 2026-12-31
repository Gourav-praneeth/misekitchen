import type { GroceryItem, GroceryStaple, GroceryStapleGroup, InventoryItem, MealPlanEntry, MealPlanTemplate, Recipe } from './types'

export type KitchenCollection = 'inventory' | 'grocery' | 'staples' | 'recipes' | 'mealPlan' | 'mealPlanTemplates'
export type ForcedCollectionVersions = Partial<Record<KitchenCollection, number>>

export type CollaborativeKitchenSnapshot = {
  inventory: InventoryItem[]
  grocery: GroceryItem[]
  stapleGroups: GroceryStapleGroup[]
  staples: GroceryStaple[]
  recipes: Recipe[]
  mealPlan: MealPlanEntry[]
  mealPlanTemplates: MealPlanTemplate[]
}

export type KitchenFingerprints = Record<KitchenCollection, string>

function rowIdentity(row: { id?: string; name?: string; unit?: string }) {
  return String(row.id || `${row.name || ''}:${row.unit || ''}`)
}

function mergePendingRows<T extends { id?: string; name?: string; unit?: string }>(latest: T[], pending: T[], cached?: T[]) {
  const latestById = new Map(latest.map((row) => [rowIdentity(row), row]))
  const pendingById = new Map(pending.map((row) => [rowIdentity(row), row]))
  const cachedById = new Map((cached || []).map((row) => [rowIdentity(row), row]))
  const ids = new Set([...latestById.keys(), ...pendingById.keys(), ...cachedById.keys()])

  return [...ids].flatMap((id) => {
    const cloudRow = latestById.get(id)
    const pendingRow = pendingById.get(id)
    const cachedRow = cachedById.get(id)

    // Without a cached baseline we cannot distinguish an intentional local
    // deletion from a row another member added while this device was offline.
    // Preserve both sides and let an explicit later action remove the row.
    if (!cached) return pendingRow ? [pendingRow] : cloudRow ? [cloudRow] : []

    // Rows that existed in the local baseline and disappeared from the pending
    // snapshot were intentionally removed on this device.
    if (cachedRow && !pendingRow) return []

    // A local edit wins over a concurrent cloud edit. If the pending row is
    // unchanged from the cached baseline, prefer the latest cloud version —
    // including a remote deletion represented by no cloud row.
    if (pendingRow && cachedRow) {
      if (JSON.stringify(pendingRow) === JSON.stringify(cachedRow)) return cloudRow ? [cloudRow] : []
      return [pendingRow]
    }

    // A row absent from the cached baseline is a new local or remote addition.
    return pendingRow ? [pendingRow] : cloudRow ? [cloudRow] : []
  })
}

// A template contains the entire meal or week. Never apply a stale edit
// or deletion over another member's newer version.
export function templateConflicts(latest: MealPlanTemplate[], pending: MealPlanTemplate[], cached?: MealPlanTemplate[]) {
  const versions = (rows: MealPlanTemplate[]) =>
    new Map(rows.map(row => [row.id, JSON.stringify([row.name, row.entries])]))
  const cloud = versions(latest)
  const local = versions(pending)
  const base = versions(cached ?? [])
  return new Set([...new Set([...base.keys(), ...local.keys()])].filter(id =>
    local.get(id) !== base.get(id) && cloud.get(id) !== base.get(id) && local.get(id) !== cloud.get(id)))
}

/** Rebase unsaved local changes onto a newer household snapshot. */
export function rebasePendingKitchen(
  latest: CollaborativeKitchenSnapshot,
  pending: CollaborativeKitchenSnapshot,
  cached?: CollaborativeKitchenSnapshot | null,
): CollaborativeKitchenSnapshot {
  const conflicts = mealConflicts(latest.mealPlan,pending.mealPlan,cached?.mealPlan)
  const staleTemplates = templateConflicts(latest.mealPlanTemplates, pending.mealPlanTemplates, cached?.mealPlanTemplates)
  const templates = mergePendingRows(latest.mealPlanTemplates, pending.mealPlanTemplates, cached?.mealPlanTemplates)
  const merged = mergePendingRows(latest.mealPlan,pending.mealPlan,cached?.mealPlan)
  return {
    inventory: mergePendingRows(latest.inventory, pending.inventory, cached?.inventory),
    grocery: mergePendingRows(latest.grocery, pending.grocery, cached?.grocery),
    stapleGroups: mergePendingRows(latest.stapleGroups, pending.stapleGroups, cached?.stapleGroups),
    staples: mergePendingRows(latest.staples, pending.staples, cached?.staples),
    recipes: mergePendingRows(latest.recipes, pending.recipes, cached?.recipes),
    mealPlan: [...merged.filter(e=>!conflicts.has(e.id)),...latest.mealPlan.filter(e=>conflicts.has(e.id))],
    mealPlanTemplates: [
      ...templates.filter(t => !staleTemplates.has(t.id)),
      ...latest.mealPlanTemplates.filter(t => staleTemplates.has(t.id)),
    ],
  }
}

// Planner dialogs use row identity to detect stale drafts. A full kitchen
// refresh should only invalidate drafts whose dishes or templates changed.
function plannerVersion(row: MealPlanEntry | MealPlanTemplate) {
  const value = 'mealSlot' in row
    ? { ...row, status: row.status ?? 'pending', leftover: !!row.leftover }
    : row
  // Postgres JSONB can reorder keys in template entries and completions.
  return JSON.stringify(value, (_, item) =>
    item && typeof item === 'object' && !Array.isArray(item)
      ? Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]]))
      : item)
}

export function reconcilePlannerRows<T extends MealPlanEntry | MealPlanTemplate>(previous: T[] | undefined, incoming: T[]): T[] {
  if (!previous?.length) return incoming
  const byId = new Map(previous.map(row => [row.id, row]))
  return incoming.map(row => {
    const prior = byId.get(row.id)
    return prior && plannerVersion(prior) === plannerVersion(row) ? prior : row
  })
}

function stableRows<T extends { id?: string; name?: string }>(rows: T[]) {
  return [...rows].sort((left, right) => String(left.id || left.name || '').localeCompare(String(right.id || right.name || '')))
}

export function kitchenFingerprints(snapshot: CollaborativeKitchenSnapshot): KitchenFingerprints {
  return {
    inventory: JSON.stringify(stableRows(snapshot.inventory)),
    // Emoji, purchase-review details, and creation metadata are presentation or
    // server-owned fields; only fingerprint columns written by saveGrocerySnapshot.
    grocery: JSON.stringify(stableRows(snapshot.grocery.map((item) => ({
      id: item.id, name: item.name, amount: item.amount, unit: item.unit, checked: item.checked, category: item.category,
    })))),
    staples: JSON.stringify({ groups: stableRows(snapshot.stapleGroups), items: stableRows(snapshot.staples) }),
    recipes: JSON.stringify(stableRows(snapshot.recipes)),
    mealPlan: JSON.stringify(stableRows(snapshot.mealPlan)),
    mealPlanTemplates: JSON.stringify(stableRows(snapshot.mealPlanTemplates)),
  }
}

export function changedKitchenCollections(current: KitchenFingerprints, baseline: Partial<KitchenFingerprints>, forceAll = false): KitchenCollection[] {
  return (Object.keys(current) as KitchenCollection[]).filter((collection) => forceAll || current[collection] !== baseline[collection])
}

export function acceptKitchenCollections(baseline: Partial<KitchenFingerprints>, current: KitchenFingerprints, collections: KitchenCollection[]) {
  const next = { ...baseline }
  collections.forEach((collection) => { next[collection] = current[collection] })
  return next
}

export function acceptKitchenSnapshot(baseline: CollaborativeKitchenSnapshot | null, current: CollaborativeKitchenSnapshot, collections: KitchenCollection[]) {
  if (!baseline) return current
  const selected = new Set(collections)
  return {
    inventory: selected.has('inventory') ? current.inventory : baseline.inventory,
    grocery: selected.has('grocery') ? current.grocery : baseline.grocery,
    stapleGroups: selected.has('staples') ? current.stapleGroups : baseline.stapleGroups,
    staples: selected.has('staples') ? current.staples : baseline.staples,
    recipes: selected.has('recipes') ? current.recipes : baseline.recipes,
    mealPlan: selected.has('mealPlan') ? current.mealPlan : baseline.mealPlan,
    mealPlanTemplates: selected.has('mealPlanTemplates') ? current.mealPlanTemplates : baseline.mealPlanTemplates,
  }
}

export function changedSnapshotRows<T extends { id: string }>(current: T[], previous?: T[]) {
  if (!previous) return current
  const baseline = new Map(previous.map((row) => [row.id, JSON.stringify(row)]))
  return current.filter((row) => baseline.get(row.id) !== JSON.stringify(row))
}

export function removedSnapshotRowIds<T extends { id: string }>(current: T[], previous?: T[]) {
  if (!previous) return []
  const currentIds = new Set(current.map((row) => row.id))
  return previous.flatMap((row) => currentIds.has(row.id) ? [] : [row.id])
}

export function forceKitchenCollections(current: ForcedCollectionVersions, collections: KitchenCollection[]) {
  const next = { ...current }
  collections.forEach((collection) => { next[collection] = (next[collection] || 0) + 1 })
  return next
}

export function pendingForcedCollections(current: ForcedCollectionVersions) {
  return (Object.keys(current) as KitchenCollection[]).filter((collection) => Boolean(current[collection]))
}

export function acknowledgeForcedCollections(current: ForcedCollectionVersions, saved: ForcedCollectionVersions) {
  const next = { ...current }
  ;(Object.keys(saved) as KitchenCollection[]).forEach((collection) => {
    if (next[collection] === saved[collection]) delete next[collection]
  })
  return next
}

export function unseenGroceryItemIds(items: GroceryItem[], userId: string, lastSeenAt: string | null, now = Date.now()) {
  const cutoff = lastSeenAt ? new Date(lastSeenAt).getTime() : now
  return new Set(items.flatMap((item) => {
    if (!item.id || !item.createdBy || item.createdBy === userId || !item.createdAt) return []
    return new Date(item.createdAt).getTime() > cutoff ? [item.id] : []
  }))
}

export function retainExistingGroceryItemIds(ids: Set<string>, items: GroceryItem[]) {
  const existingIds = new Set(items.flatMap((item) => item.id ? [item.id] : []))
  return new Set([...ids].filter((id) => existingIds.has(id)))
}

// Slots are shared, so never silently replace a meal that changed while offline.
export function mealConflicts(latest: MealPlanEntry[], pending: MealPlanEntry[], cached?: MealPlanEntry[]) {
  const versions = (entries: MealPlanEntry[]) =>
    new Map(
      entries.map((e) => [
        e.id,
        JSON.stringify([e.recipeId, e.servings, !!e.leftover, e.occurrence, e.status || 'pending', e.completion?.cookedAt]),
      ]),
    )
  const cloud = versions(latest),
    local = versions(pending),
    base = versions(cached || [])
  const conflicts = new Set(
    [...new Set([...cloud.keys(), ...local.keys(), ...base.keys()])].filter((id) => {
      if (!cached && (!local.has(id) || !cloud.has(id))) return false
      return cloud.get(id) !== base.get(id) && local.get(id) !== base.get(id) && cloud.get(id) !== local.get(id)
    }),
  )
  // A move must survive reconciliation as a pair, including chained moves.
  const origins = new Map(cached?.map(e => [e.occurrence || 'legacy:' + e.id, e.id]))
  const moves = pending.flatMap(e => {
    const from = e.occurrence && origins.get(e.occurrence)
    if (!from || from === e.id) return []
    // A concurrent deletion or a move elsewhere can look like the same deletion locally.
    if (!cloud.has(from) && cloud.get(e.id) !== local.get(e.id)) conflicts.add(from)
    return [[from, e.id]]
  })
  // A conflict on any moved dish must also preserve its siblings at the source.
  const groups = new Map<string, string>()
  for (const e of pending) {
    if (!e.transferGroup) continue
    const sibling = groups.get(e.transferGroup)
    if (sibling) moves.push([sibling, e.id])
    else groups.set(e.transferGroup, e.id)
  }
  let size
  do {
    size = conflicts.size
    for (const [from, to] of moves) {
      if (conflicts.has(from) || conflicts.has(to)) conflicts.add(from).add(to)
    }
  } while (size !== conflicts.size)
  return conflicts
}
