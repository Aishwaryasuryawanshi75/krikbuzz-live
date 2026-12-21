import type {
  BallEvent,
  ChatMessage,
  ConnectionStatus,
  InningsSummary,
  LeaderboardEntry,
  Scoreboard,
} from '../types';

export interface WsCallbacks {
  onStatus: (status: ConnectionStatus) => void;
  onConnected: (payload: { replayedCount: number; lastSeq: number; scoreboard: Scoreboard | null }) => void;
  onBall: (ball: BallEvent, scoreboard?: Scoreboard) => void;
  onCommentary: (payload: { seq: number; commentary: string; commentarySource: string }) => void;
  onChat: (message: ChatMessage) => void;
  onLeaderboard: (leaderboard: LeaderboardEntry[]) => void;
  onOverComplete: (payload: { innings: number; over: number; actualRuns: number; leaderboard: LeaderboardEntry[] }) => void;
  onInningsSummary: (summary: InningsSummary) => void;
  onScorecard: (scoreboard: Scoreboard) => void;
  onMatchReset: (payload: { cycle: number; lastSeq: number; scoreboard: Scoreboard }) => void;
}

export class ResilientMatchSocket {
  private matchId: string;
  private lastSeq = 0;
  private ws: WebSocket | null = null;
  private reconnectTimer: number | null = null;
  private attempt = 0;
  private disposed = false;
  private callbacks: WsCallbacks;

  constructor(matchId: string, initialSince: number, callbacks: WsCallbacks) {
    this.matchId = matchId;
    this.lastSeq = Math.max(0, initialSince);
    this.callbacks = callbacks;
  }

  getLastSeq(): number {
    return this.lastSeq;
  }

  setLastSeq(seq: number): void {
    if (seq > this.lastSeq) this.lastSeq = seq;
  }

  connect(): void {
    if (this.disposed) return;

    if (!navigator.onLine) {
      this.callbacks.onStatus('offline');
      return;
    }

    this.callbacks.onStatus(this.attempt === 0 ? 'connecting' : 'reconnecting');

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${protocol}//${window.location.host}/ws?matchId=${encodeURIComponent(this.matchId)}&since=${this.lastSeq}`;

    try {
      this.ws = new WebSocket(url);
    } catch {
      this.scheduleReconnect();
      return;
    }

    this.ws.onopen = () => {
      this.attempt = 0;
      this.callbacks.onStatus('live');
    };

    this.ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data as string) as Record<string, unknown>;
        const type = data.type;

        if (type === 'connected') {
          const seq = typeof data.lastSeq === 'number' ? data.lastSeq : this.lastSeq;
          if (seq > this.lastSeq) this.lastSeq = seq;
          this.callbacks.onConnected({
            replayedCount: Number(data.replayedCount ?? 0),
            lastSeq: this.lastSeq,
            scoreboard: (data.scoreboard as Scoreboard | null) ?? null,
          });
        } else if (type === 'ball') {
          const ball = data as unknown as BallEvent;
          if (typeof ball.seq === 'number' && ball.seq > this.lastSeq) {
            this.lastSeq = ball.seq;
          }
          this.callbacks.onBall(ball, data.scoreboard as Scoreboard | undefined);
        } else if (type === 'commentary') {
          this.callbacks.onCommentary({
            seq: Number(data.seq),
            commentary: String(data.commentary ?? ''),
            commentarySource: String(data.commentarySource ?? 'grounded-engine'),
          });
        } else if (type === 'chat' && data.message) {
          this.callbacks.onChat(data.message as ChatMessage);
        } else if (type === 'leaderboard' && Array.isArray(data.leaderboard)) {
          this.callbacks.onLeaderboard(data.leaderboard as LeaderboardEntry[]);
        } else if (type === 'over_complete') {
          this.callbacks.onOverComplete({
            innings: Number(data.innings),
            over: Number(data.over),
            actualRuns: Number(data.actualRuns),
            leaderboard: (data.leaderboard as LeaderboardEntry[]) ?? [],
          });
        } else if (type === 'innings_summary' && data.summary) {
          this.callbacks.onInningsSummary(data.summary as InningsSummary);
        } else if (type === 'scorecard' && data.scoreboard) {
          this.callbacks.onScorecard(data.scoreboard as Scoreboard);
        } else if (type === 'match_reset' && data.scoreboard) {
          const seq = typeof data.lastSeq === 'number' ? data.lastSeq : this.lastSeq;
          if (seq > this.lastSeq) this.lastSeq = seq;
          this.callbacks.onMatchReset({
            cycle: Number(data.cycle),
            lastSeq: seq,
            scoreboard: data.scoreboard as Scoreboard,
          });
        }
      } catch {
        // Ignore malformed payloads
      }
    };

    this.ws.onclose = () => {
      if (this.disposed) return;
      if (!navigator.onLine) {
        this.callbacks.onStatus('offline');
      } else {
        this.scheduleReconnect();
      }
    };

    this.ws.onerror = () => {
      this.ws?.close();
    };
  }

  private scheduleReconnect(): void {
    if (this.disposed || this.reconnectTimer !== null) return;
    this.attempt += 1;
    this.callbacks.onStatus('reconnecting');
    const delay = Math.min(8000, 600 * Math.pow(1.6, Math.min(this.attempt, 6)));
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delay);
  }

  reconnectNow(): void {
    if (this.disposed) return;
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.attempt = 0;
    if (this.ws) {
      try {
        this.ws.onclose = null;
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.connect();
  }

  dispose(): void {
    this.disposed = true;
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.onclose = null;
      this.ws.close();
      this.ws = null;
    }
  }
}
