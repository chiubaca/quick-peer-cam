export type SignalingMessage =
  | { type: 'viewer-id'; viewerId: string }
  | { type: 'viewer-connected'; viewerId: string }
  | { type: 'viewer-disconnected'; viewerId: string }
  | { type: 'offer'; viewerId: string; sdp: string }
  | { type: 'answer'; viewerId: string; sdp: string }
  | { type: 'ice-candidate'; viewerId: string; candidate: RTCIceCandidateInit }

export class SignalingClient extends EventTarget {
  private ws: WebSocket

  constructor(role: 'broadcaster' | 'viewer') {
    super()
    const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
    const url = `${protocol}//${location.host}/signaling?role=${role}`
    this.ws = new WebSocket(url)

    this.ws.onopen = () => {
      this.dispatchEvent(new Event('open'))
    }

    this.ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data) as SignalingMessage
        this.dispatchEvent(new CustomEvent('message', { detail: msg }))
      } catch {
        // ignore malformed messages
      }
    }

    this.ws.onclose = () => {
      this.dispatchEvent(new Event('close'))
    }
  }

  send(msg: SignalingMessage) {
    if (this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg))
    }
  }
}
