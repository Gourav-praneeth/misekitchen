import { afterEach, expect, it, vi } from 'vitest'
import { demoKey, readDemo, reminderStorageKey } from './sessionStorage'
import { recipeDraftKey } from './recipeDraft'

afterEach(() => vi.unstubAllGlobals())

it('keeps legacy kitchen data out of cloud demos and demo data out of new accounts', () => {
  const key = 'mise-grocery-v1'
  const stored = new Map([[key, 'legacy'], [demoKey(key, true), 'demo']])
  vi.stubGlobal('localStorage', { getItem: (k: string) => stored.get(k) })
  expect(readDemo(key, true, true)).toBeNull()
  expect(readDemo(key, true, false)).toBe('demo')
  expect(readDemo(key, false, false)).toBe('legacy')
})

it('isolates reminders by user and recipe drafts by user and kitchen', () => {
  expect(new Set(['A','B',undefined].map(user => reminderStorageKey(user, true))).size).toBe(3)
  const scopes = [['A','home'],['A','shared'],['B','shared']].map(([user, kitchen]) => JSON.stringify([user,kitchen,false]))
  expect(new Set(scopes.map(scope => recipeDraftKey(scope, 'new'))).size).toBe(3)
})
