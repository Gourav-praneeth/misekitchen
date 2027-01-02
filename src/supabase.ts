import { createClient } from '@supabase/supabase-js'
import { changedSnapshotRows, removedSnapshotRowIds, type CollaborativeKitchenSnapshot, type KitchenCollection } from './collaborationSync'
import type { CookingHistoryEntry, DietPreference, FoodIntolerance, FoodPreferences, GroceryItem, GroceryStaple, GroceryStapleGroup, HouseholdActivity, HouseholdFoodMapping, HouseholdInvite, HouseholdMember, HouseholdProduct, HouseholdSummary, InventoryItem, MealPlanEntry, MealPlanTemplate, Recipe, RecipeIngredient, StorageArea } from './types'
import { expirationDateFromDays, legacyExpirationDaysForStorage } from './freshness'
import { defaultStorageAreas } from './storageAreas'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim()
const supabaseKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()

// Read the error before the auth client consumes the redirect fragment.
function consumeExpiredLink() {
  if (typeof window === 'undefined') return false
  const url = new URL(window.location.href)
  const hash = new URLSearchParams(url.hash.slice(1))
  if (![hash, url.searchParams].some(params => params.get('error_code') === 'otp_expired')) return false
  for (const key of ['error', 'error_code', 'error_description']) url.searchParams.delete(key)
  if (hash.get('error_code') === 'otp_expired') url.hash = ''
  window.history.replaceState(window.history.state, '', url)
  return true
}

export const expiredAuthLink = consumeExpiredLink()
export const cloudEnabled = Boolean(supabaseUrl && supabaseKey)
export const supabase = cloudEnabled ? createClient(supabaseUrl, supabaseKey, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
}) : null

export async function getHouseholdId() {
  if (!supabase) return null
  const { data, error } = await supabase.rpc('get_active_household_id')
  if (error) throw error
  return data as string | null
}

export async function loadHouseholds(): Promise<HouseholdSummary[]> {
  if (!supabase) return []
  const { data, error } = await supabase.rpc('list_my_households')
  if (error) throw error
  return (data || []).map((row: Record<string, unknown>) => ({
    id: String(row.id), name: String(row.name), role: row.member_role as HouseholdSummary['role'], memberCount: Number(row.member_count),
  }))
}

export async function loadHouseholdMembers(householdId: string): Promise<HouseholdMember[]> {
  if (!supabase) return []
  const { data, error } = await supabase.rpc('list_household_members', { target_household_id: householdId })
  if (error) throw error
  return (data || []).map((row: Record<string, unknown>) => ({
    userId: String(row.user_id), displayName: String(row.display_name), role: row.member_role as HouseholdMember['role'], joinedAt: String(row.joined_at),
  }))
}

export async function createHouseholdInvite(householdId: string) {
  if (!supabase) throw new Error('Cloud kitchens are not enabled.')
  const { data, error } = await supabase.rpc('create_household_invite', { target_household_id: householdId })
  if (error) throw error
  const invite = data?.[0]
  if (!invite) throw new Error('Invite code could not be created.')
  return { code: String(invite.invite_code), expiresAt: String(invite.expires_at), useCount: 0, maxUses: Number(invite.max_uses || 8) } as HouseholdInvite
}

export async function loadActiveHouseholdInvite(householdId: string): Promise<HouseholdInvite | null> {
  if (!supabase) return null
  const { data, error } = await supabase.rpc('get_active_household_invite', { target_household_id: householdId })
  if (error) throw error
  const invite = data?.[0]
  return invite ? { code: String(invite.invite_code), expiresAt: String(invite.expires_at), useCount: Number(invite.use_count), maxUses: Number(invite.max_uses) } : null
}

export async function revokeHouseholdInvite(householdId: string) {
  if (!supabase) return
  const { error } = await supabase.rpc('revoke_household_invite', { target_household_id: householdId })
  if (error) throw error
}

export async function updateHouseholdMemberRole(householdId: string, userId: string, role: HouseholdMember['role']) {
  if (!supabase) return
  const { error } = await supabase.rpc('set_household_member_role', { target_household_id: householdId, target_user_id: userId, next_role: role })
  if (error) throw error
}

export async function removeHouseholdMember(householdId: string, userId: string) {
  if (!supabase) return
  const { error } = await supabase.rpc('remove_household_member', { target_household_id: householdId, target_user_id: userId })
  if (error) throw error
}

