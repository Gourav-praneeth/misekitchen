import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { initialRecipeDraft, readRecipeDraft, recipeDraftKey, writeRecipeDraft } from './recipeDraft'

describe('recipe draft storage', () => {
  let stored: Map<string, string>
  const key = recipeDraftKey('user-a')

  beforeEach(() => {
    stored = new Map()
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => stored.set(key, value),
      removeItem: (key: string) => stored.delete(key),
    })
  })

  afterEach(() => vi.unstubAllGlobals())

  it('restores every field including unfinished ingredients and quick-add text', () => {
    const draft = {
      name: 'Lemon pasta',
      description: 'Weeknight dinner',
      emoji: '🍝',
      time: '30',
      servings: '4',
      protein: '',
      ingredients: [{ name: 'Pasta', amount: '1.50', unit: 'cup' }, { name: 'Lem', amount: '', unit: 'item' }],
      instructions: 'Boil pasta\nAdd lemon',
      quickIngredientText: '2 cloves garlic\n1 tbsp',
    }
    writeRecipeDraft(key, draft)
    expect(readRecipeDraft(key)).toEqual(draft)
    writeRecipeDraft(key, null)
    expect(readRecipeDraft(key)).toBeNull()
  })

  it('isolates accounts, the guest draft, and separate recipes', () => {
    const keys = [key, recipeDraftKey(), recipeDraftKey('user-b'), recipeDraftKey('user-a', 'a'), recipeDraftKey('user-a', 'b'), recipeDraftKey('user-b', 'a')]
    expect(new Set(keys).size).toBe(keys.length)
    writeRecipeDraft(key, { ...initialRecipeDraft(), name: 'Private draft' })
    for (const otherKey of keys.slice(1)) expect(readRecipeDraft(otherKey)).toBeNull()
  })

  it('ignores invalid JSON, unsupported versions, and invalid ingredient rows', () => {
    const draft = initialRecipeDraft()
    for (const invalid of [
      '{',
      JSON.stringify({ version: 2, draft }),
      JSON.stringify({ version: 1, draft: { ...draft, ingredients: [{ name: 'Rice', amount: 'invalid', unit: 'cup' }] } }),
      JSON.stringify({ version: 1, draft: { ...draft, ingredients: [] } }),
    ]) {
      stored.set(key, invalid)
      expect(readRecipeDraft(key) ?? initialRecipeDraft()).toEqual(draft)
    }
  })
})
