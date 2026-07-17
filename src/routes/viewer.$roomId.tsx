import { createFileRoute, useParams } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import { AudioMeter } from '~/components/AudioMeter'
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
  const [status, setStatus] = useState('Connecting...')
  const [showAudioBtn, setShowAudioBtn] = useState(false)
  const [stream, setStream] = useState<MediaStream | null>(null)
  const pcRef = useRef<RTCPeerConnection | null>(null)
  const autoUnmuteContextRef = useRef<AudioContext | null>(null)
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
          const nextStream = e.streams[0]
          if (videoRef.current && videoRef.current.srcObject !== nextStream) {
            videoRef.current.srcObject = nextStream
            videoRef.current.play().catch(() => {})
            setStatus('Stream received')
            setStream(nextStream)

            if (nextStream.getAudioTracks().length > 0) {
              setupAutoUnmute(nextStream)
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
      autoUnmuteContextRef.current?.close().catch(() => {})
      if (rafRef.current) cancelAnimationFrame(rafRef.current)
    }
  }, [roomId])

  const setupAutoUnmute = (nextStream: MediaStream) => {
    const audioContext = new (window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext)()
    autoUnmuteContextRef.current = audioContext

    const source = audioContext.createMediaStreamSource(nextStream)
    const analyser = audioContext.createAnalyser()
    analyser.fftSize = 2048
    const data = new Uint8Array(analyser.fftSize)

    source.connect(analyser)

    const detectVolume = () => {
      if (!videoRef.current || !videoRef.current.muted) return
      analyser.getByteTimeDomainData(data)

      let sum = 0
      for (let i = 0; i < data.length; i++) {
        const sample = (data[i] - 128) / 128
        sum += sample * sample
      }
      const rms = Math.sqrt(sum / data.length)

      if (rms > 0.03) {
        videoRef.current.muted = false
        audioContext.resume().catch(() => {})
        setStatus('Audio unmuted')
        setShowAudioBtn(false)
      } else {
        rafRef.current = requestAnimationFrame(detectVolume)
      }
    }
    detectVolume()

    setTimeout(() => {
      if (videoRef.current?.muted) {
        setShowAudioBtn(true)
        setStatus('Tap button to enable audio')
      }
    }, 1500)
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
      <AudioMeter stream={stream} />
      <div className="status">{status}</div>
      {showAudioBtn && (
        <button className="action-btn" onClick={unmute}>
          Tap to enable audio
        </button>
      )}
    </div>
  )
}
