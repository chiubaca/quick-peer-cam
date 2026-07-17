import { useEffect, useRef, useState } from 'react'

// Web audio cannot be calibrated to true dB SPL without knowing the microphone
// sensitivity and gain. We use the standard 0 dBFS = 94 dB SPL (1 Pa RMS)
// reference, then clamp to a sensible display range. Values are approximate.
const MIN_SPL = 0
const MAX_SPL = 94
const SPL_OFFSET = 94

interface AudioMeterProps {
  stream: MediaStream | null
}

export function AudioMeter({ stream }: AudioMeterProps) {
  const [dbSpl, setDbSpl] = useState(MIN_SPL)
  const audioContextRef = useRef<AudioContext | null>(null)
  const rafRef = useRef<number | null>(null)

  useEffect(() => {
    if (!stream || stream.getAudioTracks().length === 0) return

    const audioContext = new (window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext)()
    audioContextRef.current = audioContext

    const source = audioContext.createMediaStreamSource(stream)
    const analyser = audioContext.createAnalyser()
    analyser.fftSize = 2048
    const data = new Uint8Array(analyser.fftSize)

    source.connect(analyser)

    let smoothedDb = -SPL_OFFSET
    const measure = () => {
      analyser.getByteTimeDomainData(data)

      let sum = 0
      for (let i = 0; i < data.length; i++) {
        const sample = (data[i] - 128) / 128
        sum += sample * sample
      }
      const rms = Math.sqrt(sum / data.length)
      const instantDb = rms > 0 ? 20 * Math.log10(rms) : -SPL_OFFSET
      const clampedDb = Math.max(-SPL_OFFSET, instantDb)

      // Smooth the reading for a stable but responsive meter.
      smoothedDb = smoothedDb * 0.7 + clampedDb * 0.3
      const nextSpl = Math.max(
        MIN_SPL,
        Math.min(MAX_SPL, smoothedDb + SPL_OFFSET),
      )
      setDbSpl(nextSpl)

      rafRef.current = requestAnimationFrame(measure)
    }

    rafRef.current = requestAnimationFrame(measure)

    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current)
      source.disconnect()
      audioContext.close().catch(() => {})
    }
  }, [stream])

  const percent =
    Math.max(0, Math.min(100, ((dbSpl - MIN_SPL) / (MAX_SPL - MIN_SPL)) * 100))

  return (
    <div className="db-meter">
      <div className="db-meter-bar" style={{ width: `${percent}%` }} />
      <span className="db-meter-value">{Math.round(dbSpl)} dB SPL</span>
    </div>
  )
}
