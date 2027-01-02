// A failed transport or an expired token is not proof that membership was removed.
export async function membershipRevoked(id: string, lookup: (id: string) => PromiseLike<{ data: unknown; error: unknown }>) {
  try {
    const result = await lookup(id)
    return !result.error && result.data === false
  } catch {
    return false
  }
}

export function forgetKitchen(storage: Storage, user: string, kitchen: string) {
  for (const kind of ['cache', 'pending']) {
    const key = kitchenStorageKey(kind, user)
    try {
      if (JSON.parse(storage.getItem(key) || 'null')?.householdId === kitchen) storage.removeItem(key)
    } catch { /* A storage failure must not block closing the kitchen. */ }
  }
}

export function kitchenStorageKey(kind: string, userId: string) {
  return `mise-cloud-${kind}-v1-${userId}`
}
