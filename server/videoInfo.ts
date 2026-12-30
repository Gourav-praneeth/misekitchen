import type { VideoInfo } from '../src/videoRecipe.js'

// Only official metadata endpoints receive these identifiers. No browser
// cookies, Mise authorization headers or local media travel to the publisher.
export async function metadata(video: VideoInfo, key = process.env.YOUTUBE_API_KEY): Promise<VideoInfo> {
  if (video.platform === 'Instagram') return video
  const options = { signal: AbortSignal.timeout(5000), redirect: 'error' as const }
  if (key) {
    try {
      const url = new URL('https://www.googleapis.com/youtube/v3/videos')
      url.search = new URLSearchParams({
        part: 'snippet',
        id: video.id,
        fields: 'items(snippet(title,description,channelTitle,thumbnails))',
        key,
      }).toString()
      const response = await fetch(url, options)
      if (response.ok) {
        const s = (await response.json()).items?.[0]?.snippet
        if (s)
          return {
            ...video,
            title: s.title,
            description: s.description,
            creator: s.channelTitle,
            image: s.thumbnails?.high?.url,
          }
      }
    } catch {
      /* A missing description still allows a local preview. */
    }
  }
  try {
    const res = await fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent(video.url), {
      ...options,
      signal: AbortSignal.timeout(4000),
    })
    if (res.ok) {
      const data = await res.json()
      return { ...video, title: data.title, creator: data.author_name, image: data.thumbnail_url }
    }
  } catch {
    /* Offline or embedding disabled */
  }
  return video
}
