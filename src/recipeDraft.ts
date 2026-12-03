import type { Recipe, RecipeIngredient } from './types'

type DraftIngredient = Omit<RecipeIngredient, 'amount'> & { amount: string }

export type RecipeDraft = {
  name: string
  description: string
  emoji: string
  time: string
  servings: string
  protein: string
  ingredients: DraftIngredient[]
  instructions: string
  quickIngredientText: string
}

const version = 1

export function recipeDraftKey(userId?: string, recipeId?: string) {
  return `mise-recipe-draft-v${version}-${JSON.stringify([userId ?? null, recipeId ?? null])}`
}

export function initialRecipeDraft(recipe?: Recipe): RecipeDraft {
  return {
    name: recipe?.name ?? '',
    description: recipe?.description ?? '',
    emoji: recipe?.emoji ?? '🍳',
    time: String(recipe?.time || 20),
    servings: String(recipe?.servings || 2),
    protein: String(recipe?.protein ?? 0),
    ingredients: recipe?.ingredients.length
      ? recipe.ingredients.map(({ name, amount, unit }) => ({ name, amount: String(amount), unit }))
      : [{ name: '', amount: '1', unit: 'item' }],
    instructions: recipe?.instructions?.join('\n') ?? '',
    quickIngredientText: '',
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isNumberField(value: unknown): value is string {
  return typeof value === 'string' && (value === '' || (value.trim() !== '' && Number.isFinite(Number(value))))
}

export function readRecipeDraft(key: string): RecipeDraft | null {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (!isRecord(stored) || stored.version !== version || !isRecord(stored.draft)) return null
    const { name, description, emoji, time, servings, protein, ingredients, instructions, quickIngredientText } = stored.draft
    if (typeof name !== 'string' || typeof description !== 'string' || typeof emoji !== 'string' ||
      !isNumberField(time) || !isNumberField(servings) || !isNumberField(protein) ||
      typeof instructions !== 'string' || typeof quickIngredientText !== 'string' ||
      !Array.isArray(ingredients) || !ingredients.length) return null
    const rows: DraftIngredient[] = []
    for (const row of ingredients) {
      if (!isRecord(row) || typeof row.name !== 'string' || !isNumberField(row.amount) || typeof row.unit !== 'string') return null
      rows.push({ name: row.name, amount: row.amount, unit: row.unit })
    }
    return { name, description, emoji, time, servings, protein, ingredients: rows, instructions, quickIngredientText }
  } catch {
    return null
  }
}

export function writeRecipeDraft(key: string, draft: RecipeDraft | null) {
  try {
    if (draft) localStorage.setItem(key, JSON.stringify({ version, draft }))
    else localStorage.removeItem(key)
  } catch {
    // Keep the editor usable when browser storage is unavailable.
  }
}
