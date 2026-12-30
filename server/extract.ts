import { parseDocument, DomUtils as dom } from 'htmlparser2'
import { blank, cleanLink, type Details } from '../src/importModel.js'

import { Element, Text } from 'domhandler'
type Obj = Record<string, unknown>
const array = (v: unknown): unknown[] => (Array.isArray(v) ? v : v == null ? [] : [v])
const object = (v: unknown): Obj => (v && typeof v === 'object' ? (v as Obj) : {})
const plain = (s: string) => s.replace(/\s+/g, ' ').trim()
function value(v: unknown): string {
  if (Array.isArray(v)) return v.map(value).filter(Boolean).join(', ')
  if (typeof v === 'object') return value(object(v).name)
  if (typeof v !== 'string' && typeof v !== 'number') return ''
  return plain(dom.textContent(parseDocument(String(v))))
}
function lines(v: unknown): string[] {
  return array(v).flatMap((item) => {
    if (typeof item === 'string')
      return item
        .split(/\n|<br\s*\/?\s*>/i)
        .map(value)
        .filter(Boolean)
    const o = object(item)
    return o.itemListElement
      ? [...(o.name ? ['# ' + value(o.name)] : []), ...lines(o.itemListElement)]
      : lines(o.text || o.name)
  })
}
function duration(v: unknown) {
  const s = value(v),
    m = s.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:0S)?$/i)
  return m ? String(Number(m[1] || 0) * 60 + Number(m[2] || 0)) : s
}
function structured(o: Obj, url: string): Details {
  const name = value(o.name),
    image = array(o.image)[0],
    n = object(o.nutrition)
  const y = array(o.recipeYield).map(value)
  const yieldText = y.find((s) => /\D/.test(s)) || y[0] || ''
  const servings = yieldText.match(/^(?:serves?\s*)?([1-9]\d{0,3})(?:\s*(?:servings?|people|portions?))?$/i)?.[1] || ''
  let src = ''
  const raw = value(object(image).url || object(image).contentUrl || image)
  if (raw)
    try {
      src = cleanLink(new URL(raw, url).href)
    } catch {
      /* use illustration */
    }
  return {
    ...blank(url),
    key: value(o['@id'] || o.identifier) || name.toLowerCase(),
    title: name,
    name,
    image: src,
    description: value(o.description),
    yield: yieldText,
    servings,
    prep: duration(o.prepTime),
    cook: duration(o.cookTime),
    total: duration(o.totalTime),
    ingredients: lines(o.recipeIngredient || o.ingredients).join('\n'),
    instructions: lines(o.recipeInstructions).join('\n'),
    cuisine: value(o.recipeCuisine),
    tags: value([o.suitableForDiet, o.keywords, o.recipeCategory]).replace(/https?:\/\/schema.org\//g, ''),
    nutrition:
      typeof o.nutrition === 'string'
        ? value(o.nutrition)
        : Object.entries(n)
            .filter(([k]) => !k.startsWith('@') && k !== 'servingSize')
            .map(([k, v]) => k.replace(/([A-Z])/g, ' $1').toLowerCase() + ': ' + value(v))
            .join('\n'),
    basis: value(n.servingSize || n.name),
  }
}
function parents(e: Element) {
  const list: Element[] = []
  for (let p = e.parent; p && 'name' in p; p = p.parent) list.push(p)
  return list
}
const text = (e: Element) => plain(dom.textContent(e))
function visible(root: Element, url: string) {
  const d = blank(url)
  const prop = (key: string) => dom.findAll((e) => e.attribs.itemprop === key, [root])
  const read = (key: string) =>
    prop(key)
      .map((e) => e.attribs.content || text(e))
      .join('\n')
  d.name = read('name')
  d.description = read('description')
  d.yield = read('recipeYield')
  d.servings = d.yield.match(/^Servings:\s*([1-9]\d{0,3})$/i)?.[1] || ''
  d.cuisine = read('recipeCuisine')
  const directions = dom.findOne(
    (e) => e.name === 'div' && e.attribs.class?.split(' ').includes('jetpack-recipe-directions'),
    [root],
  )
  const instructions = directions ? [directions] : prop('recipeInstructions')
  const method = instructions
    .map((e) =>
      dom
        .innerText(e)
        .split(/\bNotes:/i)[0]
        .split(/[\n\u2028]/)
        .map(plain)
        .filter(Boolean)
        .join('\n'),
    )
    .join('\n')

  let section: 'ingredients' | 'instructions' | undefined
  const parts = { ingredients: [] as string[], instructions: [] as string[] }
  for (const e of dom.findAll((e) => /^(h[1-6]|p|li|strong|b)$/.test(e.name), [root])) {
    if (
      e.name === 'li' &&
      dom.findOne((c) => c.name === 'a', e.children) &&
      dom
        .findAll((c) => c.name === 'a', e.children)
        .map(text)
        .join(' ').length >=
        text(e).length * 0.8
    )
      continue
    const label = text(e)
    if (!label) continue
    if (/^(ingredients?|directions?|instructions?|method|preparation|how to make.*):?$/i.test(label)) {
      section = /^ingredient/i.test(label) ? 'ingredients' : 'instructions'
    } else if (e.name.startsWith('h')) {
      if (section && /^for (the )?/i.test(label)) parts[section].push('# ' + label)
      else {
        section = undefined
        if (!d.name && /^h[12]$/.test(e.name)) d.name = label
      }
    } else if (section && /^(li|p)$/.test(e.name) && !parents(e).some((p) => 'name' in p && p.name === 'li')) {
      if (/^(notes?|nutrition|tips|related|comments?)\b/i.test(label)) section = undefined
      else parts[section].push(...dom.innerText(e).split('\u2028').map(plain).filter(Boolean))
    }
  }
  d.ingredients = read('recipeIngredient') || parts.ingredients.join('\n')
  d.instructions = method || parts.instructions.join('\n')
  d.title = d.name
  d.key = d.name.toLowerCase()
  d.review = ['Found in page text. Check the title, ingredients and step order.']
  return d
}
// Older articles often put a whole ingredient list in one paragraph, then
// switch directly to numbered or imperative paragraphs without a Method label.
function paragraphRecipe(root: Element, url: string) {
  const nodes = root.children.filter((n): n is Element => n instanceof Element)
  const blocks = nodes.map((node) => {
    if (node.name !== 'p') return []
    const rows = dom.innerText(node).split('\u2028').map(plain).filter(Boolean)
    const measured = rows.filter((row) => /^[\d½⅓⅔¼¾⅛⅜⅝⅞][\d./⁄½⅓⅔¼¾⅛⅜⅝⅞]*(?:\s+\d+[/⁄]\d+)?\s+[a-z]/i.test(row))
    return rows.length >= 3 && measured.length >= rows.length * 0.7 ? rows : []
  })
  const index = blocks.findIndex((rows) => rows.length)
  if (index < 1 || blocks.filter((rows) => rows.length).length !== 1) return
  const header = nodes
    .slice(Math.max(0, index - 5), index)
    .reverse()
    .find(
      (node) =>
        /^h[1-4]$/.test(node.name) ||
        (node.name === 'p' && dom.findOne((e) => /^(b|strong)$/.test(e.name), node.children)),
    )
  if (!header) return
  const name = plain(dom.innerText(header).split('\u2028')[0])
  if (!name || name.length > 100 || /^(ingredients?|notes?|tips)\b/i.test(name)) return
  const steps: string[] = []
  const action =
    /^(?:adjust|add|bake|beat|blend|boil|bring|brown|chill|combine|cook|cut|drain|fold|heat|knead|line|make|melt|mix|place|pour|preheat|prepare|reduce|remove|rinse|roll|roast|season|serve|set|sift|slice|spread|stir|transfer|whisk)\b/i
  for (const node of nodes.slice(index + 1)) {
    if (node.name !== 'p') break
    const line = text(node)
    if (!line) continue
    const number = line.match(/^(\d+)[.)]\s+/)
    if (
      number ? Number(number[1]) !== steps.length + 1 : !action.test(line) && !(steps.length && /^\[.+\]$/.test(line))
    )
      break
    steps.push(line)
  }
  if (!steps.length) return
  return {
    ...blank(url),
    name,
    title: name,
    key: name.toLowerCase(),
    ingredients: blocks[index].join('\n'),
    instructions: steps.join('\n'),
    review: ['No section headings found. Check the ingredient amounts and compare the last step with the original.'],
  }
}

