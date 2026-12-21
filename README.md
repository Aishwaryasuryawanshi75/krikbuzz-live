# Krikbuzz Live — Real-Time Cricket Match Centre with AI

A mobile-first, broadcast-grade live cricket match centre featuring sub-second WebSocket fan-out, gapless reconnect replay, over-run predictions & live leaderboard, AI-moderated fan chat, grounded AI commentary & "Ask the match" (with voice input), offline PWA scorecard, and wicket push notifications.

Built as a **single deployable service** (Express + native `ws` + React Vite SPA) so the UI, REST API, and WebSocket hub share one URL with zero CORS friction.

---

## Features Implemented

### Mandatory (M1–M7)
- **M1 Auth & Roles**: Sign up / log in with `scrypt` salted password hashing + HMAC-SHA256 JWT Bearer auth. Server enforces `fan` and `admin` roles (public signup always creates `fan`; `POST /api/matches/:id/simulate` requires `admin`).
- **M2 Live Feed & Accurate Scorecard**: Every delivery persisted with a strictly increasing integer `seq`. Scoreboard computes runs, wickets, **legal-balls-only overs** (wides/no-balls do not increment legal balls), CRR, target, RRR, batting/bowling cards, and fall of wickets.
- **M3 Sub-Second Realtime & Replay**: Native WebSocket hub at `/ws?matchId=<id>&since=<seq>`. Reconnecting clients receive every missed ball strictly after `since` in ascending `seq` order **before** live frames — with zero drops and zero duplicates.
- **M4 Predictions & Leaderboard**: Predict `0-5`, `6-10`, or `11+` runs for upcoming overs. Locked immediately when the over begins (even on an extra), one prediction per fan per over (DB unique constraint + HTTP 409), auto-scored after each over (**10** exact, **3** adjacent, **0** otherwise), live ranked leaderboard.
- **M5 Fan Chat**: Realtime chat per match, **5 messages / 10s** sliding-window rate limit (HTTP 429 + `Retry-After`), and AI moderation that blocks abuse/slurs/threats/spam (**HTTP 422**).
- **M6 Grounded AI**:
  - **(a)** One-line commentary generated from the ball JSON **asynchronously** so it never blocks the live WebSocket feed.
  - **(b)** "Ask the match" answers strictly from stored `MatchFactSheet` data, refuses unanswerable questions (weather, salary, ball speed, future winner), and runs a **post-generation numeric verifier** that rejects any hallucinated number.
  - Auto-supports **Gemini**, **Groq**, or **OpenRouter** when an API key is set, and ships with a zero-key **Grounded Fact Engine** fallback so the app works reliably out of the box.
- **M7 Product Quality**: Mobile-first dark stadium UI, desktop dual-column layout, loading/empty/error states, semantic landmarks, `aria-live` score region, keyboard focus rings.

### Good-to-Have & Bonus
- **G1 Redis Pub/Sub Scaling**: Set `REDIS_URL` to fan out WebSocket events across 2+ app instances (`docker-compose.yml` included).
- **G2 AI Innings Summary**: Automatically generates 3 grounded highlights when each innings finishes.
- **Bonus — Push Notifications for Wickets**: Web Push (`web-push` VAPID) + Service Worker notification handler, with in-browser notification fallback.
- **Bonus — Offline PWA Scorecard**: `manifest.webmanifest` + `sw.js` + `localStorage` snapshot cache with explicit offline banner.
- **Bonus — Voice "Ask the Match"**: Microphone input via Web Speech API + optional read-aloud (`speechSynthesis`).

---

## Quick Start (Local)

```bash
npm install
npm run build
npm start
```

Open `http://localhost:3001`.

For hot-reload development:
```bash
npm run dev
```

### Demo Accounts (Seeded Automatically)
- **Fan**: `fan@krikbuzz.live` / `Fan@123`
- **Admin**: `admin@krikbuzz.live` / `Admin@123` (override via `ADMIN_EMAIL` / `ADMIN_PASSWORD`)

---

## Required API & WebSocket Contract

| Endpoint | Auth | Notes |
| --- | --- | --- |
| `GET /api/health` | Public | Returns `{ "status": "ok", ... }` |
| `POST /api/auth/signup` | Public | `{ email, password, name }` → `201 { token, user }` (always role `fan`) |
| `POST /api/auth/login` | Public | `{ email, password }` → `200 { token, user }` |
| `GET /api/matches` | Public | Lists matches including always-live `demo` |
| `GET /api/matches/:id/balls?since=<seq>` | Public | `{ balls: [...] }` strictly after `seq` |
| `WS /ws?matchId=<id>&since=<seq>` | Public | Replays missed balls in order, then streams `{ type: "ball", seq, ... }` |
| `POST /api/matches/:id/predictions` | Bearer | `{ innings, over, bucket }` (`0-5` \| `6-10` \| `11+`), 409 if locked/duplicate |
| `GET /api/matches/:id/leaderboard` | Public | Ranked `{ leaderboard: [...] }` |
| `POST /api/matches/:id/chat` | Bearer | `{ text }`, 429 after 5/10s, 422 if blocked by moderation |
| `POST /api/matches/:id/ask` | Optional | `{ question }` → `{ answer, grounded, refused, provider }` |
| `POST /api/matches/:id/simulate` | **Admin** | `401` unauth, `403` fan, `200` admin (`{ action?, outcome? }`) |