export async function loadHouseholdActivity(householdId: string): Promise<HouseholdActivity[]> {
  if (!supabase) return []
  const { data, error } = await supabase.rpc('list_household_activity', { target_household_id: householdId, activity_limit: 15 })
  if (error) throw error
  return (data || []).map((row: Record<string, unknown>) => ({
    id: String(row.id), actorUserId: row.actor_user_id ? String(row.actor_user_id) : null,
    actorName: String(row.actor_name || 'Mise'), action: String(row.action), entityType: String(row.entity_type),
    entityId: row.entity_type !== 'invite' && row.entity_id ? String(row.entity_id) : null, description: String(row.description), createdAt: String(row.created_at),
  }))
}

export async function setMiseRecipeHidden(householdId: string, recipeId: string, recipeName: string, hidden: boolean) {
  if (!supabase) return
  const { error } = await supabase.rpc('set_mise_recipe_hidden', { target_household_id: householdId, recipe_id: recipeId, recipe_name: recipeName, hidden })
  if (error) throw error
}

export async function joinHousehold(inviteCode: string) {
  if (!supabase) throw new Error('Cloud kitchens are not enabled.')
  const { data, error } = await supabase.rpc('join_household_by_code', { invite_code: inviteCode })
  if (error) throw error
  return data as string
}

export async function setActiveHousehold(householdId: string) {
  if (!supabase) return
  const { error } = await supabase.rpc('set_active_household', { target_household_id: householdId })
  if (error) throw error
}

export async function renameHousehold(householdId: string, name: string) {
  if (!supabase) return
  const { error } = await supabase.rpc('rename_household', { target_household_id: householdId, next_name: name })
  if (error) throw error
}

export async function loadFoodPreferences(userId: string): Promise<FoodPreferences> {
  if (!supabase) return { diet: '', intolerances: [], excludedIngredients: [] }
  const { data, error } = await supabase
    .from('profiles')
    .select('diet,intolerances,excluded_ingredients')
    .eq('id', userId)
    .single()
  if (error) throw error
  return {
    diet: (data.diet || '') as DietPreference | '',
    intolerances: (data.intolerances || []) as FoodIntolerance[],
    excludedIngredients: (data.excluded_ingredients || []) as string[],
  }
}

export async function saveFoodPreferences(userId: string, preferences: FoodPreferences) {
  if (!supabase) return
  const { error } = await supabase.from('profiles').update({
    diet: preferences.diet || null,
    intolerances: preferences.intolerances,
    excluded_ingredients: preferences.excludedIngredients,
  }).eq('id', userId)
  if (error) throw error
}

export class KitchenAccessLost extends Error {}

