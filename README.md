# quick-local-cam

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

3. Open the deployed URL, start a broadcast, and share the `/viewer` path with others.

## How it works

- **Frontend** (`src/routes/`): TanStack Start React app with three routes:
  - `/` — home with links
  - `/broadcaster` — captures camera/mic and sends a WebRTC stream
  - `/viewer` — receives the remote stream and plays it fullscreen
- **Signaling** (`worker.ts`): A Cloudflare Durable Object (`SignalingRoom`) accepts WebSocket connections on `/signaling` and forwards offers, answers, and ICE candidates between broadcaster and viewers.
- **Media**: WebRTC with a public STUN server (`stun:stun.l.google.com:19302`) so peers can connect across the internet. Strict NATs may need a TURN server.

## Notes

- The broadcaster page requests a screen wake lock so the device won't sleep while streaming.
- Viewers start muted and auto-unmute when audio volume is detected. On mobile Safari, a fallback "Tap to enable audio" button appears if auto-unmute is blocked.
- A small audio waveform visualizer is shown on the viewer page when the stream has audio.
- If you change `wrangler.jsonc`, rerun `npm run cf-typegen` to update TypeScript types.
