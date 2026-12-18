import { afterEach, expect, it, vi } from 'vitest'
import { startBarcodeCamera } from './startBarcodeCamera'

const decode = vi.hoisted(() => vi.fn())
vi.mock('@zxing/browser', () => ({
  BrowserMultiFormatReader: class { decodeFromStream = decode },
}))

function setup() {
  const getUserMedia = vi.fn()
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } })
  const stopTrack = vi.fn()
  const stream = { getTracks: () => [{ stop: stopTrack }] }
  const handlers = { ready: vi.fn(), read: vi.fn(), failed: vi.fn() }
  const stop = startBarcodeCamera({} as HTMLVideoElement, handlers)
  return { stop, stopTrack, stream, handlers, getUserMedia }
}

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})

it('accepts a first-frame result before scanner controls are available', async () => {
  const { handlers, stream, getUserMedia, stopTrack } = setup()
  getUserMedia.mockResolvedValue(stream)
  const stop = vi.fn()
  decode.mockImplementation(async (_, __, callback) => {
    const result = { getText: () => '5449000000996' }
    callback(result)
    callback(result)
    return { stop }
  })
  await vi.waitFor(() => expect(stop).toHaveBeenCalledOnce())
  expect(stopTrack).toHaveBeenCalledOnce()
  expect(handlers.read).toHaveBeenCalledExactlyOnceWith('5449000000996')
  expect(handlers.ready).not.toHaveBeenCalled()
})

it('releases a stream granted after the scanner closes', async () => {
  const { getUserMedia, stop, stream, stopTrack } = setup()
  let grant!: (value: typeof stream) => void
  getUserMedia.mockReturnValue(new Promise<typeof stream>(resolve => { grant = resolve }))
  await vi.waitFor(() => expect(getUserMedia).toHaveBeenCalledOnce())
  stop()
  grant(stream)
  await vi.waitFor(() => expect(stopTrack).toHaveBeenCalledOnce())
  expect(decode).not.toHaveBeenCalled()
})

it('returns to manual entry when permission is denied', async () => {
  const { handlers, getUserMedia } = setup()
  getUserMedia.mockRejectedValue(new DOMException('Denied', 'NotAllowedError'))
  await vi.waitFor(() => expect(handlers.failed).toHaveBeenCalledWith(expect.stringContaining('access is off')))
})

it('times out when a permission prompt stays unanswered', async () => {
  vi.useFakeTimers()
  const { handlers, getUserMedia } = setup()
  getUserMedia.mockReturnValue(new Promise(() => {}))
  await vi.waitFor(() => expect(getUserMedia).toHaveBeenCalledOnce())
  await vi.advanceTimersByTimeAsync(20000)
  expect(handlers.failed).toHaveBeenCalledWith(expect.stringContaining('timed out'))
})
