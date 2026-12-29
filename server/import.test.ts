import { it, expect, vi } from 'vitest'
import { Readable } from 'node:stream'
import type { IncomingMessage } from 'node:http'
import { extract } from './extract'
import { destination, readPage, publicAddress } from './publicPage'
import handler from '../api/import-recipe'
import { cleanLink, fromDetails, lineText, matches, mergeDetails, scaleFor, parseLine } from '../src/importModel'
import { groceryForMealPlan } from '../src/mealPlanner'
import { mergeGroceryItems } from '../src/inventoryIntelligence'
import { isValidGroceryReviewItem } from '../src/groceryReview'
import { matchRecipes } from '../src/recipeIntelligence'

const url = 'https://example.org/dishes'
const script = (o: unknown) => '<script type="application/ld+json">' + JSON.stringify(o) + '</script>'
const dal = {
  '@type': 'Recipe',
  name: 'Dal',
  recipeIngredient: ['1½ cups rice', 'salt to taste', '1 onion, finely chopped'],
  recipeInstructions: [
    { '@type': 'HowToSection', name: 'Sauce', itemListElement: [{ text: 'Mix.' }] },
    { name: 'Dough', itemListElement: ['Knead.'] },
  ],
  nutrition: { proteinContent: '2 g', servingSize: 'per bowl' },
  recipeYield: '12 muffins',
  prepTime: 'PT1H5M',
}
const rice = { '@type': ['Recipe'], name: 'Rice', recipeIngredient: ['rice'] }
const [d, r] = extract(script({ '@graph': [dal, rice] }), url)
it('keeps ordered sections, original lines and nutrition basis', () => {
  expect(d.instructions).toBe('# Sauce\nMix.\n# Dough\nKnead.')
  expect(d).toMatchObject({
    basis: 'per bowl',
    nutrition: 'protein content: 2 g',
    yield: '12 muffins',
    servings: '',
    prep: '65',
  })
  expect(r.instructions).toBe('')
  expect(extract(script([dal, dal]), url)).toHaveLength(1)
})
it('uses only a matching article and skips navigation', () => {
  const html =
    '<script type="application/ld+json">{</script>' +
    script([rice, dal]) +
    '<article><h2>Rice</h2><h3>Ingredients</h3><p>Do not replace</p><h3>Method</h3><p>Boil.</p><aside><p>Subscribe!</p></aside></article><article><h2>Soup</h2><h3>Method</h3><p>Blend.</p></article>'
  expect(extract(html, url)[0]).toMatchObject({ ingredients: 'rice', instructions: 'Boil.' })
  expect(
    extract(
      '<body><h1>Tea</h1><h2>Ingredients</h2><ul><li>Leaves</li></ul><h2>Directions</h2><p>Steep</p></body>',
      url,
    )[0],
  ).toMatchObject({ name: 'Tea', ingredients: 'Leaves', instructions: 'Steep' })
})
it('keeps batches as written until the original yield is supplied', () => {
  const a = fromDetails(d, 'a')
  expect(scaleFor(a, 4)).toBe(1)
  expect(a.ingredients[2].name).toBe('onion')
  expect(a.ingredients.map((i) => lineText(i, 1))).toEqual(dal.recipeIngredient)
  const b = fromDetails({ ...d, servings: '2' }, 'a')
  const scale = scaleFor(b, 4)
  expect(b.ingredients.map((i) => lineText(i, scale))).toEqual([
    '3 cups rice',
    'salt to taste',
    '2 onion, finely chopped',
  ])
  const needs = groceryForMealPlan(
    [{ id: 'slot', date: '2026-12-29', recipeId: 'a', mealSlot: 'dinner', servings: 4 }],
    [b],
    [],
  )
  expect(needs.map((n) => n.amount)).toEqual([3, 0, 2])
  expect(needs.every(isValidGroceryReviewItem)).toBe(true)
  expect(mergeGroceryItems(needs, [{ name: 'salt', amount: 1, unit: 'tsp', checked: false }])).toHaveLength(4)
  expect(
    matchRecipes(
      [b],
      [
        {
          id: '1',
          name: 'Salt',
          category: 'Pantry',
          quantity: 1,
          location: 'Pantry',
          unit: 'item',
          emoji: '',
          expiresIn: null,
        },
      ],
    )[0].missing,
  ).toHaveLength(2)
})
it.each([
  ['1 1/2 cups rice', 1.5],
  ['½ tsp salt', 0.5],
  ['1–2 onions', 0],
  ['2 or 3 carrots', 0],
  ['1/4 tsp salt', 0.25],
  ['250g rice', 250],
] as const)('parses %s', (s, n) => expect(parseLine(s).amount).toBe(n))
it('matches the publisher dish even after renaming, preserves missing edits', () => {
  const saved = fromDetails({ ...d, name: 'Renamed' }, 'a')
  expect(matches({ ...d, url: url + '?utm_source=mail' }, [saved])).toEqual([saved])
  expect(matches(r, [saved])).toEqual([])
  expect(matches({ ...d, url: url + '?version=2' }, [saved])).toEqual([])
  expect(mergeDetails(d, { ...d, instructions: '' }).instructions).toBe(d.instructions)
})
it.each([
  '127.0.0.1',
  '169.254.169.254',
  '10.0.0.1',
  '192.168.0.9',
  '::ffff:127.0.0.1',
  '::1',
  'fc00::1',
  'fe80::1',
  '100.64.0.1',
  '0.0.0.0',
])('rejects %s', (s) => expect(publicAddress(s)).toBe(false))
it('rejects credentials, other protocols, ports and mixed DNS', async () => {
  for (const link of ['https://user:pass@host', 'file:///tmp', 'https://host:8888']) expect(cleanLink(link)).toBe('')
  await expect(
    destination(url, async () => [
      { address: '8.8.8.8', family: 4 },
      { address: '127.0.0.1', family: 4 },
    ]),
  ).rejects.toThrow()
  expect((await handler.fetch(new Request(url, { method: 'POST' }))).status).toBe(401)
})
const resolve = (s: string) =>
  destination(s, async (h) => [{ address: h === 'example.org' ? '8.8.8.8' : '127.0.0.1', family: 4 }])
