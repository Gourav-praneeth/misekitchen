import { createContext } from 'react'
export const Catalog = createContext<Record<string, string>>({})
// Coordinate-only SVG subset. Never insert user markup in the document.
export function safeArt(raw: string) {
  if (!raw || raw.length > 32000 || /<\?|<!|&/.test(raw)) return false
  const root = new DOMParser().parseFromString(raw, 'image/svg+xml').documentElement
  if (root.tagName !== 'svg' || root.namespaceURI !== 'http://www.w3.org/2000/svg' || !root.children.length)
    return false
  const nodes = [root, ...root.querySelectorAll('*')]
  return (
    nodes.length <= 160 &&
    nodes.every(
      (node) =>
        /^(svg|g|path|circle|ellipse|rect|polygon|line|polyline)$/.test(node.tagName) &&
        !node.textContent?.trim() &&
        [...node.attributes].every(({ name, value }) => {
          if (name === 'xmlns') return value === 'http://www.w3.org/2000/svg'
          if (name === 'fill' || name === 'stroke') return /^(none|#[\da-f]{3,8})$/i.test(value)
          if (name === 'stroke-linecap' || name === 'stroke-linejoin')
            return /^(round|square|butt|miter|bevel)$/.test(value)
          if (name === 'd') return /^[MmLlHhVvCcSsQqTtAaZzEe\d ,+.\s-]+$/.test(value)
          return (
            /^(viewBox|width|height|points|cx|cy|x|y|x1|x2|y1|y2|rx|ry|r|stroke-width|opacity)$/.test(name) &&
            /^[\d .,+\s-]+$/.test(value)
          )
        }),
    )
  )
}
export const artUrl = (svg: string) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
export const artLabels = [
  'Oats',
  'Salad',
  'Biryani',
  'Curry',
  'Pasta',
  'Eggs',
  'Soup',
  'Toast',
  'Pizza',
  'Pancakes',
  'Rice',
  'Bowl',
]
export function artIndex(name: string) {
  return [
    /oat|porridge|yogurt/,
    /salad|greens/,
    /biryani|biriyani|pulao/,
    /curry|masala|dal\b/,
    /pasta|spaghetti|noodle/,
    /egg|omelet/,
    /soup|stew/,
    /toast|sandwich/,
    /pizza/,
    /pancake|waffle/,
    /rice/,
  ].findIndex((x) => x.test(name.toLowerCase()))
}
