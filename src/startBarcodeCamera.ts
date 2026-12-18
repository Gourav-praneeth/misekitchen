import type { IScannerControls } from '@zxing/browser'

type CameraHandlers = {
  ready: (controls: IScannerControls) => void
  read: (code: string) => void
  failed: (message: string) => void
}

export function startBarcodeCamera(video: HTMLVideoElement, handlers: CameraHandlers) {
  let stopped = false
  let stream: MediaStream | undefined
  let controls: IScannerControls | undefined
  const timeout = setTimeout(() => {
    stop()
    handlers.failed('Camera startup timed out. Check camera permissions, retry, or enter the barcode below.')
  }, 20000)

  function stop() {
    if (stopped) return
    stopped = true
    clearTimeout(timeout)
    controls?.stop()
    stream?.getTracks().forEach(track => track.stop())
  }

  async function start() {
    try {
      const { BrowserMultiFormatReader } = await import('@zxing/browser')
      if (stopped) return
      const reader = new BrowserMultiFormatReader(undefined, { delayBetweenScanAttempts: 100, delayBetweenScanSuccess: 800 })
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
      })
      // Permission may arrive after the user has switched to manual entry.
      if (stopped) {
        stream.getTracks().forEach(track => track.stop())
        return
      }
      controls = await reader.decodeFromStream(stream, video, result => {
        if (!result || stopped) return
        stop()
        handlers.read(result.getText())
      })
      // ZXing can report the first frame before the controls promise resolves.
      if (stopped) {
        controls.stop()
        return
      }
      clearTimeout(timeout)
      handlers.ready(controls)
    } catch (error) {
      if (stopped) return
      stop()
      const name = error instanceof Error ? error.name : ''
      handlers.failed(['NotAllowedError', 'PermissionDeniedError'].includes(name)
        ? 'Camera access is off. Allow camera access in your browser settings or enter the barcode below.'
        : ['NotFoundError', 'DevicesNotFoundError'].includes(name)
          ? 'No camera was found. Enter the barcode below.'
          : 'Unable to start the camera. Close other camera apps, retry, or enter the barcode below.')
    }
  }

  void start()
  return stop
}
