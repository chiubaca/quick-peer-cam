import { createFileRoute, useParams } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import { SignalingClient } from '~/signaling'

export const Route = createFileRoute('/viewer/$roomId')({
  component: Viewer,
})

const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
]

function Viewer() {
  const { roomId } = useParams({ from: '/viewer/$roomId' })
  const videoRef = useRef<HTMLVideoElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [status, setStatus] = useState('Connecting...')
  const [showAudioBtn, setShowAudioBtn] = useState(false)
  const pcRef = useRef<RTCPeerConnection | null>(null)
  const audioContextRef = useRef<AudioContext | null>(null)
  const audioSourceRef = useRef<MediaElementAudioSourceNode | null>(null)
  const rafRef = useRef<number | null>(null)

  useEffect(() => {
    const signaling = new SignalingClient({ role: 'viewer', roomId })

    signaling.addEventListener('open', () => {
      setStatus('Waiting for broadcaster...')
    })

    signaling.addEventListener('close', () => {
      setStatus('Signaling connection lost. Reload the page.')
    })

    signaling.addEventListener('message', async (event) => {
      const msg = (event as CustomEvent).detail

      if (msg.type === 'offer') {
        const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS })
        pcRef.current = pc

        pc.ontrack = (e) => {
          const stream = e.streams[0]
          if (videoRef.current && videoRef.current.srcObject !== stream) {
            videoRef.current.srcObject = stream
            videoRef.current.play().catch(() => {})
            setStatus('Stream received')

            if (stream.getAudioTracks().length > 0) {
              setupAudio(stream)
            }
          }
        }

        pc.onicecandidate = (e) => {
          if (e.candidate) {
            signaling.send({
              type: 'ice-candidate',
              viewerId: msg.viewerId,
              candidate: e.candidate.toJSON(),
            })
          }
        }

        await pc.setRemoteDescription({ type: 'offer', sdp: msg.sdp })
        const answer = await pc.createAnswer()
        await pc.setLocalDescription(answer)
        signaling.send({
          type: 'answer',
          viewerId: msg.viewerId,
          sdp: answer.sdp!,
        })
      } else if (msg.type === 'ice-candidate') {
        if (pcRef.current) {
          await pcRef.current.addIceCandidate(new RTCIceCandidate(msg.candidate))
        }
      }
    })

    return () => {
      pcRef.current?.close()
      audioContextRef.current?.close().catch(() => {})
      if (rafRef.current) cancelAnimationFrame(rafRef.current)
    }
  }, [roomId])

  const setupAudio = (stream: MediaStream) => {
    const audioContext = new (window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext)()
    audioContextRef.current = audioContext

    if (!audioSourceRef.current && videoRef.current) {
      audioSourceRef.current = audioContext.createMediaElementSource(
        videoRef.current,
      )
    }

    if (!audioSourceRef.current) return

    const volumeAnalyser = audioContext.createAnalyser()
    volumeAnalyser.fftSize = 64
    const volumeData = new Uint8Array(volumeAnalyser.frequencyBinCount)

    const waveAnalyser = audioContext.createAnalyser()
    waveAnalyser.fftSize = 2048
    const waveData = new Uint8Array(waveAnalyser.frequencyBinCount)

    audioSourceRef.current.connect(volumeAnalyser)
    audioSourceRef.current.connect(waveAnalyser)
    audioSourceRef.current.connect(audioContext.destination)

    const detectVolume = () => {
      if (!videoRef.current || !videoRef.current.muted) return
      volumeAnalyser.getByteFrequencyData(volumeData)
      const average =
        volumeData.reduce((a, b) => a + b, 0) / volumeData.length
      if (average > 8) {
        videoRef.current.muted = false
        audioContext.resume().catch(() => {})
        setStatus('Audio unmuted')
        setShowAudioBtn(false)
      } else {
        requestAnimationFrame(detectVolume)
      }
    }
    detectVolume()

    setTimeout(() => {
      if (videoRef.current?.muted) {
        setShowAudioBtn(true)
        setStatus('Tap button to enable audio')
      }
    }, 1500)

    const drawWave = () => {
      const canvas = canvasRef.current
      if (!canvas) {
        rafRef.current = requestAnimationFrame(drawWave)
        return
      }

      const ctx = canvas.getContext('2d')
      if (!ctx) {
        rafRef.current = requestAnimationFrame(drawWave)
        return
      }

      const width = canvas.width
      const height = canvas.height

      waveAnalyser.getByteTimeDomainData(waveData)

      ctx.clearRect(0, 0, width, height)
      ctx.lineWidth = 2
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)'
      ctx.beginPath()

      const sliceWidth = width / waveData.length
      let x = 0

      for (let i = 0; i < waveData.length; i++) {
        const v = waveData[i] / 128.0
        const y = (v * height) / 2

        if (i === 0) {
          ctx.moveTo(x, y)
        } else {
          ctx.lineTo(x, y)
        }

        x += sliceWidth
      }

      ctx.lineTo(width, height / 2)
      ctx.stroke()

      rafRef.current = requestAnimationFrame(drawWave)
    }

    rafRef.current = requestAnimationFrame(drawWave)
  }

  const unmute = () => {
    if (videoRef.current) {
      videoRef.current.muted = false
      setShowAudioBtn(false)
      setStatus('Audio unmuted')
    }
  }

  return (
    <div className="page">
      <video ref={videoRef} autoPlay muted playsInline />
      <canvas
        ref={canvasRef}
        className="audio-visualizer"
        width={320}
        height={64}
      />
      <div className="status">{status}</div>
      {showAudioBtn && (
        <button className="action-btn" onClick={unmute}>
          Tap to enable audio
        </button>
      )}
    </div>
  )
}
