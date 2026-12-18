import { useEffect, useEffectEvent, useRef, useState } from 'react'
import type { IScannerControls } from '@zxing/browser'
import { Flashlight } from 'lucide-react'
import { startBarcodeCamera } from './startBarcodeCamera'

export default function BarcodeCamera({ onRead, onMessage, onStop }: {
  onRead: (code: string) => void
  onMessage: (message: string) => void
  onStop: (message: string) => void
}) {
  const video = useRef<HTMLVideoElement>(null)
  const [controls, setControls] = useState<IScannerControls>()
  const [torchOn, setTorchOn] = useState(false)
  const read = useEffectEvent(onRead)
  const message = useEffectEvent(onMessage)
  const failed = useEffectEvent(onStop)

  useEffect(() => {
    if (!video.current) return
    return startBarcodeCamera(video.current, {
      ready: scanner => {
        setControls(scanner)
        message('Center the barcode inside the frame.')
      },
      read: code => read(code),
      failed: reason => failed(reason),
    })
  }, [])

  async function toggleTorch() {
    if (!controls?.switchTorch) return
    try {
      await controls.switchTorch(!torchOn)
      setTorchOn(!torchOn)
    } catch {
      setControls(undefined)
      onMessage('Flashlight unavailable. Try scanning in brighter light.')
    }
  }

  return <div className="barcode-camera">
    <video ref={video} autoPlay muted playsInline />
    <div className="barcode-frame"><span /></div>
    <button type="button" style={{ left: 12, right: 'auto' }} onClick={() => onStop('Camera stopped. Enter a barcode or try again.')}>Stop camera</button>
    {controls?.switchTorch && <button type="button" onClick={toggleTorch}><Flashlight /> {torchOn ? 'Light off' : 'Light on'}</button>}
  </div>
}
