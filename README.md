# quick-peer-cam

A tiny full-stack web app that streams your webcam and microphone to other browsers over the internet. Built with **TanStack Start** and deployed to **Cloudflare Workers**.

- One broadcaster, many viewers.
- No accounts or cloud services beyond Cloudflare.
- WebRTC peer-to-peer media with a Cloudflare Durable Object signaling relay.

## Quick start (local)

```bash
npm install
npm run dev
```

Open `http://localhost:3000` and choose:

- **Start broadcasting** — on the device with the camera.
- **Open viewer** — on any other device/browser.

To expose the dev server to your LAN, run:

```bash
npm run dev -- --host
```

## Deploy to Cloudflare

1. Log in with Wrangler:

   ```bash
   npx wrangler login
   ```

2. Deploy:

   ```bash
   npm run deploy
   ```

3. Open the deployed URL, start a broadcast, and share the viewer link (e.g. `/viewer/<room-id>`) with others.

## How it works

- **Frontend** (`src/routes/`): TanStack Start React app with three routes:
  - `/` — home; generates a room and navigates to the broadcaster page
  - `/broadcaster/:roomId` — captures camera/mic and sends a WebRTC stream
  - `/viewer/:roomId` — receives the remote stream and plays it fullscreen
- **Signaling** (`worker.ts`): A Cloudflare Durable Object (`SignalingRoom`) accepts WebSocket connections on `/signaling?room=<roomId>` and forwards offers, answers, and ICE candidates between the broadcaster and viewers in that room.
- **Media**: WebRTC with a public STUN server (`stun:stun.l.google.com:19302`) so peers can connect across the internet. Strict NATs may need a TURN server.

## Architecture

```mermaid
flowchart TB
    subgraph Browser["Browser clients"]
        B["Broadcaster page /broadcaster/:roomId"]
        V["Viewer page /viewer/:roomId"]
        CAP["getUserMedia camera + mic"]
    end

    subgraph CF["Cloudflare Worker"]
        TS["TanStack Start serves React frontend"]
        DO["SignalingRoom Durable Object WebSocket relay"]
    end

    subgraph External["External"]
        STUN["STUN server stun.l.google.com:19302"]
    end

    CAP --> B
    B -->|HTTPS| TS
    V -->|HTTPS| TS
    B -->|WSS /signaling?room=:roomId&role=broadcaster| DO
    V -->|WSS /signaling?room=:roomId&role=viewer| DO
    DO -->|offer / answer / ICE candidates| B
    DO -->|offer / answer / ICE candidates| V
    B <-->|WebRTC peer-to-peer media| V
    B -.->|ICE candidate discovery| STUN
    V -.->|ICE candidate discovery| STUN
```

1. The **broadcaster** captures the camera and microphone via `getUserMedia`.
2. Both clients load the React app from the **TanStack Start** Worker over HTTPS.
3. Both clients open a WebSocket to the **SignalingRoom Durable Object** for their room on `/signaling?room=<roomId>`.
4. The Durable Object relays SDP offers, answers, and ICE candidates so the peers can negotiate.
5. Once negotiated, the actual audio/video flows **peer-to-peer** over WebRTC.
6. The public STUN server helps each peer discover its public IP/port so the connection can cross NATs.

## Notes

- The broadcaster page requests a screen wake lock so the device won't sleep while streaming.
- Viewers start muted and auto-unmute when audio volume is detected. On mobile Safari, a fallback "Tap to enable audio" button appears if auto-unmute is blocked.
- A small audio waveform visualizer is shown on the viewer page when the stream has audio.
- Curious about STUN? Open `/stun-explainer.html` for a plain-HTML explanation of what STUN does and why it is needed.
- If you change `wrangler.jsonc`, rerun `npm run cf-typegen` to update TypeScript types.
