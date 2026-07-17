import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'

export const Route = createFileRoute('/')({
  component: Home,
})

function generateRoomId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(4))
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

function normalizeRoomId(input: string): string | undefined {
  const trimmed = input.trim()
  if (!trimmed) return undefined

  // Accept either a raw room ID or a full viewer/broadcaster URL.
  try {
    const url = new URL(trimmed, location.origin)
    const match = url.pathname.match(/^\/(?:broadcaster|viewer)\/([^/]+)$/)
    if (match) return match[1]
  } catch {
    // not a URL, treat as raw room ID
  }

  return trimmed
}

function Home() {
  const navigate = useNavigate()
  const [viewerInput, setViewerInput] = useState('')

  const startBroadcast = () => {
    const roomId = generateRoomId()
    navigate({ to: '/broadcaster/$roomId', params: { roomId } })
  }

  const joinViewer = () => {
    const roomId = normalizeRoomId(viewerInput)
    if (!roomId) return
    navigate({ to: '/viewer/$roomId', params: { roomId } })
  }

  return (
    <div className="home">
      <h1>Quick Peer Cam</h1>
      <p>Stream your webcam to other browsers over the internet.</p>

      <button className="action-btn" onClick={startBroadcast}>
        Start broadcasting
      </button>

      <div className="join-form">
        <input
          type="text"
          placeholder="Enter room ID or viewer link"
          value={viewerInput}
          onChange={(e) => setViewerInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') joinViewer()
          }}
        />
        <button className="action-btn" onClick={joinViewer}>
          Open viewer
        </button>
      </div>
    </div>
  )
}
