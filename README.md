# Krikbuzz Live — MERN Stack Real-Time Cricket Match Centre with AI

Built on the **MERN Stack** (**MongoDB** + Mongoose, **Express 5**, **React 19** + Vite + Tailwind, **Node.js**) with native `ws` WebSockets, Redis Pub/Sub scaling (G1), AI innings summaries (G2), offline PWA scorecard, wicket push notifications, and voice "Ask the match".

Single-service architecture: the Express + WebSocket server also serves the compiled React SPA so your frontend, REST API, and WebSocket hub share **one free HTTPS URL** with zero CORS issues.

---

## Features Implemented

### Mandatory (M1–M7)
- **M1 Auth & Roles**: Sign up / log in with `scrypt` salted password hashing + HMAC-SHA256 JWT Bearer auth stored in MongoDB (`users` collection). Public signup always creates role `fan`; `POST /api/matches/:id/simulate` enforces `admin` (`401` unauth, `403` fan, `200` admin).
- **M2 Live Feed & Accurate Scorecard**: Every delivery stored in MongoDB (`balls` collection) with a strictly increasing integer `seq`. Scoreboard computes runs, wickets, **legal-balls-only overs** (wides/no-balls never increment legal balls), CRR, target, RRR, batting/bowling cards, and fall of wickets.
- **M3 Sub-Second Realtime & Replay**: Native WebSocket hub at `/ws?matchId=<id>&since=<seq>`. Reconnecting clients receive every missed ball strictly after `since` in ascending `seq` order **before** live frames — with zero drops and zero duplicates.
- **M4 Predictions & Leaderboard**: Predict `0-5`, `6-10`, or `11+` runs for upcoming overs. Locked when the over starts (even on an extra), one prediction per fan per over (MongoDB unique compound index + HTTP `409`), auto-scored at over completion (**10** exact, **3** adjacent, **0** otherwise), live MongoDB aggregation leaderboard.
- **M5 Fan Chat**: Realtime chat stored in MongoDB (`chat_messages`), **5 messages / 10s** sliding-window rate limit (HTTP `429` + `Retry-After`), and AI moderation blocking abuse/slurs/threats/spam (**HTTP `422`**).
- **M6 Grounded AI**:
  - **(a)** One-line commentary generated from the ball JSON **asynchronously** so it never blocks the live WebSocket feed.
  - **(b)** "Ask the match" answers strictly from stored `MatchFactSheet` data, refuses unanswerable questions (weather, salary, ball speed, future winner), and runs a **post-generation numeric verifier** that rejects any hallucinated number.
  - Auto-supports **Gemini**, **Groq**, or **OpenRouter** when an API key is set, with a zero-key grounded fallback engine.
- **M7 Product Quality**: Mobile-first dark stadium UI, desktop dual-column layout, loading/empty/error states, semantic landmarks, `aria-live` score region, keyboard focus rings.

### Good-to-Have & Bonus
- **G1 Redis Pub/Sub Scaling**: Set `REDIS_URL` to fan out WebSocket events across 2+ app instances ([docker-compose.yml](docker-compose.yml) runs `mongo`, `redis`, `app-1`, and `app-2`).
- **G2 AI Innings Summary**: Automatically generates 3 grounded highlights when each innings finishes (stored in `innings_summaries`).
- **Bonus — Push Notifications for Wickets**: Web Push (`web-push` VAPID, stored in `push_subscriptions`) + Service Worker notification handler.
- **Bonus — Offline PWA Scorecard**: `manifest.webmanifest` + `sw.js` + `localStorage` snapshot cache with explicit offline banner.
- **Bonus — Voice "Ask the Match"**: Microphone input via Web Speech API + optional read-aloud (`speechSynthesis`).

---

## MongoDB Collections (Mongoose Models in `server/models.ts`)

