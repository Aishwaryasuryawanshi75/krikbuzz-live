# Architecture — Krikbuzz Live (MERN Stack)

This document describes the system design, data model, realtime replay protocol, AI grounding pipeline, and scaling trade-offs for **Krikbuzz Live**.

---

## 1. High-Level System Diagram

```mermaid
flowchart LR
  subgraph Client["Web Client (React 19 PWA)"]
    UI["Mobile-First Match UI\nScoreboard · Feed · Predict · Chat · Ask AI"]
    WSClient["Resilient WebSocket Client\n(tracks lastSeq + auto-reconnect)"]
    SW["Service Worker (sw.js)\nOffline Cache + Web Push"]
  end

  subgraph Server["Single Node.js + Express 5 Service"]
    API["REST API\n/api/auth · /matches · /predictions\n/chat · /ask · /simulate · /push"]
    Sim["Ball Simulator\n(always-live 'demo' every 2.5s)"]
    Engine["Cricket State Engine\n(pure deterministic rules)"]
    WSHub["WebSocket Hub\n/ws?matchId=<id>&since=<seq>\n(race-free replay buffer)"]
    PubSub["Pub/Sub Abstraction\n(In-memory or Redis)"]
    AI["Grounded AI Layer\nCommentary · Ask · Moderation · Summary"]
  end

  subgraph Data["Persistence & Scaling"]
    Mongo[("MongoDB Atlas\n(Mongoose Models)")]
    Redis[("Redis Pub/Sub\n(Optional G1 multi-instance)")]
    LLM["External LLM API\n(Gemini / Groq / OpenRouter\nor Grounded Engine fallback)"]
  end

  UI -->|HTTPS REST + Bearer JWT| API
  WSClient <-->|WSS /ws?matchId=demo&since=seq| WSHub
  SW -->|Offline fallback| UI
  Sim --> Engine
  Engine -->|Persist ball| Mongo
  Engine -->|Immediate fan-out| PubSub
  Engine -.->|Async non-blocking| AI
  API --> Mongo
  API --> AI
  API -->|Chat / Leaderboard events| PubSub
  PubSub <-->|When REDIS_URL set| Redis
  PubSub --> WSHub
  WSHub -->|Sub-second broadcast| WSClient
  AI --> LLM
```

---

## 2. Reconnect Replay Protocol (Zero Drops, Zero Duplicates)

Every delivery in `demo` gets a **strictly monotonically increasing integer `seq`** that **never resets**, even when the 5-over match completes and loops to a new `cycle`.

```mermaid
sequenceDiagram
  participant C as Reconnecting Client
  participant WS as MatchWebSocketHub (/ws)
  participant PS as PubSub (Local / Redis)
  participant DB as MongoDB (balls)

  C->>WS: Connect /ws?matchId=demo&since=40
  Note over WS: Set client.replaying = true<br/>client.lastSentBallSeq = 40
  PS-->>WS: Live ball seq=43 arrives mid-query
  Note over WS: Buffered in client.buffer (not sent yet)
  WS->>DB: find({ matchId: "demo", seq: { $gt: 40 } }).sort({ seq: 1 })
  DB-->>WS: Returns [seq 41, 42, 43]
  WS->>C: Replay seq 41, 42, 43 in order
  Note over WS: Update lastSentBallSeq = 43
  WS->>WS: Flush client.buffer (skip seq <= 43)
  Note over WS: Set client.replaying = false
  WS->>C: { type: "connected", replayedCount: 3, lastSeq: 43, scoreboard }
  PS-->>WS: Live ball seq=44
  WS->>C: Broadcast seq=44 immediately
```

This guarantees:
1. All missed balls (`seq > since`) arrive in strict ascending order **before** any live ball.
2. Live balls arriving while MongoDB is executing the replay query are never dropped and never duplicated.

---

## 3. Data Model (MongoDB / Mongoose)

Defined in `server/models.ts`:

| Collection | Key Fields | Indexes | Purpose |
| --- | --- | --- | --- |
| `users` | `id`, `email`, `name`, `passwordHash` (`scrypt`), `role` (`fan` \| `admin`) | unique `id`, unique `email` | Authentication & server-enforced RBAC |
| `matches` | `id`, `title`, `format`, `oversLimit`, `teamA`, `teamB`, `currentCycle`, `lastSeq` | unique `id` | Match metadata & monotonic `seq` watermark |
| `balls` | `matchId`, `seq`, `cycle`, `innings`, `overNumber`, `displayOver`, `isLegal`, `label`, `runsTotal`, `isWicket`, `batter`, `bowler`, `score*`, `commentary`, `event` | unique `(matchId, seq)`, `(matchId, cycle, seq)` | Authoritative event log & replay source |
| `predictions` | `id`, `matchId`, `cycle`, `userId`, `userName`, `innings`, `overNumber`, `bucket`, `status`, `actualRuns`, `pointsAwarded` | unique `(matchId, cycle, userId, innings, overNumber)` | Prevents double predictions per over; feeds `$group` leaderboard |
| `chat_messages` | `id`, `matchId`, `userId`, `userName`, `userRole`, `text`, `createdAt` | `(matchId, createdAt)` | Persisted moderated fan chat |
| `innings_summaries` | `id`, `matchId`, `cycle`, `innings`, `headline`, `highlights[3]`, `provider` | unique `(matchId, cycle, innings)` | G2: AI 3-highlight innings summaries |
| `push_subscriptions` | `endpoint`, `p256dh`, `auth`, `userId`, `matchId` | unique `endpoint` | Bonus: VAPID Web Push subscriptions for wickets |

