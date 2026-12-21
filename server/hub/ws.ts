import type { Server as HttpServer } from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import type { Database } from '../db.js';
import type { MatchPubSub, HubEventMessage } from './pubsub.js';
import type { BallEvent, PublicScoreboard } from '../cricket/engine.js';

interface ClientState {
  ws: WebSocket;
  matchId: string;
  replaying: boolean;
  buffer: HubEventMessage[];
  lastSentBallSeq: number;
  isAlive: boolean;
}

export interface BallRowDb {
  match_id: string;
  seq: number;
  event_json: string;
  commentary: string | null;
  commentary_source: string | null;
}

export function rowToBallEvent(row: BallRowDb): BallEvent {
  const ev = JSON.parse(row.event_json) as BallEvent;
  if (row.commentary) {
    ev.commentary = row.commentary;
    ev.commentarySource = row.commentary_source;
  }
  ev.type = 'ball';
  ev.seq = Number(row.seq);
  return ev;
}

export class MatchWebSocketHub {
  private wss: WebSocketServer;
  private clientsByMatch = new Map<string, Set<ClientState>>();
  private heartbeatTimer: NodeJS.Timeout | null = null;
  private db: Database;
  private pubsub: MatchPubSub;
  private getScoreboardFn: (matchId: string) => PublicScoreboard | null;
  private matchHandlers = new Map<string, (msg: HubEventMessage) => void>();

  constructor(
    server: HttpServer,
    db: Database,
    pubsub: MatchPubSub,
    getScoreboardFn: (matchId: string) => PublicScoreboard | null
  ) {
    this.db = db;
    this.pubsub = pubsub;
    this.getScoreboardFn = getScoreboardFn;

    this.wss = new WebSocketServer({
      server,
      path: '/ws',
      perMessageDeflate: false, // Lower CPU latency for high fan-out
    });

    this.wss.on('connection', (ws, req) => {
      void this.handleConnection(ws, req.url || '/ws');
    });

    this.heartbeatTimer = setInterval(() => {
      for (const set of this.clientsByMatch.values()) {
        for (const client of set) {
          if (!client.isAlive) {
            client.ws.terminate();
            continue;
          }
          client.isAlive = false;
          if (client.ws.readyState === WebSocket.OPEN) {
            client.ws.ping();
          }
        }
      }
    }, 30_000);
    this.heartbeatTimer.unref?.();
  }

  getConnectedCount(matchId?: string): number {
    if (matchId) return this.clientsByMatch.get(matchId)?.size ?? 0;
    let total = 0;
    for (const set of this.clientsByMatch.values()) total += set.size;
    return total;
  }

  private sendJson(ws: WebSocket, payload: unknown): void {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }

  private ensurePubSubHandler(matchId: string): void {
    if (this.matchHandlers.has(matchId)) return;
    const handler = (msg: HubEventMessage) => {
      this.broadcastToLocalClients(matchId, msg);
    };
    this.matchHandlers.set(matchId, handler);
    void this.pubsub.subscribe(matchId, handler);
  }

  private broadcastToLocalClients(matchId: string, msg: HubEventMessage): void {
    const clients = this.clientsByMatch.get(matchId);
    if (!clients || clients.size === 0) return;

    const serialized = JSON.stringify(msg);
    const isBall = msg.type === 'ball' && typeof msg.seq === 'number';
    const ballSeq = isBall ? (msg.seq as number) : -1;

    for (const client of clients) {
      if (client.ws.readyState !== WebSocket.OPEN) continue;

      if (client.replaying) {
        // Buffer live messages arriving mid-replay to eliminate race condition (zero drops, zero duplicates)
        client.buffer.push(msg);
        continue;
      }

      if (isBall) {
        if (ballSeq <= client.lastSentBallSeq) continue; // Deduplicate strictly
        client.lastSentBallSeq = ballSeq;
      }

      client.ws.send(serialized);
    }
  }

  private async handleConnection(ws: WebSocket, rawUrl: string): Promise<void> {
    const url = new URL(rawUrl, 'http://localhost');
    const matchId = (url.searchParams.get('matchId') || 'demo').trim();
    const sinceParam = url.searchParams.get('since');
    const parsedSince = sinceParam !== null ? Number.parseInt(sinceParam, 10) : 0;
    const since = Number.isFinite(parsedSince) && parsedSince >= 0 ? parsedSince : 0;

    const client: ClientState = {
      ws,
      matchId,
      replaying: true,
      buffer: [],
      lastSentBallSeq: since,
      isAlive: true,
    };

    let set = this.clientsByMatch.get(matchId);
    if (!set) {
      set = new Set();
      this.clientsByMatch.set(matchId, set);
    }
    set.add(client);
    this.ensurePubSubHandler(matchId);

    ws.on('pong', () => {
      client.isAlive = true;
    });

    ws.on('message', (data) => {
      // Allow lightweight client ping or manual sync request
      try {
        const msg = JSON.parse(data.toString()) as { type?: string };
        if (msg.type === 'ping') {
          this.sendJson(ws, { type: 'pong', ts: Date.now() });
        }
      } catch {
        // Ignore non-JSON frames
      }
    });

    ws.on('close', () => {
      const matchSet = this.clientsByMatch.get(matchId);
      if (matchSet) {
        matchSet.delete(client);
        if (matchSet.size === 0) {
          this.clientsByMatch.delete(matchId);
          const handler = this.matchHandlers.get(matchId);
          if (handler) {
            this.pubsub.unsubscribe(matchId, handler);
            this.matchHandlers.delete(matchId);
          }
        }
      }
    });

    ws.on('error', () => {
      ws.close();
    });

    try {
      // 1. Replay every missed ball strictly after `since`, in ascending `seq` order, BEFORE live messages
      const missedRows = await this.db.all<BallRowDb>(
        `SELECT match_id, seq, event_json, commentary, commentary_source
         FROM balls
         WHERE match_id = ? AND seq > ?
         ORDER BY seq ASC`,
        [matchId, since]
      );

      for (const row of missedRows) {
        const ev = rowToBallEvent(row);
        if (ev.seq <= client.lastSentBallSeq) continue;
        client.lastSentBallSeq = ev.seq;
        this.sendJson(ws, ev);
      }

      // 2. Flush any live messages buffered while replay SQL query ran (deduplicating by seq)
      const buffered = client.buffer.splice(0, client.buffer.length);
      for (const msg of buffered) {
        if (msg.type === 'ball' && typeof msg.seq === 'number') {
          if (msg.seq <= client.lastSentBallSeq) continue;
          client.lastSentBallSeq = msg.seq;
        }
        this.sendJson(ws, msg);
      }

      // 3. Switch client to live streaming mode
      client.replaying = false;

      // 4. Send initial sync metadata + latest scoreboard snapshot
      const scoreboard = this.getScoreboardFn(matchId);
      this.sendJson(ws, {
        type: 'connected',
        matchId,
        since,
        replayedCount: missedRows.length,
        lastSeq: client.lastSentBallSeq,
        scoreboard,
        serverTime: Date.now(),
      });
    } catch (err) {
      console.error('[ws] Replay failed:', err);
      client.replaying = false;
      this.sendJson(ws, { type: 'error', error: 'Failed to replay missed balls' });
    }
  }

  close(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    this.wss.close();
  }
}
