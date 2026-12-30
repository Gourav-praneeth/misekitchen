import { videoLink } from '../src/videoRecipe.js'
import { metadata } from '../server/videoInfo.js'
import { extractPage } from '../server/extract.js'
import { readPage } from '../server/publicPage.js'
const reply = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } })
export default {
  async fetch(request: Request) {
    if (request.method !== 'POST') return reply({}, 405)
    const authorization = request.headers.get('authorization')
    const base = process.env.VITE_SUPABASE_URL,
      apikey = process.env.VITE_SUPABASE_PUBLISHABLE_KEY
    if (!base || !apikey || !authorization?.startsWith('Bearer ')) return reply({}, 401)
    try {
      const headers = { authorization, apikey }
      const auth = await fetch(base + '/auth/v1/user', { headers, signal: AbortSignal.timeout(5000) })
      if (!auth.ok) return reply({}, 401)
      const { url } = await request.json()
      if (typeof url !== 'string' || url.length > 2048) return reply({}, 400)
      const quota = await fetch(base + '/rest/v1/rpc/allow_recipe_import', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: '{}',
        signal: AbortSignal.timeout(5000),
      })
      if (!quota.ok) return reply({}, 503)
      if ((await quota.json()) !== true) return reply({}, 429)
      const video = videoLink(url)
      if (video) return reply({ video: await metadata(video) })
      const page = await readPage(url)
      const { recipes, links } = extractPage(page.html, page.url)
      if (JSON.stringify(recipes).length > 500000) return reply({}, 413)
      if (!recipes.length && !links.length) console.info('recipe-import:manual')
      return reply({ recipes, links })
    } catch (error) {
      const reason = error instanceof Error ? error.message : ''
      console.info(
        'recipe-import:' +
          (['address', 'timeout', 'format', 'encoding', 'size', 'redirect'].includes(reason) ? reason : 'unavailable'),
      )
      return reply({}, 422)
    }
  },
}
