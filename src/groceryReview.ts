import { mergeGroceryItems } from './inventoryIntelligence'
import type { GroceryItem } from './types'

export type GroceryReviewStatus = 'new' | 'merge-existing' | 'merge-draft'

export function isValidGroceryReviewItem(item: GroceryItem) {
  return Boolean(item.name.trim() && Number.isFinite(item.amount) && (item.amount > 0 || (item.amount===0 && item.unit==="as needed")) && item.unit.trim())
}

export function groceryReviewStatuses(existing: GroceryItem[], drafts: GroceryItem[]): GroceryReviewStatus[] {
  let preview = existing.map((item) => ({ ...item }))

  return drafts.map((item) => {
    const mergesWithExisting = mergeGroceryItems(existing, [item]).length === existing.length
    const next = mergeGroceryItems(preview, [item])
    const status: GroceryReviewStatus = mergesWithExisting
      ? 'merge-existing'
      : next.length === preview.length
        ? 'merge-draft'
        : 'new'
    preview = next
    return status
  })
}

export function cleanGroceryReviewItems(items: GroceryItem[]) {
  return items.map((item) => ({ ...item, name: item.name.trim(), unit: item.unit.trim(), checked: false }))
}

// Ignore display metadata and server-assigned timestamps after a realtime refresh.
export function sameGroceryVersion(a: GroceryItem, b: GroceryItem) {
  return (!a.id || !b.id || a.id === b.id) && a.name === b.name && a.unit === b.unit &&
    a.amount === b.amount && a.checked === b.checked && a.category === b.category
}

export function purchasesChanged(reviewed: GroceryItem[], current: GroceryItem[]) {
  const remaining = [...current]
  if (reviewed.length !== remaining.length) return true
  for (const item of reviewed) {
    const index = remaining.findIndex(row => sameGroceryVersion(item, row))
    if (index < 0) return true
    remaining.splice(index, 1)
  }
  return false
}
