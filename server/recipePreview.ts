import { videoLink } from '../src/videoRecipe.js'
import { metadata } from './videoInfo.js'
import { extractPage } from './extract.js'
import { readPage } from './publicPage.js'
const reply = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } })

export async function recipePreview(url: string) {
  try {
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
}