---

## Testing

```bash
npm run typecheck
npm test
```

The test suite includes:
- Unit tests (`tests/engine.test.ts`): legal-ball overs, wides/no-balls, wickets, prediction locking, scoring matrix.
- AI guardrail tests (`tests/ai.test.ts`): grounded commentary, exact stats Q&A, refusal of unanswerable questions, numeric hallucination verifier, chat moderation.
- Integration & contract tests (`tests/contract.test.ts`): full API contract, **50 concurrent WebSocket clients receiving a live ball in < 1 second**, reconnect replay ordering, rate limit (429), moderation (422), role enforcement (401/403).

---

## Walkthrough Q&A (Architecture Decisions)

### 1. How does a reconnecting fan get missed balls without drops or duplicates?
1. The client tracks the highest `seq` it has processed and reconnects to `/ws?matchId=demo&since=<lastSeq>`.
2. On the server (`server/hub/ws.ts`), the socket enters `replaying = true` mode immediately. Any live pub/sub events arriving while SQL runs are **buffered** in `client.buffer`.
3. The server queries `SELECT ... FROM balls WHERE match_id = ? AND seq > ? ORDER BY seq ASC` and streams every missed ball in order, updating `client.lastSentBallSeq`.
4. The buffered live events are flushed with strict deduplication (`msg.seq <= client.lastSentBallSeq` skipped), then `replaying` flips to `false`.
5. Across match loops on `demo`, `seq` **never resets** — it stays strictly monotonically increasing forever so replay cursors never collide.

### 2. How do you stop the AI from inventing stats?
1. **Ball commentary (M6a)** receives only the single `BallEvent` JSON and runs a numeric allowlist check — any invented speed/distance/stat causes an immediate fallback to deterministic commentary built directly from the event.
2. **"Ask the match" (M6b)** builds a canonical `MatchFactSheet` purely from stored ball events. Clearly unanswerable topics (weather, salaries, ball tracking, future predictions) are refused *before* calling the LLM.
3. For live LLM responses, `verifyAnswerNumbers()` extracts every number in the reply and verifies it exists in the `MatchFactSheet` (or user question). Any mismatch rejects the LLM draft and falls back to the deterministic grounded engine.

### 3. What breaks first at 100,000 fans?
- **First bottleneck**: Single Node.js event loop & OS socket buffers broadcasting JSON frames sequentially to 100k WebSocket clients (plus `perMessageDeflate` CPU if enabled — we disable it).
- **Second bottleneck**: Single-instance SQLite write contention and replay query bursts during a **thundering herd** (e.g. a wicket or brief ISP blip reconnects 30k clients at once with `since=X`).
- **How to scale past 100k**:
  - Horizontal WS gateway tier behind an L7 load balancer subscribed to **Redis Pub/Sub** (or Kafka/NATS). Already architected via `REDIS_URL` in `server/hub/pubsub.ts`.
  - Pre-serialize each ball JSON string **once** per tick (not per client) and cache recent replay windows (`since` hot tail) in Redis sorted sets (`ZRANGEBYSCORE`) so reconnect bursts never hit Postgres.
  - Serve initial scorecard & historical balls from a CDN with 1s edge caching (`Cache-Control: s-maxage=1`) and jittered client reconnect backoff.
  - Separate read replicas / PgBouncer for PostgreSQL and push heavy AI/moderation calls onto an async worker queue.

---

## Free Deployment Guide (Get a Live Link in 3 Minutes)

### Option A: Render.com Free Tier (Recommended — Single URL)
1. Push this folder to a GitHub repository.
2. Sign in to [render.com](https://render.com) → **New** → **Blueprint** → select your repo.
3. Render detects `render.yaml` automatically and deploys **UI + API + WebSocket** on one free HTTPS URL (e.g. `https://krikbuzz-live.onrender.com`).
4. *(Optional, for durable persistence across free-tier restarts)* Create a free PostgreSQL database on [neon.tech](https://neon.tech) and paste its connection string into `DATABASE_URL` in Render's Environment tab.
5. *(Optional, for live LLM commentary/Q&A)* Paste a free `GEMINI_API_KEY` or `GROQ_API_KEY` in Render's Environment tab.

### Option B: Multi-Instance Cluster Locally (G1 Redis Demo)
```bash
docker compose up --build
```
- `app-1` on `http://localhost:3001` drives the simulator and publishes to Redis.
- `app-2` on `http://localhost:3002` has `SIMULATOR_ENABLED=false` and fans out every ball live to its own WebSocket clients via Redis Pub/Sub!