| Collection | Key Indexes |
| --- | --- |
| `users` | unique `id`, unique `email` |
| `matches` | unique `id` (`demo`, `che-vs-kol`) |
| `balls` | unique `(matchId, seq)`, `(matchId, cycle, seq)` |
| `predictions` | unique `(matchId, cycle, userId, innings, overNumber)` |
| `chat_messages` | `(matchId, createdAt)` |
| `innings_summaries` | unique `(matchId, cycle, innings)` |
| `push_subscriptions` | unique `endpoint` |

---

## Quick Start (Local)

1. Start MongoDB locally (or set `MONGODB_URI` in `.env` to a free MongoDB Atlas URI):
   ```bash
   # Example: local MongoDB service / mongod
   mongod --dbpath ./data/mongo
   ```
2. Build and start:
   ```bash
   npm install
   npm run build
   npm start
   ```
3. Open `http://localhost:3001`.

### Demo Accounts (Seeded Automatically)
- **Fan**: `fan@krikbuzz.live` / `Fan@123`
- **Admin**: `admin@krikbuzz.live` / `Admin@123`

---

## Free Cloud Deployment (MongoDB Atlas + Render — 5 Minutes)

1. **Free MongoDB Atlas M0 Database**:
   - Create a free account at [mongodb.com/atlas](https://www.mongodb.com/atlas).
   - Create a **Free (M0)** cluster → Database Access (create a DB user) → Network Access (allow `0.0.0.0/0`).
   - Click **Connect → Drivers** and copy your `mongodb+srv://...` connection string.
2. **Push to GitHub**:
   ```bash
   git remote add origin https://github.com/<your-username>/krikbuzz-live.git
   git push -u origin main
   ```
3. **Deploy on Render (Free Tier)**:
   - Go to [render.com](https://render.com) → **New** → **Blueprint** → select your repo.
   - Render reads `render.yaml` and prompts you for **`MONGODB_URI`** — paste your Atlas connection string.
   - *(Optional)* Add `GEMINI_API_KEY` or `GROQ_API_KEY` for live LLM commentary & Q&A.
   - Click **Apply** and share your free HTTPS link (e.g. `https://krikbuzz-live.onrender.com`) with HR!

---

## Testing

```bash
npm run typecheck
npm test
```

Ensure MongoDB is running locally (or set `TEST_MONGODB_URI`). The contract test suite creates a temporary isolated database (`krikbuzz_test_<ts>`) and drops it cleanly after all tests finish.

Includes:
- Unit tests (`tests/engine.test.ts`): legal-ball overs, wides/no-balls, wickets, prediction locking, scoring matrix.
- AI guardrail tests (`tests/ai.test.ts`): commentary grounding, exact stats Q&A, refusal of unanswerable questions, numeric hallucination verifier, chat moderation.
- Integration tests (`tests/contract.test.ts`): full API contract against real MongoDB, **50 concurrent WebSocket clients receiving a live ball in < 1 second**, reconnect replay ordering, moderation (`422`), rate limit (`429`), role enforcement (`401`/`403`).

---

## Walkthrough Q&A

1. **How does a reconnecting fan get missed balls?** Client passes `since=<lastSeq>` to `/ws?matchId=demo&since=<lastSeq>`. The server buffers incoming live pub/sub events while querying MongoDB (`BallModel.find({ matchId, seq: { $gt: since } }).sort({ seq: 1 })`), streams missed balls in exact order, flushes buffered live events with strict `seq` deduplication, then flips to live mode. `seq` never resets across match loops.
2. **How do you stop the AI from inventing stats?** Ball commentary receives only the single `BallEvent` JSON with numeric allowlist verification. "Ask the match" builds a `MatchFactSheet` from stored balls, refuses out-of-scope questions before calling the LLM, and verifies every number in the LLM reply against the fact sheet — falling back to deterministic grounded answers on any mismatch.
3. **What breaks first at 100,000 fans?** Single Node event loop WS fan-out buffers and MongoDB replay bursts on reconnect storms. Scale by putting WS gateways behind Redis Pub/Sub (already wired via `REDIS_URL`), pre-serializing ball JSON once per tick, caching the hot replay tail in Redis sorted sets (`ZRANGEBYSCORE`), CDN-caching REST reads for 1s, and offloading AI/moderation to worker queues.
