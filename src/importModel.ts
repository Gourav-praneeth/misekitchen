import type { Recipe, RecipeIngredient } from './types'

export const fields = {
  name: 'Recipe name',
  description: 'Description',
  ingredients: 'Ingredients',
  instructions: 'Instructions',
  servings: 'Original servings',
  yield: 'Yield',
  prep: 'Prep time',
  cook: 'Cook time',
  total: 'Total time',
  cuisine: 'Cuisine',
  tags: 'Dietary labels & tags',
  nutrition: 'Nutrition (include units)',
  basis: 'Nutrition basis',
  image: 'Image URL',
}
export type Details = Record<keyof typeof fields, string> & {
  creator?: string
  videoUrl?: string
  url: string
  key: string
  title: string
  review: string[]
}
export function blank(url: string): Details {
  return {
    ...Object.fromEntries(Object.keys(fields).map((k) => [k, ''])),
    url,
    key: '',
    title: '',
    review: [] as string[],
  } as Details
}
export function cleanLink(raw: string) {
  try {
    const u = new URL(raw)
    if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password || u.port || raw.length > 2048) return ''
    for (const key of [...u.searchParams.keys()])
      if (/^(utm_|fbclid$|gclid$|mc_[ce]id$)/i.test(key)) u.searchParams.delete(key)
    u.searchParams.sort()
    return u.href
  } catch {
    return ''
  }
}
export function matches<T extends Recipe>(d: Details, recipes: T[]) {
  return recipes.filter(
    (r) =>
      r.sourceUrl &&
      cleanLink(r.sourceUrl) === cleanLink(d.url) &&
      (!r.details?.key || !d.key || r.details.key === d.key || r.details.title.toLowerCase() === d.title.toLowerCase()),
  )
}
export function mergeDetails(old: Details, next: Details) {
  const result = { ...old, ...next }
  for (const k of Object.keys(fields) as (keyof typeof fields)[]) if (!next[k].trim()) result[k] = old[k]
  return result
}
const fractions: Record<string, number> = {
  '½': 0.5,
  '⅓': 1 / 3,
  '⅔': 2 / 3,
  '¼': 0.25,
  '¾': 0.75,
  '⅛': 0.125,
  '⅜': 0.375,
  '⅝': 0.625,
  '⅞': 0.875,
  '⅕': 0.2,
  '⅙': 1 / 6,
}
export function parseLine(original: string): RecipeIngredient {
  const m = original.match(/^(?:(\d+)\s+)?\d+[/⁄]\d+|^(?:\d+\s*)?[½⅓⅔¼¾⅛⅜⅝⅞⅕⅙]|^(?:\d*\.)?\d+/)
  const token = m?.[0] || ''
  const [a, b] = token.split(/[/⁄]/)
  const fraction = fractions[token.slice(-1)]
  const amount = fraction
    ? Number(token.slice(0, -1)) + fraction
    : b
      ? Number(m?.[1] || 0) + Number(a.trim().split(/\s+/).pop()) / Number(b)
      : Number(token)
  const rest = original.slice(token.length).trim()
  const unit = rest.match(
    /^(cups?|tablespoons?|teaspoons?|tbsps?|tsps?|ml|l|kg|mg|g|grams?|kilograms?|oz|ounces?|lbs?|pounds?|cloves?|slices?|cans?|bunches|bunch|pinch|sprigs?|liters?)\b\.?\s*/i,
  )?.[0]
  const measured =
    amount > 0 &&
    amount <= 1e9 &&
    Number.isFinite(amount) &&
    !!rest &&
    !/^([-–—×x/⁄+\d.,]|to\b|or\b)/i.test(rest) &&
    (!/^[a-z]/i.test(original.slice(token.length)) || !!unit)
  const name =
    rest
      .slice(unit?.length || 0)
      .replace(/^\([^)]*\)\s*/, '')
      .replace(/^of\s+/i, '')
      .split(/,|\s+to taste\b|\s+as needed\b|\s*\(/i)[0]
      .trim() ||
    rest ||
    original
  return {
    name,
    original,
    amount: measured ? amount : 0,
    unit: measured ? unit?.trim() || 'item' : 'as needed',
    prefix: measured ? token : undefined,
  }
}
export function scaleFor(recipe: Recipe, count: number) {
  return recipe.servings && count ? count / recipe.servings : 1
}
export function scaled(i: RecipeIngredient, scale: number) {
  return Number((i.amount * scale).toPrecision(12))
}
export function lineText(i: RecipeIngredient, scale: number) {
  if (i.original)
    return scale === 1 || !i.prefix ? i.original : String(scaled(i, scale)) + i.original.slice(i.prefix.length)
  return [scaled(i, scale), i.unit, i.name].join(' ')
}
function minutes(s: string) {
  if (/^\d+$/.test(s)) return Number(s) <= 1e7 ? Number(s) : 0
  const m = s.match(/^(?:(\d+)\s*h(?:ours?|rs?)?\s*)?(?:(\d+)\s*m(?:in(?:ute)?s?)?)?$/i)
  const total = Number(m?.[1] || 0) * 60 + Number(m?.[2] || 0)
  return total <= 1e7 ? total : 0
}
export function fromDetails(d: Details, id: string, old?: Recipe): Recipe {
  const ingredients: RecipeIngredient[] = []
  let group = ''
  for (const line of d.ingredients
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean)) {
    if (line.startsWith('# ')) {
      group = line.slice(2)
      continue
    }
    ingredients.push({ ...parseLine(line), group })
  }
  return {
    id,
    source: 'user',
    sourceUrl: d.url,
    details: d,
    imageUrl: cleanLink(d.image) || null,
    name: d.name.trim() || d.title || new URL(d.url).hostname,
    description: d.description,
    servings: Number(d.servings) || 0,
    time: minutes(d.total) || (minutes(d.prep) && minutes(d.cook) ? minutes(d.prep) + minutes(d.cook) : 0),
    protein: 0,
    ingredients,
    instructions: d.instructions
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean),
    accent: old?.accent || '#678669',
    emoji: old?.emoji || 'auto',
  }
}
