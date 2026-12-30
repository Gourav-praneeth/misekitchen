import wasmURL from '@transcribe/shout/src/shout/shout.wasm.js?url'

type Status = (message: string) => void
const modelURL = 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-tiny.en-q5_1.bin'
async function model(signal: AbortSignal) {
  const cache = await window.caches?.open('mise-whisper-v1').catch(() => undefined)
  const cached = await cache?.match(modelURL)
  const response = cached || (await fetch(modelURL, { signal, credentials: 'omit', referrerPolicy: 'no-referrer' }))
  if (!response.ok) throw Error('Model unavailable')
  const bytes = await response.arrayBuffer()
  if (bytes.byteLength !== 32166155) throw Error('Incomplete speech model')
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  if (
    Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('') !==
    'c77c5766f1cef09b6b7d47f21b546cbddd4157886b3b5d6d4f709e91e66c7c2b'
  ) {
    await cache?.delete(modelURL)
    throw Error('Invalid speech model')
  }
  if (!cached) await cache?.put(modelURL, new Response(bytes)).catch(() => {})
  return new File([bytes], 'tiny.en.bin')
}
async function speech(file: File, status: Status, signal: AbortSignal) {
  if (!window.crossOriginIsolated)
    throw Error('Choose a screenshot or paste text. This browser cannot run local speech recognition.')
  status('Loading the English speech model…')
  const { FileTranscriber } = await import('@transcribe/transcriber')
  const { default: createModule } = await import(/* @vite-ignore */ wasmURL)
  const engine = new FileTranscriber({
    createModule: (opts) => createModule({ ...opts, mainScriptUrlOrBlob: new URL(wasmURL, location.href).href }),
    model: await model(signal),
    onProgress: (p) => status('Transcribing speech · ' + Math.round(p) + '%'),
    print: () => {},
    printErr: () => {},
  })
  signal.throwIfAborted()
  let stopped: () => void
  const cancelled = new Promise<never>((_, reject) => {
    stopped = () => reject(Error('Stopped'))
  })
  const stop = () => void engine.cancel().then(stopped, stopped)
  try {
    await engine.init()
    signal.throwIfAborted()
    signal.addEventListener('abort', stop)
    status('Listening for recipe steps…')
    const result = await Promise.race([
      cancelled,
      engine.transcribe(file, {
        lang: 'en',
        threads: Math.min(3, navigator.hardwareConcurrency || 1),
        suppress_non_speech: true,
      }),
    ])
    return result.transcription.map((s) => s.text.trim()).join(' ')
  } finally {
    signal.removeEventListener('abort', stop)
    engine.destroy()
  }
}
async function recognize(file: File, video: HTMLVideoElement | null, status: Status, signal: AbortSignal) {
  status('Loading the English text scanner…')
  const { createWorker } = await import('tesseract.js')
  const worker = await createWorker('eng')
  const stop = () => void worker.terminate()
  signal.addEventListener('abort', stop)
  try {
    signal.throwIfAborted()
    if (!video) return (await worker.recognize(file)).data.text
    const canvas = document.createElement('canvas')
    const scale = Math.min(1, 1280 / Math.max(video.videoWidth, video.videoHeight))
    canvas.width = Math.round(video.videoWidth * scale)
    canvas.height = Math.round(video.videoHeight * scale)
    const ctx = canvas.getContext('2d')!
    const frames = Math.max(1, Math.min(16, Math.ceil(video.duration / 2)))
    const lines = new Set<string>()
    for (let i = 0; i < frames; i++) {
      signal.throwIfAborted()
      status('Reading frame ' + (i + 1) + ' of ' + frames + '…')
      const seek = event(video, 'seeked', signal)
      video.currentTime = (video.duration * (i + 0.5)) / frames
      await seek
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
      const { data } = await worker.recognize(canvas)
      for (const line of data.text.split('\n')) if (line.trim()) lines.add(line.trim())
    }
    return [...lines].join('\n')
  } finally {
    signal.removeEventListener('abort', stop)
    await worker.terminate()
  }
}
function event(media: HTMLMediaElement, name: string, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(fail, 12000)
    function done() {
      clearTimeout(timer)
      media.removeEventListener(name, ok)
      media.removeEventListener('error', fail)
      signal.removeEventListener('abort', fail)
    }
    function ok() {
      done()
      resolve()
    }
    function fail() {
      done()
      reject(Error('Cannot decode media'))
    }
    signal.addEventListener('abort', fail)
    media.addEventListener(name, ok)
    media.addEventListener('error', fail)
  })
}
export async function scanMedia(file: File, mode: string, status: Status, signal: AbortSignal) {
  const image = file.type.startsWith('image/')
  if (file.size > (image ? 12 : 150) * 1024 * 1024) throw Error('Choose an image under 12 MB or a clip under 150 MB.')
  if (image) return recognize(file, null, status, signal)
  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  const url = URL.createObjectURL(file)
  try {
    const ready = event(video, 'loadedmetadata', signal)
    video.src = url
    await ready
    if (!Number.isFinite(video.duration) || video.duration > 600) throw Error('Choose a clip of up to ten minutes.')
    if (mode === 'text') return await recognize(file, video, status, signal)
    return await speech(file, status, signal)
  } finally {
    video.removeAttribute('src')
    video.load()
    URL.revokeObjectURL(url)
  }
}