type Choice = { name: string; url: string }
function collectionLinks(doc: ReturnType<typeof parseDocument>, url: string) {
  const links = new Map<string, Choice>()
  const source = new URL(url)
  const add = (a: Element) => {
    const name = text(a)
    if (!name || name.length > 150 || !a.attribs.href || links.size >= 100) return
    try {
      const target = new URL(a.attribs.href, url)
      target.hash = ''
      if (target.origin !== source.origin || target.pathname === source.pathname || target.pathname === '/') return
      const href = cleanLink(target.href)
      if (href) links.set(href, { name, url: href })
    } catch {
      /* ignore malformed links */
    }
  }
  for (const card of dom.findAll((e) => e.attribs['data-item-type'] === 'recipe', doc.children)) {
    const title = dom.findOne((e) => e.name === 'a' && !!text(e), card.children)
    if (title) add(title)
  }
  for (const article of dom.findAll(
    (e) => e.name === 'article' && /\b(?:recipe-roundup|round-up|recipe-collection)\b/i.test(e.attribs.class || ''),
    doc.children,
  )) {
    for (const a of dom.findAll((e) => e.name === 'a', article.children)) {
      const path = parents(a)
      if (path.some((e) => e.name === 'li') && path.some((e) => /\bentry-content\b/.test(e.attribs.class || ''))) add(a)
    }
  }
  return links.size >= 3 ? [...links.values()] : []
}

