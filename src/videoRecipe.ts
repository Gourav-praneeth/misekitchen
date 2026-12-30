import { blank, cleanLink, parseLine, type Details } from './importModel.js'

export type VideoInfo = {
  url: string
  platform: 'YouTube' | 'Instagram'
  id: string
  creator?: string
  title?: string
  image?: string
  description?: string
}

export function videoLink(raw: string): VideoInfo | null {
  const safe = cleanLink(raw.trim())
  if (!safe) return null
  const u = new URL(safe)
  const host = u.hostname.replace(/^(www|m|music)\./, '')
  const parts = u.pathname.split('/').filter(Boolean)
  if (host === 'youtube.com' || host === 'youtu.be' || host === 'youtube-nocookie.com') {
    const id =
      host === 'youtu.be'
        ? parts[0]
        : parts[0] === 'watch'
          ? u.searchParams.get('v')
          : ['shorts', 'embed', 'live'].includes(parts[0])
            ? parts[1]
            : null
    if (id && /^[a-zA-Z0-9_-]{11}$/.test(id))
      return { platform: 'YouTube', id, url: 'https://www.youtube.com/watch?v=' + id }
  }
  if (host === 'instagram.com') {
    const match = u.pathname.match(/^\/(?:([\w.]+)\/)?(?:reels?|p)\/([\w-]{5,32})\/?$/)
    if (match)
      return {
        platform: 'Instagram',
        creator: match[1] ? '@' + match[1] : '',
        id: match[2],
        url: 'https://www.instagram.com/' + (u.pathname.includes('/p/') ? 'p' : 'reel') + '/' + match[2] + '/',
      }
  }
  return null
}

