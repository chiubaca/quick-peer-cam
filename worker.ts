import { DurableObject } from 'cloudflare:workers'
import {
  createStartHandler,
  defaultStreamHandler,
} from '@tanstack/react-start/server'

const startFetch = createStartHandler(defaultStreamHandler)

interface Viewer {
  id: string
  socket: WebSocket
}

export class SignalingRoom extends DurableObject<Env> {
  private broadcaster: WebSocket | null = null
  private viewers = new Map<string, Viewer>()

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
  }

  private send(ws: WebSocket | null | undefined, data: unknown) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(data))
    }
  }

  async fetch(request: Request): Promise<Response> {
    const upgradeHeader = request.headers.get('Upgrade')
    if (upgradeHeader !== 'websocket') {
      return new Response('Expected Upgrade: websocket', { status: 400 })
    }

    const pair = new WebSocketPair()
    const client = pair[0]
    const server = pair[1]

    const url = new URL(request.url)
    const role = url.searchParams.get('role')
    let viewerId: string | undefined

    if (role === 'broadcaster') {
      this.broadcaster = server

      server.addEventListener('close', () => {
        this.broadcaster = null
      })
    } else {
      viewerId = crypto.randomUUID()
      this.viewers.set(viewerId, { id: viewerId, socket: server })

      server.addEventListener('close', () => {
        if (viewerId) {
          this.viewers.delete(viewerId)
          this.send(this.broadcaster, {
            type: 'viewer-disconnected',
            viewerId,
          })
        }
      })
    }

    server.addEventListener('message', (event) => {
      try {
        const msg = JSON.parse(event.data as string)

        if (msg.type === 'offer') {
          const target = this.viewers.get(msg.viewerId)?.socket
          this.send(target, msg)
        } else if (msg.type === 'answer') {
          this.send(this.broadcaster, msg)
        } else if (msg.type === 'ice-candidate') {
          if (role === 'broadcaster') {
            const target = this.viewers.get(msg.viewerId)?.socket
            this.send(target, msg)
          } else {
            this.send(this.broadcaster, msg)
          }
        }
      } catch {
        // ignore malformed messages
      }
    })

    server.accept()

    if (role === 'broadcaster') {
      this.viewers.forEach((viewer) => {
        this.send(this.broadcaster, {
          type: 'viewer-connected',
          viewerId: viewer.id,
        })
      })
    } else if (viewerId) {
      this.send(server, { type: 'viewer-id', viewerId })
      this.send(this.broadcaster, {
        type: 'viewer-connected',
        viewerId,
      })
    }

    return new Response(null, {
      status: 101,
      webSocket: client,
    })
  }
}

export default {
  async fetch(
    request: Request,
    env: Env,
    ctx: ExecutionContext,
  ): Promise<Response> {
    const url = new URL(request.url)

    if (url.pathname === '/signaling') {
      const id = env.SIGNALING_ROOM.idFromName('default-room')
      const stub = env.SIGNALING_ROOM.get(id)
      return stub.fetch(request)
    }

    return startFetch(request)
  },
}
