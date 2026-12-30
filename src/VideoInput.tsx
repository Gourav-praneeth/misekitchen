import { Dropdown } from './Dropdown'
import { useEffect, useRef, useState } from 'react'
import type { VideoInfo } from './videoRecipe'
import { recipeLinks } from './videoRecipe'
type Props = {
  video: VideoInfo
  caption: string
  change: (s: string) => void
  link: (s: string) => void
  reading: (b: boolean) => void
}
export default function VideoInput({ video, caption, change, link, reading }: Props) {
  const [mode, setMode] = useState('speech')
  const [status, setStatus] = useState('')
  const [problem, setProblem] = useState('')
  const active = useRef<AbortController | null>(null)
  useEffect(() => () => active.current?.abort(), [])
  function cancel() {
    active.current?.abort()
    active.current = null
    reading(false)
    setStatus('')
  }
  async function scan(file: File) {
    const controller = new AbortController()
    active.current = controller
    const signal = controller.signal
    const timer = setTimeout(() => controller.abort(), 240000)
    setProblem('')
    reading(true)
    setStatus('Preparing file…')
    try {
      const { scanMedia } = await import('./videoMedia')
      signal.throwIfAborted()
      const text = await Promise.race([
        scanMedia(
          file,
          mode,
          (s) => {
            if (!signal.aborted) setStatus(s)
          },
          signal,
        ),
        new Promise<never>((_, reject) =>
          signal.addEventListener('abort', () => reject(Error('Stopped')), { once: true }),
        ),
      ])
      if (!text.trim()) throw Error('Empty')
      const next = [caption, text.trim()].filter(Boolean).join('\n')
      if (next.length > 50000) throw Error('Choose a shorter clip. The text exceeds 50,000 characters.')
      if (!signal.aborted) change(next)
    } catch (e) {
      if (active.current === controller)
        setProblem(
          e instanceof Error && e.message.startsWith('Choose')
            ? e.message
            : 'Could not read this file. Try a shorter clip, a screenshot or pasted text.',
        )
    } finally {
      clearTimeout(timer)
      if (active.current === controller) {
        active.current = null
        reading(false)
        setStatus('')
      }
    }
  }
  return (
    <section className="video-input">
      <p>
        <strong>
          {video.platform} · {video.title || 'Video recipe'}
        </strong>
        {video.creator ? ' by ' + video.creator : ''}
      </p>
      <p>
        {video.platform === 'Instagram'
          ? 'Paste the Reel caption or read a file you have permission to use.'
          : 'Preview to check for a description, or add your own text or file.'}
      </p>
      <label>
        Caption or transcript
        <textarea
          disabled={!!status}
          rows={5}
          maxLength={50000}
          value={caption}
          placeholder={'Ingredients\n1 cup rice\nSalt to taste\nMethod\nRinse and cook the rice.'}
          onChange={(e) => change(e.target.value)}
        />
      </label>
      {recipeLinks(caption).map((url) => (
        <button key={url} disabled={!!status} type="button" onClick={() => link(url)}>
          Preview linked recipe · {url}
        </button>
      ))}
      <details open={!!status || !!problem || undefined}>
        <summary>Read a clip or screenshot on this device</summary>
        <p>
          Files stay on this device. Use clips up to 10 minutes and 150 MB, or images up to 12 MB. Choose English audio
          or scan up to 16 frames for text. Images use text scanning. Speech recognition needs a 32 MB model download on
          first use.
        </p>
        <label>
          What should Mise read?
          <Dropdown value={mode} disabled={!!status} onValueChange={choice => setMode(choice)}>
            <option value="speech">Spoken instructions</option>
            <option value="text">On-screen ingredients and steps</option>
          </Dropdown>
        </label>
        <label>
          Video, audio or screenshot
          <input
            disabled={!!status}
            type="file"
            accept="video/*,audio/*,image/jpeg,image/png,image/webp"
            onChange={(e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (f) void scan(f)
            }}
          />
        </label>
        {status && (
          <>
            <span role="status">{status}</span>
            <button type="button" onClick={cancel}>
              Cancel scan
            </button>
          </>
        )}
        {problem && <p role="alert">{problem}</p>}
      </details>
    </section>
  )
}
