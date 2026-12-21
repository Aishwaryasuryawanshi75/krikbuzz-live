import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { createKrikbuzzServer, type ServerInstance } from '../server/index.js';
import { config } from '../server/config.js';

interface BallMsg {
  type: string;
  seq: number;
  label?: string;
}

function connectWs(url: string): Promise<{ ws: WebSocket; messages: BallMsg[] }> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const messages: BallMsg[] = [];
    ws.on('message', (raw) => {
      try {
        const parsed = JSON.parse(raw.toString()) as BallMsg;
        if (parsed.type === 'ball') messages.push(parsed);
      } catch {
        // ignore
      }
    });
    ws.once('open', () => resolve({ ws, messages }));
    ws.once('error', reject);
  });
}

describe('Contract, Realtime 50-Client Fan-Out & Replay Integration Tests', () => {
  let instance: ServerInstance;
  let baseUrl: string;
  let wsBase: string;
  let fanToken: string;
  let adminToken: string;

  before(async () => {
    instance = await createKrikbuzzServer({
      sqlitePath: ':memory:',
      databaseUrl: '',
      enableSimulator: false,
    });
    await new Promise<void>((resolve) => instance.server.listen(0, '127.0.0.1', () => resolve()));
    const addr = instance.server.address();
    assert.ok(addr && typeof addr === 'object');
    baseUrl = `http://127.0.0.1:${addr.port}`;
    wsBase = `ws://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    await instance.close();
  });

  it('GET /api/health returns { status: "ok" }', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    const body = (await res.json()) as { status: string };
    assert.equal(body.status, 'ok');
  });

  it('enforces auth signup/login and server-side roles (fan vs admin)', async () => {
    // Public signup attempts to inject role: 'admin' — must be forced to 'fan'
    const signupRes = await fetch(`${baseUrl}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'testfan@example.com',
        password: 'password123',
        name: 'Test Fan',
        role: 'admin',
      }),
    });
    assert.equal(signupRes.status, 201);
    const signupData = (await signupRes.json()) as { token: string; user: { role: string } };
    assert.equal(signupData.user.role, 'fan');
    fanToken = signupData.token;

    // Login as seeded admin
    const adminRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: config.adminEmail, password: config.adminPassword }),
    });
    assert.equal(adminRes.status, 200);
    const adminData = (await adminRes.json()) as { token: string; user: { role: string } };
    assert.equal(adminData.user.role, 'admin');
    adminToken = adminData.token;

    // Unauthenticated simulate -> 401
    const unauthSim = await fetch(`${baseUrl}/api/matches/demo/simulate`, { method: 'POST' });
    assert.equal(unauthSim.status, 401);

    // Fan simulate -> 403
    const fanSim = await fetch(`${baseUrl}/api/matches/demo/simulate`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${fanToken}` },
    });
    assert.equal(fanSim.status, 403);

    // Admin simulate -> 200
    const okSim = await fetch(`${baseUrl}/api/matches/demo/simulate`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ outcome: '4' }),
    });
    assert.equal(okSim.status, 200);
    const simBody = (await okSim.json()) as { ball: BallMsg };
    assert.equal(simBody.ball.type, 'ball');
    assert.equal(simBody.ball.seq, 1);
  });

  it('fans out every ball to 50 concurrent WS clients within 1 second', async () => {
    const clients = await Promise.all(
      Array.from({ length: 50 }, () => connectWs(`${wsBase}/ws?matchId=demo&since=1`))
    );

    const t0 = Date.now();
    const simRes = await fetch(`${baseUrl}/api/matches/demo/simulate`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ outcome: '6' }),
    });
    assert.equal(simRes.status, 200);

    // Wait until all 50 clients receive seq 2 (must finish well under 1000ms)
    const deadline = t0 + 1000;
    while (Date.now() < deadline) {
      const allReceived = clients.every((c) => c.messages.some((m) => m.seq === 2));
      if (allReceived) break;
      await new Promise((r) => setTimeout(r, 15));
    }
    const elapsedMs = Date.now() - t0;

    for (const c of clients) {
      assert.ok(c.messages.some((m) => m.seq === 2), 'Every client must receive seq 2');
      c.ws.close();
    }
    assert.ok(elapsedMs < 1000, `50-client fan-out took ${elapsedMs}ms (must be < 1000ms)`);
  });

  it('replays missed balls in order on reconnect before live ones', async () => {
    // Current seq is 2; simulate 3 missed balls (seq 3, 4, 5)
    for (const outcome of ['1', 'W', '4']) {
      const r = await fetch(`${baseUrl}/api/matches/demo/simulate`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ outcome }),
      });
      assert.equal(r.status, 200);
    }

    // REST replay contract
    const ballsRes = await fetch(`${baseUrl}/api/matches/demo/balls?since=2`);
    assert.equal(ballsRes.status, 200);
    const ballsBody = (await ballsRes.json()) as { balls: BallMsg[] };
    assert.deepEqual(
      ballsBody.balls.map((b) => b.seq),
      [3, 4, 5]
    );

    // WS reconnect with since=2
    const client = await connectWs(`${wsBase}/ws?matchId=demo&since=2`);
    await new Promise((r) => setTimeout(r, 80));

    // Now send live ball seq 6
    await fetch(`${baseUrl}/api/matches/demo/simulate`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ outcome: '2' }),
    });
    await new Promise((r) => setTimeout(r, 80));

    assert.deepEqual(
      client.messages.map((m) => m.seq),
      [3, 4, 5, 6]
    );
    client.ws.close();
  });

  it('handles predictions locking, duplicate prevention, scoring, and leaderboard', async () => {
    // Over 1 has already started (seq 6 is ball 0.5) -> locked (409)
    const lockedRes = await fetch(`${baseUrl}/api/matches/demo/predictions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${fanToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ innings: 1, over: 1, bucket: '6-10' }),
    });
    assert.equal(lockedRes.status, 409);

    // Predict Over 2 -> 6-10 (201)
    const predRes = await fetch(`${baseUrl}/api/matches/demo/predictions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${fanToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ innings: 1, over: 2, bucket: '6-10' }),
    });
    assert.equal(predRes.status, 201);

    // Duplicate prediction for Over 2 -> 409
    const dupRes = await fetch(`${baseUrl}/api/matches/demo/predictions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${fanToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ innings: 1, over: 2, bucket: '0-5' }),
    });
    assert.equal(dupRes.status, 409);

    // Complete Over 1 (1 legal ball left) and bowl Over 2 with 7 runs (exact match for 6-10 -> 10 pts)
    const sequence = ['0', '1', '1', '2', '1', '1', '1']; // first '0' finishes Over 1; next 6 = 7 runs in Over 2
    for (const outcome of sequence) {
      await fetch(`${baseUrl}/api/matches/demo/simulate`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ outcome }),
      });
    }
    await new Promise((r) => setTimeout(r, 100));

    const lbRes = await fetch(`${baseUrl}/api/matches/demo/leaderboard`);
    assert.equal(lbRes.status, 200);
    const lbBody = (await lbRes.json()) as { leaderboard: Array<{ name: string; points: number }> };
    assert.ok(lbBody.leaderboard.length >= 1);
    assert.equal(lbBody.leaderboard[0].name, 'Test Fan');
    assert.equal(lbBody.leaderboard[0].points, 10);
  });

  it('enforces chat AI moderation (422) and rate limit (429 after 5/10s)', async () => {
    // Abusive message -> 422
    const badRes = await fetch(`${baseUrl}/api/matches/demo/chat`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${fanToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ text: 'shut up you idiot bastard' }),
    });
    assert.equal(badRes.status, 422);

    // 5 valid messages succeed, 6th returns 429
    for (let i = 1; i <= 5; i++) {
      const ok = await fetch(`${baseUrl}/api/matches/demo/chat`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${fanToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ text: `Great shot #${i}!` }),
      });
      assert.equal(ok.status, 201);
    }
    const throttled = await fetch(`${baseUrl}/api/matches/demo/chat`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${fanToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ text: 'One too many!' }),
    });
    assert.equal(throttled.status, 429);
  });

  it('answers Ask-the-match from stored facts and refuses out-of-scope queries', async () => {
    const askRes = await fetch(`${baseUrl}/api/matches/demo/ask`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: 'Who is the top scorer?' }),
    });
    assert.equal(askRes.status, 200);
    const askBody = (await askRes.json()) as { answer: string };
    assert.match(askBody.answer, /top scorer/i);

    const refuseRes = await fetch(`${baseUrl}/api/matches/demo/ask`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: 'What is the weather tomorrow?' }),
    });
    assert.equal(refuseRes.status, 200);
    const refuseBody = (await refuseRes.json()) as { answer: string; refused: boolean };
    assert.equal(refuseBody.refused, true);
  });
});
