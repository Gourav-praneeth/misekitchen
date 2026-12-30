import { recipePreview } from '../server/recipePreview.js'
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
      return recipePreview(url)
    } catch {
      return reply({}, 422)
    }
  },
}
