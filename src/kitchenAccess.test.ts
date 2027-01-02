import { expect, it, vi } from 'vitest'
import { forgetKitchen, kitchenStorageKey, membershipRevoked } from './kitchenAccess'

it('only treats an explicit negative membership response as revocation', async () => {
  for (const data of [true, false, null, undefined, []]) {
    expect(await membershipRevoked('a', async () => ({ data, error: null }))).toBe(data === false)
  }
  expect(await membershipRevoked('a', async () => ({ data: false, error: 'offline' }))).toBe(false)
  expect(await membershipRevoked('a', async () => { throw Error('timeout') })).toBe(false)
})

it('removes only the revoked household snapshots for the current account', () => {
  const removeItem = vi.fn()
  const storage = { getItem: (key: string) => JSON.stringify({ householdId: key.includes('pending') ? 'home' : 'shared' }), removeItem }
  forgetKitchen(storage as unknown as Storage, 'alice', 'shared')
  expect(removeItem.mock.calls).toEqual([[kitchenStorageKey('cache', 'alice')]])
  forgetKitchen(storage as unknown as Storage, 'alice', 'home')
  expect(removeItem).toHaveBeenLastCalledWith(kitchenStorageKey('pending', 'alice'))
})