function response(statusCode: number, body: string, location = '', type = 'text/html') {
  return Object.assign(Readable.from([Buffer.from(body)]), {
    statusCode,
    headers: { location, 'content-type': type },
  }) as unknown as IncomingMessage
}
it('revalidates every redirect and bounds reader work', async () => {
  const send = vi.fn(async () => response(302, '', 'https://internal.invalid'))
  await expect(readPage(url, send, resolve)).rejects.toThrow('address')
  expect(send).toHaveBeenCalledTimes(1)
  await expect(readPage(url, async () => response(302, '', url), resolve)).rejects.toThrow('redirect')
  await expect(readPage(url, async () => response(200, '123', '', 'image/png'), resolve)).rejects.toThrow('format')
  await expect(readPage(url, async () => response(200, 'a'.repeat(4194305)), resolve)).rejects.toThrow('size')
  await expect(readPage(url, async () => new Promise(() => {}), resolve, 10)).rejects.toThrow('timeout')
  expect((await readPage(url, async () => response(200, 'ok'), resolve)).html).toBe('ok')
})

import { normalizeLegacyGrocery } from '../src/legacyCompatibility'
it('keeps missing quantities through reload', () => {
  const item = { name: 'salt', amount: 0, unit: 'as needed', checked: false }
  expect(normalizeLegacyGrocery([item]).items[0]).toMatchObject(item)
})
it('keeps two text cards separate and ignores a link roundup', () => {
  const card = (dish: string) =>
    '<article><h2>' +
    dish +
    '</h2><h3>Ingredients</h3><p>' +
    dish +
    '</p><h3>Directions</h3><p>Cook ' +
    dish +
    '</p></article>'
  expect(extract(card('Dal') + card('Rice'), url).map((d) => d.ingredients)).toEqual(['Dal', 'Rice'])
  expect(extract('<article><h2>Directions</h2><ul><li><a href="/dal">Dal</a></li></ul></article>', url)).toEqual([])
})
