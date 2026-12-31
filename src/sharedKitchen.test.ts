import { beforeEach, expect, it, vi } from 'vitest'
import { acceptKitchenSnapshot, changedKitchenCollections, kitchenFingerprints, rebasePendingKitchen, type CollaborativeKitchenSnapshot } from './collaborationSync'
import { dishId, transferMeal } from './mealPlanner'

const client = vi.hoisted(() => ({
  rpc: vi.fn(), from: vi.fn(), select: vi.fn(), limit: vi.fn(), upsert: vi.fn(), delete: vi.fn(),
}))
vi.mock('@supabase/supabase-js', () => ({ createClient: () => client }))
vi.stubEnv('VITE_SUPABASE_URL', 'https://example.invalid')
vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'test')
const { saveKitchenSnapshot } = await import('./supabase')
vi.unstubAllEnvs()

const empty: CollaborativeKitchenSnapshot = {
  inventory: [], grocery: [], stapleGroups: [], staples: [], recipes: [], mealPlan: [], mealPlanTemplates: [],
}
const milk = { id: 'milk', name: 'Milk', unit: 'item', amount: 1, checked: false, category: 'Dairy' as const }
const rice = { id: 'rice', occurrence: 'first', recipeId: 'rice', date: '2026-12-30', mealSlot: 'lunch' as const, servings: 2 }
const lunch = { id: 'lunch', name: 'Lunch', entries: [] }
beforeEach(() => {
  vi.clearAllMocks()
  client.from.mockReturnValue(client)
  client.select.mockReturnValue(client)
  client.limit.mockResolvedValue({ error: null })
  client.upsert.mockResolvedValue({ error: null })
  client.rpc.mockResolvedValue({ error: null })
})

it('saves a grocery category change even when the quantity is unchanged', async () => {
  const previous = { ...empty, grocery: [milk] }
  const current = { ...empty, grocery: [{ ...milk, category: 'Other' as const }] }
  const dirty = changedKitchenCollections(kitchenFingerprints(current), kitchenFingerprints(previous))
  expect(dirty).toEqual(['grocery'])
  await saveKitchenSnapshot('k', current, dirty, previous)
  expect(client.upsert.mock.calls[0][0]).toEqual([expect.objectContaining({ category: 'Other' })])
})

it('never deletes unseen household rows during initialization', async () => {
  await saveKitchenSnapshot('k', empty)
  expect(client.delete).not.toHaveBeenCalled()
})

it('sends only the restored grocery row after a delayed deletion', async () => {
  const oats = { ...milk, id: 'oats', name: 'Oats' }
  await saveKitchenSnapshot('k', { ...empty, grocery: [milk, oats] }, ['grocery'],
    { ...empty, grocery: [oats] }, ['grocery'])
  expect(client.upsert.mock.calls[0][0].map((row: typeof milk) => row.id)).toEqual(['milk'])
})

it('keeps concurrent additions and an offline move into the same empty slot', () => {
  const date = '2026-12-31'
  const add = (recipeId: string) => ({ ...rice, id: dishId(date, 'lunch'), occurrence: recipeId, date, recipeId })
  const a = add('a'), b = add('b')
  const moved = transferMeal([rice], rice, date, 'lunch', true, 2, false)
  const result = rebasePendingKitchen({ ...empty, mealPlan: [rice, a] },
    { ...empty, mealPlan: [...moved, b] }, { ...empty, mealPlan: [rice] })
  expect(result.mealPlan.map(e => e.recipeId).sort()).toEqual(['a', 'b', 'rice'])
  expect(result.mealPlan.every(e => e.date === date)).toBe(true)
})

it('queues offline template deletion and restores only that template after a partial save', async () => {
  const dinner = { ...lunch, id: 'dinner', name: 'Dinner' }
  const cached = { ...empty, mealPlanTemplates: [lunch, dinner], mealPlan: [rice] }
  const cloud = { ...cached, mealPlanTemplates: [lunch, { ...dinner, name: 'Updated' }] }
  const pending = { ...cached, mealPlanTemplates: [dinner], grocery: [milk] }
  const next = rebasePendingKitchen(cloud, pending, cached)
  expect(next.mealPlanTemplates).toEqual([cloud.mealPlanTemplates[1]])
  let baseline: CollaborativeKitchenSnapshot = cloud
  client.upsert.mockResolvedValueOnce({ error: new Error('offline') })
  await expect(saveKitchenSnapshot('k', next, ['grocery', 'mealPlanTemplates'], baseline, [],
    saved => { baseline = acceptKitchenSnapshot(baseline, next, saved) })).rejects.toThrow('offline')
  expect(baseline.grocery).toEqual([])
  expect(client.rpc.mock.calls[0][1].changes).toMatchObject({ removedTemplates: ['lunch'], priorTemplates: [lunch] })
  await saveKitchenSnapshot('k', cloud, ['mealPlanTemplates', 'mealPlan'], baseline, ['mealPlanTemplates', 'mealPlan'])
  expect(client.rpc.mock.calls[1][1].changes).toMatchObject({ templates: [lunch], slots: [] })
})

it('keeps a newer shared template over an offline delete and respects remote deletions', () => {
  const cached = { ...empty, mealPlanTemplates: [lunch] }
  const edited = { ...empty, mealPlanTemplates: [{ ...lunch, name: 'New lunch' }] }
  expect(rebasePendingKitchen(edited, empty, cached).mealPlanTemplates).toEqual(edited.mealPlanTemplates)
  expect(rebasePendingKitchen(empty, edited, cached).mealPlanTemplates).toEqual([])
})

it('keeps a leftover pending on an older database while allowing unrelated grocery saves', async () => {
  client.limit.mockResolvedValueOnce({ error: { code: '42703' } })
  const saved = vi.fn()
  const next = { ...empty, mealPlan: [{ ...rice, leftover: true }], grocery: [milk] }
  await expect(saveKitchenSnapshot('k', next, ['mealPlan', 'grocery'], empty, [], saved))
    .rejects.toThrow('Leftovers need a kitchen database update')
  expect(client.select).toHaveBeenCalledWith('leftover')
  expect(client.limit).toHaveBeenCalledWith(0)
  expect(client.rpc).not.toHaveBeenCalled()
  expect(saved).toHaveBeenCalledWith(['grocery'])
  await saveKitchenSnapshot('k', next, ['mealPlan'], empty)
  expect(client.rpc.mock.calls[0][1].changes.slots[0].after.leftover).toBe(true)
})

it('blocks a leftover saved in a template even when no scheduled dishes changed', async () => {
  client.limit.mockResolvedValueOnce({ error: { code: '42703' } })
  const template = { ...lunch, entries: [{ ...rice, dayOffset: 0, leftover: true }] }
  await expect(saveKitchenSnapshot('k', { ...empty, mealPlanTemplates: [template] }, ['mealPlanTemplates'], empty))
    .rejects.toThrow('Leftovers need a kitchen database update')
  expect(client.rpc).not.toHaveBeenCalled()
})
