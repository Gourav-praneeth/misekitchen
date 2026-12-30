import { it, expect, vi, afterEach } from 'vitest'
import { videoLink, organizeVideo, recipeLinks } from '../src/videoRecipe'
import { fromDetails } from '../src/importModel'
import { metadata } from './videoInfo'
const yt = videoLink('https://youtu.be/abcdEf_1234?si=123')!
afterEach(() => vi.unstubAllGlobals())
it('matches YouTube share, watch, embed and Short URLs', () => {
  for (const path of ['watch?v=abcdEf_1234&t=12', 'shorts/abcdEf_1234', 'embed/abcdEf_1234'])
    expect(videoLink('https://www.youtube.com/' + path)).toEqual(yt)
  expect(yt.url).toBe('https://www.youtube.com/watch?v=abcdEf_1234')
})
it('recognizes a creator and canonicalizes Reel URLs', () => {
  expect(videoLink('https://instagram.com/my.chef/reels/Hello_123/?igsh=a')).toMatchObject({
    creator: '@my.chef',
    url: 'https://www.instagram.com/reel/Hello_123/',
  })
})
it('rejects lookalikes and malformed IDs', () => {
  for (const url of [
    'https://youtu.be.bad.org/abcdEf_1234',
    'https://instagram.com/reel/../',
    'https://youtube.com/watch?v=1',
    'javascript:alert(1)',
  ])
    expect(videoLink(url)).toBeNull()
})
it('deduplicates linked sites and excludes social links', () => {
  expect(recipeLinks('https://example.org/a?utm_source=x https://example.org/a. ' + yt.url)).toEqual([
    'https://example.org/a',
  ])
})
it('organizes the transcript produced by the English speech model', () => {
  const d = organizeVideo(
    yt,
    'ingredients, two cups of rice, one teaspoon of salt, instructions, rinse the rice, add water and cook for 10 minutes.',
  )
  expect(d.ingredients).toBe('2 cups of rice\n1 teaspoon of salt')
  expect(d.instructions).toBe('rinse the rice\nadd water and cook for 10 minutes.')
  expect(fromDetails(d, '1').ingredients[0]).toMatchObject({ amount: 2, name: 'rice' })
})
it('removes promotion and timestamps and keeps unmeasured ingredients', () => {
  const d = organizeVideo(
    yt,
    'Rice Bowl #dinner\nBy @chef\nIngredients:\n• ½ cup rice\n½ cup rice\nBrown sugar\nSalt to taste\nMethod:\n00:01 1. Rinse well.\n00:03 2. Cook until soft.\nFollow me #eat',
  )
  expect(d.name).toBe('Rice Bowl')
  expect(d.creator).toBe('@chef')
  expect(d.ingredients).toBe('½ cup rice\nBrown sugar\nSalt to taste')
  expect(d.instructions).toBe('Rinse well.\nCook until soft.')
  expect(d.review.join(' ')).toContain('Unmeasured')
})
it('keeps decimals and nonconsecutive repeated steps', () => {
  const d = organizeVideo(yt, 'Add 1.5 cups milk to the bowl. Stir. Wait. Stir.')
  expect(d.ingredients).toBe('1.5 cups milk')
  expect(d.instructions.split('\n')).toHaveLength(4)
})
it('uses the official description with an API key', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json({ items: [{ snippet: { title: 'Soup', channelTitle: 'Chef', description: 'Boil water.' } }] }),
    ),
  )
  expect(await metadata(yt, 'fixture')).toMatchObject({ title: 'Soup', creator: 'Chef', description: 'Boil water.' })
})
it('falls back to public metadata and tolerates blocked embeds', async () => {
  const f = vi
    .fn()
    .mockRejectedValueOnce(Error())
    .mockResolvedValueOnce(Response.json({ title: 'Soup', author_name: 'Chef' }))
    .mockRejectedValue(Error())
  vi.stubGlobal('fetch', f)
  expect(await metadata(yt, 'fixture')).toMatchObject({ title: 'Soup', creator: 'Chef' })
  expect(await metadata(yt, '')).toEqual(yt)
  const reel = videoLink('https://instagram.com/reel/Hello_123/')!
  expect(await metadata(reel)).toEqual(reel)
  expect(f).toHaveBeenCalledTimes(3)
})
