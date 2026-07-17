import { createFileRoute, useParams } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import { AudioMeter } from '~/components/AudioMeter'
import { CameraSettings } from '~/components/CameraSettings'
import { SignalingClient } from '~/signaling'

export const Route = createFileRoute('/broadcaster/$roomId')({
  component: Broadcaster,
})

const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
]

function Broadcaster() {
  const { roomId } = useParams({ from: '/broadcaster/$roomId' })
  const videoRef = useRef<HTMLVideoElement>(null)
  const [status, setStatus] = useState(
    'Click Start broadcast to share your camera and microphone.',
  )
  const [started, setStarted] = useState(false)
  const [fillLight, setFillLight] = useState(false)
  const streamRef = useRef<MediaStream | null>(null)
  const signalingRef = useRef<SignalingClient | null>(null)
  const peerConnectionsRef = useRef<Map<string, RTCPeerConnection>>(new Map())
  const wakeLockRef = useRef<WakeLockSentinel | null>(null)

  useEffect(() => {
    return () => {
      peerConnectionsRef.current.forEach((pc) => pc.close())
      streamRef.current?.getTracks().forEach((track) => track.stop())
      signalingRef.current = null
      if (wakeLockRef.current) {
        wakeLockRef.current.release().catch(() => {})
      }
    }
  }, [])

  const requestWakeLock = async () => {
    if (!('wakeLock' in navigator)) return
    try {
      wakeLockRef.current = await navigator.wakeLock.request('screen')
    } catch {
      // ignore
    }
  }

  const startBroadcast = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setStatus(
        'Camera access requires a secure context. Use HTTPS or localhost.',
      )
      return
    }

    setStatus('Requesting camera permission...')

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user' },
        audio: true,
      })
      streamRef.current = stream

      if (videoRef.current) {
        videoRef.current.srcObject = stream
        await videoRef.current.play()
      }

      await requestWakeLock()
      setStarted(true)
      setStatus('Connecting to signaling server...')

      const signaling = new SignalingClient({ role: 'broadcaster', roomId })
      signalingRef.current = signaling

      signaling.addEventListener('open', () => {
        setStatus(
          `Broadcaster ready. Share the viewer link with another device.`,
        )
      })

      signaling.addEventListener('close', (event) => {
        const detail = (event as CustomEvent).detail as
          | { code: number; reason: string }
          | undefined
        if (detail?.reason === 'broadcaster-already-present') {
          setStatus('A broadcaster is already active in this room.')
        } else {
          setStatus('Signaling connection lost. Reload the page.')
        }
      })

      signaling.addEventListener('message', async (event) => {
        const msg = (event as CustomEvent).detail

        if (msg.type === 'viewer-connected') {
          try {
            const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS })
            peerConnectionsRef.current.set(msg.viewerId, pc)

            stream.getTracks().forEach((track) => {
              pc.addTrack(track, stream)
            })

            pc.onicecandidate = (e) => {
              if (e.candidate) {
                signaling.send({
                  type: 'ice-candidate',
                  viewerId: msg.viewerId,
                  candidate: e.candidate.toJSON(),
                })
              }
            }

            const offer = await pc.createOffer()
            await pc.setLocalDescription(offer)
            signaling.send({
              type: 'offer',
              viewerId: msg.viewerId,
              sdp: offer.sdp!,
            })

            setStatus(`Active viewers: ${peerConnectionsRef.current.size}`)
          } catch (err) {
            setStatus(`Failed to create offer: ${(err as Error).message}`)
            console.error(err)
          }
        } else if (msg.type === 'answer') {
          const pc = peerConnectionsRef.current.get(msg.viewerId)
          if (pc) {
            await pc.setRemoteDescription({ type: 'answer', sdp: msg.sdp })
          }
        } else if (msg.type === 'ice-candidate') {
          const pc = peerConnectionsRef.current.get(msg.viewerId)
          if (pc) {
            await pc.addIceCandidate(new RTCIceCandidate(msg.candidate))
          }
        } else if (msg.type === 'viewer-disconnected') {
          const pc = peerConnectionsRef.current.get(msg.viewerId)
          if (pc) pc.close()
          peerConnectionsRef.current.delete(msg.viewerId)
          setStatus(`Active viewers: ${peerConnectionsRef.current.size}`)
        }
      })
    } catch (err) {
      if (err instanceof DOMException && err.name === 'NotAllowedError') {
        setStatus(
          'Camera/mic permission denied. Click Start broadcast to try again.',
        )
      } else {
        setStatus(`Could not start camera: ${(err as Error).message}`)
      }
      console.error(err)
    }
  }

  const shareUrl = `${location.origin}/viewer/${roomId}`

  return (
    <div className={`page${fillLight ? ' fill-light-active' : ''}`}>
      <video ref={videoRef} muted playsInline />
      <div className="status">{status}</div>
      {started && (
        <>
          <AudioMeter stream={streamRef.current} />
          <div className="room-info">
            Room: <code>{roomId}</code>
            <br />
            Viewer link:{' '}
            <a href={shareUrl} target="_blank" rel="noreferrer">
              {shareUrl}
            </a>
          </div>
          <CameraSettings
            stream={streamRef.current!}
            fillLight={fillLight}
            onFillLightChange={setFillLight}
            onStatus={setStatus}
          />
        </>
      )}
      {!started && (
        <button className="action-btn" onClick={startBroadcast}>
          Start broadcast
        </button>
      )}
    </div>
  )
}