export async function loadCloudKitchen(householdId: string) {
  if (!supabase) return { inventory: [], grocery: [], stapleGroups: [], staples: [], recipes: [], mealPlan: [], mealPlanTemplates: [], cookingHistory: [], productMemory: [], storageAreas: defaultStorageAreas, hiddenMiseRecipeIds: [], name: '', initialized: false }
  const [inventoryResult, groceryResult, stapleGroupResult, stapleResult, recipeResult, mealPlanResult, templateResult, cookingHistoryResult, productMemoryResult, householdResult, storageAreaResult] = await Promise.all([
    supabase.from('inventory_items').select('*').eq('household_id', householdId).order('name'),
    supabase.from('grocery_items').select('*').eq('household_id', householdId).order('name'),
    supabase.from('grocery_staple_groups').select('*').eq('household_id', householdId).order('sort_order'),
    supabase.from('grocery_staples').select('*').eq('household_id', householdId).order('sort_order'),
    supabase.from('household_recipes').select('*').eq('household_id', householdId).order('name'),
    supabase.from('meal_plan_entries').select('*').eq('household_id', householdId).order('plan_date'),
    supabase.from('meal_plan_templates').select('*').eq('household_id', householdId).order('updated_at', { ascending: false }),
    supabase.from('cooking_history').select('*').eq('household_id', householdId).order('cooked_at', { ascending: false }).limit(100),
    supabase.from('household_products').select('*').eq('household_id', householdId).order('updated_at', { ascending: false }),
    supabase.from('households').select('name,initialized,hidden_mise_recipe_ids').eq('id', householdId).single(),
    supabase.from('household_storage_areas').select('*').eq('household_id', householdId).order('sort_order'),
  ])
  if (householdResult.error?.code === 'PGRST116') throw new KitchenAccessLost()
  if (inventoryResult.error) throw inventoryResult.error
  if (groceryResult.error) throw groceryResult.error
  if (stapleGroupResult.error) throw stapleGroupResult.error
  if (stapleResult.error) throw stapleResult.error
  if (recipeResult.error) throw recipeResult.error
  if (mealPlanResult.error) throw mealPlanResult.error
  if (templateResult.error) throw templateResult.error
  // Keep older deployments usable until the cooking-history migration is run.
  if (cookingHistoryResult.error && !['42P01', 'PGRST205'].includes(cookingHistoryResult.error.code || '')) throw cookingHistoryResult.error
  // Keep older deployments usable until the household-product memory migration is run.
  if (productMemoryResult.error && !['42P01', 'PGRST205'].includes(productMemoryResult.error.code || '')) throw productMemoryResult.error
  if (householdResult.error) throw householdResult.error
  const storageAreasUnavailable = storageAreaResult.error && ['42P01', 'PGRST205'].includes(storageAreaResult.error.code || '')
  if (storageAreaResult.error && !storageAreasUnavailable) throw storageAreaResult.error
  return {
    inventory: (inventoryResult.data || []).map((row) => ({
      id: row.id, name: row.name, emoji: row.emoji, quantity: Number(row.quantity), unit: row.unit,
      category: row.category, location: row.location, expiresIn: row.expires_in,
      expiresOn: row.expires_on || expirationDateFromDays(row.expires_in),
      barcode: row.barcode || null, brand: row.brand || null, productImageUrl: row.product_image_url || null,
      packageAmount: row.package_amount === null ? null : Number(row.package_amount), packageUnit: row.package_unit || null,
      productSource: row.product_source || null,
      foodGroup: row.food_group || undefined, storageAreaId: row.storage_area_id || undefined,
      freshnessPolicy: row.freshness_policy || undefined,
    })) as InventoryItem[],
    grocery: (groceryResult.data || []).map((row) => ({
      id: row.id, name: row.name, amount: Number(row.amount), unit: row.unit, checked: row.checked,
      category: row.category || undefined,
      createdAt: row.created_at || null, createdBy: row.created_by || null,
    })) as GroceryItem[],
    stapleGroups: (stapleGroupResult.data || []).map((row) => ({
      id: row.id, name: row.name, sortOrder: Number(row.sort_order),
    })) as GroceryStapleGroup[],
    staples: (stapleResult.data || []).map((row) => ({
      id: row.id, groupId: row.group_id, name: row.name, amount: Number(row.amount), unit: row.unit, sortOrder: Number(row.sort_order),
    })) as GroceryStaple[],
    recipes: (recipeResult.data || []).map((row) => ({
      id: row.id, lastUsed:row.last_used ?? undefined, name: row.name, description: row.description, time: row.time_minutes ?? 0, details: row.import_details ?? undefined, revision: row.import_details ? row.updated_at : undefined,
      servings: row.servings ?? 0, protein: Number(row.protein_grams), accent: row.accent,
      emoji: row.emoji, ingredients: row.ingredients as RecipeIngredient[],
      instructions: row.instructions as string[], source: (row.recipe_source || 'user') as Recipe['source'],
      externalId: row.external_id, sourceUrl: row.source_url, imageUrl: row.image_url,
    })) as Recipe[],
    mealPlan: (mealPlanResult.data || []).map((row) => ({
      id: row.id, date: row.plan_date, recipeId: row.recipe_id,
      servings: Number(row.servings), mealSlot: row.meal_slot,
      ...(row.leftover ? { leftover: true } : {}),
      occurrence: row.occurrence ?? undefined, status: row.meal_status ?? 'pending',
      completion: row.completion ?? undefined,
    })) as MealPlanEntry[],
    mealPlanTemplates: (templateResult.data || []).map((row) => ({
      id: row.id, name: row.name, entries: row.entries,
    })) as MealPlanTemplate[],
    cookingHistory: (cookingHistoryResult.data || []).map((row) => ({
      id: row.id, recipeId: row.recipe_id, recipeName: row.recipe_name, recipeEmoji: row.recipe_emoji,
      servings: Number(row.servings), timeMinutes: Number(row.time_minutes), cookedAt: row.cooked_at,
      cookedByUserId: row.cooked_by_user_id, cookedByName: row.cooked_by_name || 'Kitchen member',
    })) as CookingHistoryEntry[],
    productMemory: (productMemoryResult.data || []).map((row) => ({
      barcode: row.barcode, name: row.name, emoji: row.emoji, unit: row.unit,
      category: row.category, location: row.location, brand: row.brand || null,
      productImageUrl: row.product_image_url || null,
      packageAmount: row.package_amount === null ? null : Number(row.package_amount),
      packageUnit: row.package_unit || null, productSource: 'household',
      foodGroup: row.food_group || undefined, storageAreaId: row.storage_area_id || undefined,
      freshnessPolicy: row.freshness_policy || undefined,
    })) as HouseholdProduct[],
    storageAreas: storageAreasUnavailable || !storageAreaResult.data?.length ? defaultStorageAreas : (storageAreaResult.data || []).map((row) => ({
      id: row.id, name: row.name, condition: row.condition, sortOrder: Number(row.sort_order), archivedAt: row.archived_at || null,
    })) as StorageArea[],
    hiddenMiseRecipeIds: (householdResult.data.hidden_mise_recipe_ids || []) as string[],
    name: String(householdResult.data.name),
    initialized: Boolean(householdResult.data.initialized),
  }
}

