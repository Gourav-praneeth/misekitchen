import { describe, expect, it } from 'vitest'
import { sameGroceryVersion, purchasesChanged, cleanGroceryReviewItems, groceryReviewStatuses, isValidGroceryReviewItem } from './groceryReview'
import type { GroceryItem } from './types'

const item = (name: string, amount = 1, unit = 'item'): GroceryItem => ({ name, amount, unit, checked: false })

describe('grocery add review', () => {
  it('distinguishes new items, existing-list merges, and duplicate draft merges', () => {
    expect(groceryReviewStatuses(
      [item('Milk', 1, 'cup')],
      [item('milk', 2, 'cups'), item('Apples', 4), item('apples', 6)],
    )).toEqual(['merge-existing', 'new', 'merge-draft'])
  })

  it('requires every visible row to contain a name, positive quantity, and unit', () => {
    expect(isValidGroceryReviewItem(item('Milk', 1, 'cup'))).toBe(true)
    expect(isValidGroceryReviewItem(item('  ', 1, 'cup'))).toBe(false)
    expect(isValidGroceryReviewItem(item('Milk', 0, 'cup'))).toBe(false)
    expect(isValidGroceryReviewItem(item('Milk', 1, '  '))).toBe(false)
  })

  it('trims reviewed values and resets collected state before saving', () => {
    expect(cleanGroceryReviewItems([{ ...item('  Milk  ', 2, ' cups '), checked: true }])).toEqual([
      item('Milk', 2, 'cups'),
    ])
  })
})

describe('shared shopping changes during review', () => {
  const milk = { ...item('Milk'), checked: true, id: 'milk' }
  const lime = { ...item('Lime'), checked: true, id: 'lime' }
  it('stops stale transfers after another person checks, unchecks or edits a row', () => {
    expect(purchasesChanged([milk], [milk, lime])).toBe(true)
    expect(purchasesChanged([milk, lime], [milk])).toBe(true)
    expect(purchasesChanged([milk], [{ ...milk, amount: 2 }])).toBe(true)
    expect(purchasesChanged([milk], [{ ...milk, id: 'other' }])).toBe(true)
  })
  it('accepts reordering and ignores a server timestamp', () => {
    expect(purchasesChanged([milk, lime], [lime, { ...milk, createdAt: '2027-01-01' }])).toBe(false)
    expect([lime, milk].find(row => sameGroceryVersion(milk, row))).toBe(milk)
    expect(sameGroceryVersion(milk, { ...milk, checked: false })).toBe(false)
  })
})