### Cricket Scoring Accuracy Rules (`server/cricket/engine.ts`)
- **Legal deliveries** (`0`, `1`, `2`, `3`, `4`, `6`, `W`): increment `legalBalls` (overs = `floor(legalBalls/6).legalBalls%6`).
- **Extras** (`WD`, `NB`): add `+1` run and do **not** increment `legalBalls` or overs.
- **Prediction locking**: Over `k` locks immediately once *any* delivery of over `k` is bowled (even a wide/no-ball). Scored automatically when over `k` completes (`10` exact, `3` adjacent, `0` opposite).

---

## 4. AI Grounding & Guardrails Pipeline

1. **Non-Blocking Ball Commentary (`server/ai/commentary.ts`)**:
   - The `ball` WebSocket message is published **immediately** after DB persistence; commentary runs asynchronously and sends a follow-up `{ type: "commentary", seq, commentary }` frame.
   - Prompt contains **only** the single `BallEvent` JSON. Every number in the LLM output is checked against an allowlist built from that event; any unverified number triggers fallback to deterministic commentary.
2. **Ask the Match (`server/ai/ask.ts`)**:
   - Builds a canonical `MatchFactSheet` directly from the in-memory/replayed match state (scores, batters, bowlers, boundaries, extras, fall of wickets, over totals).
   - **Pre-LLM Refusal**: Regex intent guardrails immediately refuse out-of-scope questions (weather, pitch moisture, player salaries, ball speed/distance telemetry, future predictions).
   - **Post-Generation Numeric Verifier**: `verifyAnswerNumbers()` extracts every numeric token from the LLM answer and checks it exists in `MatchFactSheet` (or the user's question). Any hallucinated stat rejects the LLM draft and falls back to the deterministic grounded answer.
3. **Chat Moderation (`server/ai/moderation.ts`)**:
   - Deterministic leetspeak-normalized abuse/slur/threat/spam filter runs in `<1ms`, followed by optional LLM semantic moderation.
   - Blocked messages return **HTTP `422`** and are never persisted or broadcast.
   - Rate limiter enforces **5 accepted messages per 10s** (**HTTP `429`** + `Retry-After`) behind a separate `20/10s` anti-flood shield so moderation `422`s don't consume clean-message quota.

---

## 5. Key Trade-Offs & Scaling to 100,000 Fans

| Decision | Why Chosen | Trade-Off |
| --- | --- | --- |
| **Single service (Express + `ws` + Vite SPA)** | Zero CORS issues, single HTTPS URL, free single-tier Render deploy | Ties frontend and WS scaling together until split |
| **Native `ws` instead of Socket.IO** | Matches `/ws?matchId=<id>&since=<seq>` contract directly; lower overhead | Manual reconnect/backoff logic (implemented in `src/lib/ws.ts`) |
| **MongoDB Atlas + Mongoose** | Fits MERN stack, natural document fit for `BallEvent`, unique compound indexes for predictions/balls | Replay bursts under thundering herd hit DB unless cached |
| **Monotonic `seq` across demo loops** | Replay cursor `since=<seq>` never collides after match reset | Prune balls older than `lastSeq - 180` to keep free-tier storage small |
| **Dual-mode AI (LLM + Grounded Engine)** | Always works deterministically even with no API key or LLM outage | Free-tier demo runs `grounded-engine` unless `GEMINI_API_KEY`/`GROQ_API_KEY` is set |
| **In-memory rate limiter** | Zero extra infra for single-instance deployment | Per-instance state; move to Redis (`INCR` + `EXPIRE`) when horizontally scaling |

### What Breaks First at 100,000 Concurrent Fans?
1. **Single Node.js event loop & socket buffers** broadcasting JSON per client (even with `perMessageDeflate: false`).
2. **Reconnect storm ("thundering herd")** hitting MongoDB with simultaneous `seq > since` replay queries after a brief ISP blip or big wicket.
3. **In-memory rate limits** becoming inconsistent across horizontally scaled pods.

### Production Scaling Plan
- **WS Gateway tier**: Run stateless WS gateways subscribed to **Redis Pub/Sub** (already wired via `REDIS_URL` in `server/hub/pubsub.ts` and demonstrated in `docker-compose.yml`).
- **Serialize once**: Pre-stringify each `ball` frame once per tick instead of inside the client loop.
- **Hot replay cache**: Mirror the last 200 balls per match in a Redis Sorted Set (`ZRANGEBYSCORE match:demo:balls (since +inf`) so 99% of reconnects never touch MongoDB.
- **Edge & DB**: CDN-cache `GET /api/matches` and `GET /api/matches/:id/balls` for `1s`, use jittered client reconnect backoff, and move chat moderation/AI commentary to a background worker queue (BullMQ / SQS).