export async function loadRememberedProduct(householdId: string, barcode: string): Promise<HouseholdProduct | null> {
  if (!supabase) return null
  const { data, error } = await supabase
    .from('household_products')
    .select('*')
    .eq('household_id', householdId)
    .eq('barcode', barcode)
    .maybeSingle()
  // Let a deployment remain usable until the optional memory migration is applied.
  if (error && ['42P01', 'PGRST205'].includes(error.code || '')) return null
  if (error) throw error
  if (!data) return null
  return {
    barcode: data.barcode,
    name: data.name,
    emoji: data.emoji,
    unit: data.unit,
    category: data.category,
    location: data.location,
    brand: data.brand || null,
    productImageUrl: data.product_image_url || null,
    packageAmount: data.package_amount === null ? null : Number(data.package_amount),
    packageUnit: data.package_unit || null,
    productSource: 'household',
    foodGroup: data.food_group || undefined,
    storageAreaId: data.storage_area_id || undefined,
    freshnessPolicy: data.freshness_policy || undefined,
  } as HouseholdProduct
}

export async function saveCookingHistoryEntry(householdId: string, entry: CookingHistoryEntry) {
  if (!supabase) return
  const { error } = await supabase.from('cooking_history').insert({
    household_id: householdId, id: entry.id, recipe_id: entry.recipeId, recipe_name: entry.recipeName,
    recipe_emoji: entry.recipeEmoji, servings: entry.servings || null, time_minutes: entry.timeMinutes,
    cooked_at: entry.cookedAt, cooked_by_user_id: entry.cookedByUserId, cooked_by_name: entry.cookedByName,
  })
  if (error) throw error
}

export async function deleteCookingHistoryEntry(householdId: string, entryId: string) {
  if (!supabase) return
  const { error } = await supabase.from('cooking_history').delete().eq('household_id', householdId).eq('id', entryId)
  if (error) throw error
}

async function deleteSnapshotRows(table: string, householdId: string, currentIds: string[], previousIds?: string[]) {
  if (!supabase) return
  // Initial setup has no deletion baseline. Another member may have
  // already added rows while this device was loading the kitchen.
  if (!previousIds) return
  const removedIds = removedSnapshotRowIds(currentIds.map(id => ({ id })), previousIds.map(id => ({ id })))
  if (!removedIds.length) return
  const { error } = await supabase.from(table).delete().eq('household_id', householdId).in('id', removedIds)
  if (error) throw error
}

function slotVersion(e?: MealPlanEntry) {
  return e
    ? {
        recipeId: e.recipeId,
        servings: e.servings,
        ...(e.leftover ? { leftover: true } : {}),
        occurrence: e.occurrence ?? null,
        status: e.status || 'pending',
        completedAt: e.completion?.cookedAt ?? null,
      }
    : null
}

export const plannerUpgradeMessage = 'Leftovers need a kitchen database update. Your changes are pending on this device.'