export function extractPage(html: string, url: string) {
  const doc = parseDocument(html)
  const recipes = extractRecipes(doc, url)
  const links = recipes.some((r) => r.ingredients && r.instructions) ? [] : collectionLinks(doc, url)
  return { recipes, links }
}
export function extract(html: string, url: string) {
  return extractPage(html, url).recipes
}
function extractRecipes(doc: ReturnType<typeof parseDocument>, url: string) {
  const recipes: Details[] = []
  function walk(v: unknown) {
    if (!v || typeof v !== 'object' || recipes.length >= 24) return
    const o = object(v)
    if (array(o['@type']).some((t) => typeof t === 'string' && /(^|\/)Recipe$/i.test(t))) {
      const d = structured(o, url)
      if (
        !recipes.some(
          (r) =>
            (d.key && r.key === d.key) ||
            (r.name === d.name && r.ingredients === d.ingredients && r.instructions === d.instructions),
        )
      )
        recipes.push(d)
    } else Object.values(o).forEach(walk)
  }
  for (const e of dom.findAll((e) => e.name === 'script' && /ld\+json/i.test(e.attribs.type || ''), doc.children)) {
    try {
      walk(JSON.parse(dom.textContent(e)))
    } catch {
      continue
    }
  }
  if (recipes.length && recipes.every((d) => d.ingredients && d.instructions)) return recipes
  for (const e of dom.findAll(
    (e) =>
      /^(script|style|footer|nav|aside|noscript|form|template)$/.test(e.name) ||
      'hidden' in e.attribs ||
      e.attribs['aria-hidden'] === 'true' ||
      /\b(comment\w*|related|recommendations?|advertisement|ads?)\b/i.test(e.attribs.class + ' ' + e.attribs.id),
    doc.children,
  ))
    dom.removeElement(e)
  // HTML line breaks are elements. innerText alone joins adjacent amounts.
  for (const br of dom.findAll((e) => e.name === 'br', doc.children)) dom.replaceElement(br, new Text('\u2028'))
  const cards = dom.findAll(
    (e) =>
      /schema.org\/Recipe$/i.test(e.attribs.itemtype || '') ||
      /\b(wprm-recipe|recipe-card)\b(?!-)/.test(e.attribs.class || ''),
    doc.children,
  )
  const articles = dom.findAll((e) => e.name === 'article', doc.children)
  const entries = dom.findAll((e) => e.attribs.class?.split(/\s+/).includes('entry-content') === true, doc.children)
  const roots = cards.length
    ? cards
    : articles.length
      ? articles
      : dom.findAll((e) => e.name === 'main' || e.name === 'body', doc.children).slice(-1)
  if (!roots.length) {
    const wrapper = new Element('main', {}, doc.children)
    roots.push(wrapper)
  }
  const candidates = roots
    .slice(0, 24)
    .filter((e) => !roots.some((other) => other !== e && parents(other).includes(e)))
    .flatMap((root) => {
      const heads = dom.findAll((e) => /^h[1-6]$/.test(e.name) && /^ingredients?:?$/i.test(text(e)), [root])
      if (
        heads.length > 1 ||
        dom.findAll((e) => /^h[1-6]$/.test(e.name) && /^(method|instructions?|directions?):?$/i.test(text(e)), [root])
          .length > 1
      )
        return []
      const d = visible(root, url)
      return d.ingredients || d.instructions ? [d] : []
    })
  if (!recipes.length && !candidates.length) {
    for (const node of (entries.length ? entries : roots).slice(0, 24)) {
      const dish = paragraphRecipe(node, url)
      if (dish) candidates.push(dish)
    }
  }
  if (!recipes.length)
    return candidates.filter(
      (d, i) =>
        candidates.findIndex(
          (c) => c.name === d.name && c.instructions === d.instructions && c.ingredients === d.ingredients,
        ) === i,
    )
  for (const d of recipes) {
    const found = candidates.filter((c) => c.name && c.key === d.name.toLowerCase())
    if (found.length !== 1) continue
    for (const k of ['ingredients', 'instructions', 'description', 'yield', 'cuisine', 'servings'] as const)
      if (!d[k] && found[0][k]) {
        d[k] = found[0][k]
        d.review.push('Check ' + k + ' from page text.')
      }
  }
  return recipes
}
