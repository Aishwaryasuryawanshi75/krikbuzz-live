import type {
  AuthUser,
  BallEvent,
  ChatMessage,
  InningsSummary,
  LeaderboardEntry,
  MatchListItem,
  PredictionBucket,
  PredictionRecord,
  Scoreboard,
} from '../types';

const TOKEN_KEY = 'krikbuzz_token';
const USER_KEY = 'krikbuzz_user';

export class ApiError extends Error {
  status: number;
  reason?: string;
  retryAfterSec?: number;

  constructor(message: string, status: number, extra?: { reason?: string; retryAfterSec?: number }) {
    super(message);
    this.status = status;
    this.reason = extra?.reason;
    this.retryAfterSec = extra?.retryAfterSec;
  }
}

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function getStoredUser(): AuthUser | null {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? (JSON.parse(raw) as AuthUser) : null;
  } catch {
    return null;
  }
}

export function storeAuth(token: string, user: AuthUser): void {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function clearAuth(): void {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(init.headers);
  if (!headers.has('Content-Type') && init.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(path, { ...init, headers });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;

  if (!res.ok) {
    throw new ApiError(
      typeof data.error === 'string' ? data.error : `Request failed (${res.status})`,
      res.status,
      {
        reason: typeof data.reason === 'string' ? data.reason : undefined,
        retryAfterSec: typeof data.retryAfterSec === 'number' ? data.retryAfterSec : undefined,
      }
    );
  }
  return data as T;
}

export const api = {
  health: () => request<{ status: string; aiProvider: string; redis: boolean; database: string; wsClients: number }>('/api/health'),

  signup: (email: string, password: string, name: string) =>
    request<{ token: string; user: AuthUser }>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({ email, password, name }),
    }),

  login: (email: string, password: string) =>
    request<{ token: string; user: AuthUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  me: () => request<{ user: AuthUser }>('/api/auth/me'),

  getMatches: () => request<{ matches: MatchListItem[] }>('/api/matches'),

  getMatch: (matchId: string) =>
    request<{ match: Scoreboard; paused: boolean; summaries: InningsSummary[] }>(`/api/matches/${matchId}`),

  getBalls: (matchId: string, since = 0) =>
    request<{ balls: BallEvent[]; lastSeq: number }>(`/api/matches/${matchId}/balls?since=${since}`),

  getLeaderboard: (matchId: string) =>
    request<{ leaderboard: LeaderboardEntry[] }>(`/api/matches/${matchId}/leaderboard`),

  getMyPredictions: (matchId: string) =>
    request<{ predictions: PredictionRecord[] }>(`/api/matches/${matchId}/predictions/me`),

  submitPrediction: (matchId: string, innings: number, over: number, bucket: PredictionBucket) =>
    request<{ prediction: PredictionRecord }>(`/api/matches/${matchId}/predictions`, {
      method: 'POST',
      body: JSON.stringify({ innings, over, bucket }),
    }),

  getChat: (matchId: string) =>
    request<{ messages: ChatMessage[] }>(`/api/matches/${matchId}/chat`),

  sendChat: (matchId: string, text: string) =>
    request<{ message: ChatMessage; remainingInWindow: number }>(`/api/matches/${matchId}/chat`, {
      method: 'POST',
      body: JSON.stringify({ text }),
    }),

  askMatch: (matchId: string, question: string) =>
    request<{ answer: string; grounded: boolean; refused: boolean; provider: string; guardrailNote?: string }>(
      `/api/matches/${matchId}/ask`,
      {
        method: 'POST',
        body: JSON.stringify({ question }),
      }
    ),

  simulate: (matchId: string, payload: { action?: 'ball' | 'pause' | 'resume' | 'reset'; outcome?: string }) =>
    request<{ status: string; paused?: boolean; ball?: BallEvent; scoreboard?: Scoreboard }>(
      `/api/matches/${matchId}/simulate`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  getVapidPublicKey: () => request<{ configured: boolean; publicKey: string }>('/api/push/vapid-public-key'),

  savePushSubscription: (subscription: PushSubscriptionJSON, matchId: string) =>
    request<{ subscribed: boolean }>('/api/push/subscribe', {
      method: 'POST',
      body: JSON.stringify({ subscription, matchId }),
    }),
};