async function saveMealWorkspace(
  kitchen: string,
  next: CollaborativeKitchenSnapshot,
  previous: CollaborativeKitchenSnapshot | null | undefined,
  selected: Set<KitchenCollection>,
  forced: Set<KitchenCollection>,
) {
  if (!supabase) return
  // Undo can restore a deleted import. Only insert absent rows, never
  // overwrite an imported recipe during reconnect or a forced snapshot.
  if (selected.has('recipes') && forced.has('recipes')) {
    const restored = next.recipes.filter(r=>r.details && !previous?.recipes.some(p=>p.id===r.id))
    for(const recipe of restored)await persistImport(kitchen,recipe)
  }
  // Undo schedules a save even when fingerprints match. The queue already
  // advanced previous to the last successful write, so only send row deltas.
  const old = new Map(previous?.mealPlan.map((e) => [e.id, e]))
  const slots = selected.has('mealPlan')
    ? [
        ...changedSnapshotRows(next.mealPlan, previous?.mealPlan).map((e) => ({
          id: e.id,
          date: e.date,
          mealSlot: e.mealSlot,
          before: slotVersion(old.get(e.id)),
          after: slotVersion(e),
          completion: e.completion,
        })),
        ...removedSnapshotRowIds(next.mealPlan, previous?.mealPlan).map((id) => ({
          id,
          before: slotVersion(old.get(id)),
          after: null,
        })),
      ]
    : []
  const changes = {
    slots,
    recipes: selected.has('recipes') ? changedSnapshotRows(next.recipes, previous?.recipes).filter(r=>!r.details) : [],
    removedRecipes: selected.has('recipes') ? removedSnapshotRowIds(next.recipes, previous?.recipes) : [],
    templates: selected.has('mealPlanTemplates')
      ? changedSnapshotRows(next.mealPlanTemplates, previous?.mealPlanTemplates)
      : [],
    removedTemplates: selected.has('mealPlanTemplates')
      ? removedSnapshotRowIds(next.mealPlanTemplates, previous?.mealPlanTemplates)
      : [],
  }
  if (!Object.values(changes).some((rows) => rows.length)) return
  // The older workspace RPC accepts unknown JSON fields and would silently
  // count a prepared portion as a fresh cook. Check even on an empty plan.
  if (slots.some(slot => slot.after?.leftover) ||
      changes.templates.some(template => template.entries.some(entry => entry.leftover))) {
    const { error } = await supabase.from('meal_plan_entries').select('leftover').limit(0)
    if (error?.code === '42703' || error?.code === 'PGRST204') throw new Error(plannerUpgradeMessage)
    if (error) throw error
  }
  const touchedTemplates = new Set([...changes.templates.map(t => t.id), ...changes.removedTemplates])
  const priorTemplates = previous?.mealPlanTemplates.filter(t => touchedTemplates.has(t.id)) ?? []
  const { error } = await supabase.rpc('save_meal_workspace', { kitchen, changes: { ...changes, priorTemplates } })
  if (error) throw error
}

export async function markHouseholdInitialized(householdId: string) {
  if (!supabase) return
  const { error } = await supabase.from('households').update({ initialized: true }).eq('id', householdId)
  if (error) throw error
}