export function recipeLinks(text: string) {
  const links = new Set<string>()
  for (const raw of text.match(/https?:\/\/[^\s<>"']+/gi) || []) {
    const link = cleanLink(raw.replace(/[.,;!?)]+$/, ''))
    if (
      link &&
      !/(^|\.)(instagram\.com|youtube\.com|youtu\.be|tiktok\.com|facebook\.com|twitter\.com|x\.com)$/i.test(
        new URL(link).hostname,
      )
    )
      links.add(link)
    if (links.size >= 8) break
  }
  return [...links]
}

const action =
  /^(?:(?:first|now|then|next|finally|and|we|you|gently|carefully)\s*,?\s+)*(?:add|bake|beat|blend|boil|bring|brown|chill|chop|combine|cook|cool|cut|dice|drain|fold|fry|garnish|grate|heat|knead|line|make|marinate|melt|mix|peel|place|pour|preheat|prepare|reduce|remove|rinse|roll|roast|saute|sauté|season|serve|set|sift|simmer|slice|soak|spread|steam|stir|take|transfer|wash|whisk)\b/i
const ingredient =
  /^(?:[\d½⅓⅔¼¾⅛⅜⅝⅞]|(?:one|two|three|four|five|six|seven|eight|nine|ten|half|a pinch|a cup|a teaspoon|a tablespoon)\b)|\b(to taste|as needed)\b/i
const promotional =
  /^(?:subscribe|follow|like and|share this|save this|check out|thanks for|sponsored|shop|use code|link in bio|watch more|full recipe|printable recipe|find the recipe|music by)\b/i
const heading =
  /^(ingredients?|what you(?:'ll)? need|directions?|instructions?|steps?|method|preparation|how to make)\s*[:.-]?\s*$/i
function clean(s: string) {
  return s
    .replace(/https?:\/\/\S+|(?:^|\s)[#@][\p{L}\d_.-]+/gu, ' ')
    .replace(/^\s*\[?(?:\d{1,2}:){1,2}\d{2}(?:[.,]\d+)?\]?\s*[-–:]?\s*/, '')
    .replace(/^[\s•*–—\-✅▶👉]+/u, '')
    .replace(/\s+/g, ' ')
    .trim()
}

const spoken = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']
function quantity(text: string) {
  return text
    .trim()
    .replace(/[.,]+$/, '')
    .replace(
      /^(one|two|three|four|five|six|seven|eight|nine|ten|half|a)\s+(?=(?:cups?|teaspoons?|tablespoons?|ounces?|pounds?|grams?|cloves?|eggs?)\b)/i,
      (_, word: string) =>
        (word.toLowerCase() === 'half'
          ? '½'
          : word.toLowerCase() === 'a'
            ? '1'
            : String(spoken.indexOf(word.toLowerCase()))) + ' ',
    )
}

export function organizeVideo(video: VideoInfo, raw: string): Details {
  const d = blank(video.url)
  d.key = video.platform + ':' + video.id
  d.name = d.title = clean(video.title || '')
  d.creator = video.creator || ''
  d.image = video.image || ''
  const ingredients: string[] = [],
    steps: string[] = [],
    other: string[] = []
  const seen = new Set<string>()
  const explicit = sectionIsExplicit(raw)
  let section: 'ingredients' | 'steps' | undefined
  let uncertain = false
  const input = raw
    .slice(0, 50000)
    .replace(/\r/g, '')
    .replace(/\b(ingredients|instructions|directions|method|preparation|steps)\s*[:：,.]/gi, '\n$1:\n')
    .replace(/\s+((?:step\s*)?\d{1,2}[.)])\s+(?=[A-Z])/g, '\n$1 ')
  for (const part of input.split(
    /\n|;|(?<!\d\.)(?<=[.!?])\s+(?=[A-Z])|,\s+(?=(?:then |now )?(?:add|mix|cook|stir|pour|bake|serve|rinse|drain|boil|heat|combine|whisk|simmer)\b)/i,
  )) {
    const by = part.trim().match(/^(?:by|creator:)\s+(.{1,80})$/i)
    if (by) {
      d.creator ||= by[1]
      continue
    }
    const line = clean(part)
    if (!line || /^(?:WEBVTT|\d+|\[music\])$|-->/i.test(part.trim())) continue
    if (heading.test(line)) {
      section = /^(ingr|what)/i.test(line) ? 'ingredients' : 'steps'
      continue
    }
    if (promotional.test(line) || /^(?:nutrition|calories|equipment|notes|tips)\b/i.test(line)) {
      section = undefined
      continue
    }
    const serves = line.match(/^serv(?:es|ings?)\s*:?\s*(\d{1,4})$/i)
    if (serves) {
      d.servings = serves[1]
      continue
    }
    const numbered = /^(?:step\s*)?\d+[.):]\s+/i.test(line)
    const content = line.replace(/^(?:step\s*)?\d+[.):]\s+/i, '')
    const identity = content.toLowerCase().replace(/[.!]+$/, '')
    if (
      (action.test(content) && !/^brown (sugar|rice|lentils)\b/i.test(content)) ||
      (section === 'steps' && (!ingredient.test(content) || numbered))
    ) {
      if (
        steps
          .at(-1)
          ?.toLowerCase()
          .replace(/[.!]+$/, '') !== identity
      )
        steps.push(content)
      section = 'steps'
      // Keep the spoken action intact and surface explicit quantities for review.
      const amount = content.match(
        /^(?:then |now )?(?:add|mix|pour|take|stir in)\s+(.+?)(?:\s+(?:into|to the|in a|and (?:mix|stir|cook))\b|[.!]$|$)/i,
      )?.[1]
      if (amount && ingredient.test(amount) && !explicit) {
        other.push(quantity(amount))
      }
      continue
    }
    if (section === 'ingredients' || ingredient.test(content)) {
      for (const piece of content.split(/(?:,| and)\s*(?=[\d½⅓⅔¼¾]|(?:one|two|three|four|half)\s)/i)) {
        const item = quantity(piece)
        const key = item.toLowerCase().replace(/[.!]+$/, '')
        if (!seen.has(key) && item.trim()) ingredients.push(item)
        seen.add(key)
      }
      continue
    }
    if (!d.name && !ingredients.length && !steps.length && line.length < 100) d.name = d.title = line
    else uncertain = true
  }
  for (const item of new Set(other)) if (!ingredients.includes(item)) ingredients.push(item)
  d.ingredients = ingredients.join('\n')
  d.instructions = steps.join('\n')
  if (ingredients.some((i) => !parseLine(i).amount))
    d.review.push('Check quantities. Unmeasured ingredients stay as written.')
  if (uncertain || other.length) d.review.push('Some lines were unclear. Compare with the video before saving.')
  d.review.push('Check the ingredients and steps against the original video.')
  return d
}
function sectionIsExplicit(text: string) {
  return /\bingredients?\s*[:,.\n]/i.test(text)
}