export async function saveInventorySnapshot(householdId: string, items: InventoryItem[], previousItems?: InventoryItem[]) {
  if (!supabase) return
  const inventoryRows = (source: InventoryItem[]) => {
    const baseRows = source.map((item) => ({
      household_id: householdId, id: item.id, name: item.name, emoji: item.emoji,
      quantity: 1, unit: 'item', category: item.category, location: item.location,
      expires_in: item.freshnessPolicy === 'none' ? null : legacyExpirationDaysForStorage(item), expires_on: item.freshnessPolicy === 'none' ? null : item.expiresOn || expirationDateFromDays(item.expiresIn),
      food_group: item.foodGroup || null, storage_area_id: item.storageAreaId || null,
      freshness_policy: item.freshnessPolicy || (item.expiresOn || item.expiresIn !== null ? 'tracked' : 'none'),
    }))
    return source.map((item, index) => ({
      ...baseRows[index],
      barcode: item.barcode || null, brand: item.brand || null, product_image_url: item.productImageUrl || null,
      package_amount: item.packageAmount || null, package_unit: item.packageUnit || null, product_source: item.productSource || null,
    }))
  }
  const productRows = inventoryRows(items)
  const previousRows = previousItems ? inventoryRows(previousItems) : undefined
  const upserts = changedSnapshotRows(productRows, previousRows)
  if (upserts.length) {
    let { error } = await supabase.from('inventory_items').upsert(upserts, { onConflict: 'household_id,id' })
    // Keep production saves working while the optional product-identity migration is being applied.
    if (error && ['42703', 'PGRST204'].includes(error.code || '')) {
      const fallbackRows = upserts.map((row) => ({
        household_id: row.household_id, id: row.id, name: row.name, emoji: row.emoji,
        quantity: row.quantity, unit: row.unit, category: row.category, location: row.location,
        expires_in: row.expires_in, expires_on: row.expires_on,
      }))
      const fallback = await supabase.from('inventory_items').upsert(fallbackRows, { onConflict: 'household_id,id' })
      error = fallback.error
    }
    if (error) throw error
  }
  await deleteSnapshotRows('inventory_items', householdId, productRows.map((row) => row.id), previousRows?.map((row) => row.id))
}

export async function saveGrocerySnapshot(householdId: string, items: GroceryItem[], previousItems?: GroceryItem[]) {
  if (!supabase) return
  const rows = items.map((item) => ({
    household_id: householdId,
    id: item.id || `${item.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${item.unit.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    name: item.name, amount: item.amount || null, unit: item.unit, checked: item.checked, category: item.category || undefined,
  }))
  const previousRows = previousItems?.map((item) => ({
    household_id: householdId,
    id: item.id || `${item.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${item.unit.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    name: item.name, amount: item.amount || null, unit: item.unit, checked: item.checked, category: item.category || undefined,
  }))
  const upserts = changedSnapshotRows(rows, previousRows)
  if (upserts.length) {
    let { error } = await supabase.from('grocery_items').upsert(upserts, { onConflict: 'household_id,id' })
    if (error && ['42703', 'PGRST204'].includes(error.code || '')) {
      const fallbackRows = upserts.map((row) => ({
        household_id: row.household_id, id: row.id, name: row.name,
        amount: row.amount, unit: row.unit, checked: row.checked,
      }))
      const fallback = await supabase.from('grocery_items').upsert(fallbackRows, { onConflict: 'household_id,id' })
      error = fallback.error
    }
    if (error) throw error
  }
  await deleteSnapshotRows('grocery_items', householdId, rows.map((row) => row.id), previousRows?.map((row) => row.id))
}

export async function loadGroceryItems(householdId: string): Promise<GroceryItem[]> {
  if (!supabase) return []
  const { data, error } = await supabase.from('grocery_items').select('*').eq('household_id', householdId).order('name')
  if (error) throw error
  return (data || []).map((row) => ({
    id: row.id, name: row.name, amount: Number(row.amount), unit: row.unit, checked: row.checked,
    category: row.category || undefined,
    createdAt: row.created_at || null, createdBy: row.created_by || null,
  }))
}

export async function loadGroceryLastSeen(householdId: string, userId: string) {
  if (!supabase) return null
  const { data, error } = await supabase.from('household_grocery_read_state').select('last_seen_at').eq('household_id', householdId).eq('user_id', userId).maybeSingle()
  if (error && ['42P01', 'PGRST205'].includes(error.code || '')) return null
  if (error) throw error
  return data?.last_seen_at ? String(data.last_seen_at) : null
}

export async function markGrocerySeen(householdId: string, userId: string, seenAt = new Date().toISOString()) {
  if (!supabase) return
  const { error } = await supabase.from('household_grocery_read_state').upsert({ household_id: householdId, user_id: userId, last_seen_at: seenAt }, { onConflict: 'household_id,user_id' })
  if (error && ['42P01', 'PGRST205'].includes(error.code || '')) return
  if (error) throw error
}

export async function loadHouseholdFoodMappings(householdId: string): Promise<HouseholdFoodMapping[]> {
  if (!supabase) return []
  const { data, error } = await supabase.from('household_food_mappings').select('*').eq('household_id', householdId)
  if (error && ['42P01', 'PGRST205'].includes(error.code || '')) return []
  if (error) throw error
  return (data || []).map((row) => ({ normalizedName: row.normalized_name, displayName: row.display_name, emoji: row.emoji, category: row.category, location: row.location, foodGroup: row.food_group || undefined, storageAreaId: row.storage_area_id || undefined, freshnessPolicy: row.freshness_policy || undefined })) as HouseholdFoodMapping[]
}

export async function saveHouseholdFoodMapping(householdId: string, mapping: HouseholdFoodMapping) {
  if (!supabase) return
  const row = {
    household_id: householdId, normalized_name: mapping.normalizedName, display_name: mapping.displayName,
    emoji: mapping.emoji, category: mapping.category, location: mapping.location,
    food_group: mapping.foodGroup || null, storage_area_id: mapping.storageAreaId || null, freshness_policy: mapping.freshnessPolicy || null,
    updated_at: new Date().toISOString(),
  }
  const { error } = await supabase.from('household_food_mappings').upsert(row, { onConflict: 'household_id,normalized_name' })
  if (error && ['42P01', 'PGRST205'].includes(error.code || '')) return
  if (error?.code === 'PGRST204') {
    const legacyRow = {
      household_id: row.household_id, normalized_name: row.normalized_name, display_name: row.display_name,
      emoji: row.emoji, category: row.category, location: row.location, updated_at: row.updated_at,
    }
    const { error: legacyError } = await supabase.from('household_food_mappings').upsert(legacyRow, { onConflict: 'household_id,normalized_name' })
    if (legacyError) throw legacyError
    return
  }
  if (error) throw error
}

export async function saveStorageArea(householdId: string, area: StorageArea) {
  if (!supabase) return
  const row = { household_id: householdId, id: area.id, name: area.name.trim(), condition: area.condition, sort_order: area.sortOrder, archived_at: area.archivedAt || null }
  const { error } = await supabase.from('household_storage_areas').upsert(row, { onConflict: 'household_id,id' })
  if (error && !['42P01', 'PGRST204', 'PGRST205'].includes(error.code || '')) throw error
}

export async function saveStorageAreas(householdId: string, areas: StorageArea[]) {
  await Promise.all(areas.map((area) => saveStorageArea(householdId, area)))
}

export async function recordUnknownFoodTerm(name: string) {
  if (!supabase) return
  const { error } = await supabase.rpc('record_unknown_food_term', { food_name: name })
  if (error && ['42883', 'PGRST202'].includes(error.code || '')) return
  if (error) throw error
}

export async function saveStaplesSnapshot(
  householdId: string,
  groups: GroceryStapleGroup[],
  staples: GroceryStaple[],
  previousGroups?: GroceryStapleGroup[],
  previousStaples?: GroceryStaple[],
) {
  if (!supabase) return
  const groupRows = groups.map((group) => ({ household_id: householdId, id: group.id, name: group.name, sort_order: group.sortOrder }))
  const previousGroupRows = previousGroups?.map((group) => ({ household_id: householdId, id: group.id, name: group.name, sort_order: group.sortOrder }))
  const groupUpserts = changedSnapshotRows(groupRows, previousGroupRows)
  if (groupUpserts.length) {
    const { error } = await supabase.from('grocery_staple_groups').upsert(groupUpserts, { onConflict: 'household_id,id' })
    if (error) throw error
  }
  const stapleRows = staples.map((staple) => ({
    household_id: householdId, id: staple.id, group_id: staple.groupId,
    name: staple.name, amount: staple.amount, unit: staple.unit, sort_order: staple.sortOrder,
  }))
  const previousStapleRows = previousStaples?.map((staple) => ({
    household_id: householdId, id: staple.id, group_id: staple.groupId,
    name: staple.name, amount: staple.amount, unit: staple.unit, sort_order: staple.sortOrder,
  }))
  const stapleUpserts = changedSnapshotRows(stapleRows, previousStapleRows)
  if (stapleUpserts.length) {
    const { error } = await supabase.from('grocery_staples').upsert(stapleUpserts, { onConflict: 'household_id,id' })
    if (error) throw error
  }
  await deleteSnapshotRows('grocery_staples', householdId, stapleRows.map((row) => row.id), previousStapleRows?.map((row) => row.id))
  await deleteSnapshotRows('grocery_staple_groups', householdId, groupRows.map((row) => row.id), previousGroupRows?.map((row) => row.id))
}

export async function saveKitchenSnapshot(
  householdId: string,
  snapshot: CollaborativeKitchenSnapshot,
  collections: KitchenCollection[] = ['inventory', 'grocery', 'staples', 'recipes', 'mealPlan', 'mealPlanTemplates'],
  previous?: CollaborativeKitchenSnapshot | null,
  forcedCollections: KitchenCollection[] = [],
  onSaved?: (collections: KitchenCollection[]) => void,
) {
  const selected = new Set(collections)
  const forced = new Set(forcedCollections)
  const operations: [string, Promise<void>, KitchenCollection[]][] = []
  if (selected.has('inventory')) operations.push([
    'inventory', saveInventorySnapshot(householdId, snapshot.inventory, previous?.inventory), ['inventory'],
  ])
  if (selected.has('grocery')) operations.push([
    'grocery list', saveGrocerySnapshot(householdId, snapshot.grocery, previous?.grocery), ['grocery'],
  ])
  if (selected.has('staples')) operations.push([
    'staples', saveStaplesSnapshot(householdId, snapshot.stapleGroups, snapshot.staples,
      previous?.stapleGroups, previous?.staples), ['staples'],
  ])
  operations.push(['recipes and plans', saveMealWorkspace(householdId, snapshot, previous, selected, forced),
    collections.filter(key => key === 'recipes' || key === 'mealPlan' || key === 'mealPlanTemplates')])
  const results = await Promise.allSettled(operations.map(([, operation]) => operation))
  onSaved?.(results.flatMap((result, index) => result.status === 'fulfilled' ? operations[index][2] : []))
  const failures = results.flatMap((result, index) => result.status === 'rejected'
    ? [`${operations[index][0]}: ${cloudErrorMessage(result.reason)}`]
    : [])
  if (failures.length) throw new Error(`Kitchen sync failed — ${failures.join('; ')}`)
}

function cloudErrorMessage(error: unknown) {
  if (error instanceof Error) return error.message
  if (error && typeof error === 'object') {
    const details = error as Record<string, unknown>
    return [details.message, details.details, details.hint, details.code].filter(Boolean).join(' · ') || 'Unknown cloud error'
  }
  return String(error)
}

export async function submitFeedback(
  householdId: string,
  userId: string,
  category: string,
  message: string,
  context: Record<string, unknown>,
) {
  if (!supabase) throw new Error('Cloud feedback is unavailable.')
  const { error } = await supabase.from('feedback').insert({
    household_id: householdId,
    user_id: userId,
    category,
    message,
    context,
  })
  if (error) throw error
}

// Imports require a confirmed write before advancing to another draft. The
// background snapshot writer skips these rows so it cannot replay a stale edit.
export async function persistImport(kitchen: string, recipe: Recipe, previous?: Recipe) {
  if (!supabase) throw Error('Sign in to save this recipe.')
  const row = {
    household_id: kitchen,
    id: recipe.id,
    name: recipe.name,
    description: recipe.description,
    time_minutes: recipe.time || null,
    servings: recipe.servings || null,
    protein_grams: null,
    accent: recipe.accent,
    emoji: recipe.emoji,
    ingredients: recipe.ingredients,
    instructions: recipe.instructions,
    recipe_source: 'user',
    source_url: recipe.sourceUrl,
    image_url: recipe.imageUrl,
    import_details: recipe.details,
  }
  const table = supabase.from('household_recipes')
  const query = previous
    ? table.update(row).eq('household_id', kitchen).eq('id', recipe.id).eq('updated_at', previous.revision)
    : table.insert(row)
  const { data, error } = await query.select('updated_at').maybeSingle()
  if (error || !data) {
    const { data: current } = await table
      .select('updated_at,import_details')
      .eq('household_id', kitchen)
      .eq('id', recipe.id)
      .maybeSingle()
    // An interrupted response can leave a successful write behind.
    if (
      current &&
      recipe.details &&
      Object.entries(recipe.details).every(
        ([k, v]) => JSON.stringify(current.import_details?.[k]) === JSON.stringify(v),
      )
    )
      return { ...recipe, revision: current.updated_at }
    throw Error(
      current
        ? 'This recipe changed. Reload to compare again or save a separate copy.'
        : 'Could not save. Check your connection and retry.',
    )
  }
  return { ...recipe, revision: data.updated_at }
}
