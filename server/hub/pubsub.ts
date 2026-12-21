import { EventEmitter } from 'node:events';
import { Redis } from 'ioredis';
import { config } from '../config.js';

export type HubEventMessage = {
  type:
    | 'ball'
    | 'commentary'
    | 'chat'
    | 'leaderboard'
    | 'innings_summary'
    | 'over_complete'
    | 'match_reset'
    | 'scorecard';
  matchId: string;
  [key: string]: unknown;
};

type MessageHandler = (message: HubEventMessage) => void;

const CHANNEL_PREFIX = 'krikbuzz:match:';

export class MatchPubSub {
  private local = new EventEmitter();
  private pubClient: Redis | null = null;
  private subClient: Redis | null = null;
  private redisEnabled = false;
  private subscribedChannels = new Set<string>();
  private handlers = new Map<string, Set<MessageHandler>>();

  constructor() {
    this.local.setMaxListeners(500);
  }

  async init(): Promise<void> {
    if (!config.redisUrl) {
      console.log('[pubsub] Using in-process pub/sub hub (set REDIS_URL to scale across instances).');
      return;
    }

    try {
      this.pubClient = new Redis(config.redisUrl, { maxRetriesPerRequest: 3, lazyConnect: true });
      this.subClient = new Redis(config.redisUrl, { maxRetriesPerRequest: 3, lazyConnect: true });
      await Promise.all([this.pubClient.connect(), this.subClient.connect()]);

      this.subClient.on('message', (channel: string, raw: string) => {
        const matchId = channel.startsWith(CHANNEL_PREFIX)
          ? channel.slice(CHANNEL_PREFIX.length)
          : channel;
        try {
          const parsed = JSON.parse(raw) as HubEventMessage;
          this.dispatchLocal(matchId, parsed);
        } catch {
          // Ignore malformed pub/sub payloads
        }
      });

      this.redisEnabled = true;
      console.log('[pubsub] Redis pub/sub connected — multi-instance WS fan-out enabled!');
    } catch (err) {
      console.warn('[pubsub] Redis unavailable, falling back to in-process hub:', (err as Error).message);
      this.pubClient = null;
      this.subClient = null;
      this.redisEnabled = false;
    }
  }

  isRedisEnabled(): boolean {
    return this.redisEnabled;
  }

  private dispatchLocal(matchId: string, msg: HubEventMessage): void {
    const set = this.handlers.get(matchId);
    if (!set) return;
    for (const handler of set) {
      try {
        handler(msg);
      } catch {
        // Keep fan-out resilient against single listener errors
      }
    }
  }

  async subscribe(matchId: string, handler: MessageHandler): Promise<void> {
    let set = this.handlers.get(matchId);
    if (!set) {
      set = new Set();
      this.handlers.set(matchId, set);
    }
    set.add(handler);

    const channel = `${CHANNEL_PREFIX}${matchId}`;
    if (this.redisEnabled && this.subClient && !this.subscribedChannels.has(channel)) {
      this.subscribedChannels.add(channel);
      await this.subClient.subscribe(channel);
    }
  }

  unsubscribe(matchId: string, handler: MessageHandler): void {
    const set = this.handlers.get(matchId);
    if (!set) return;
    set.delete(handler);
    if (set.size === 0) {
      this.handlers.delete(matchId);
      const channel = `${CHANNEL_PREFIX}${matchId}`;
      if (this.redisEnabled && this.subClient && this.subscribedChannels.has(channel)) {
        this.subscribedChannels.delete(channel);
        void this.subClient.unsubscribe(channel);
      }
    }
  }

  async publish(matchId: string, message: HubEventMessage): Promise<void> {
    if (this.redisEnabled && this.pubClient) {
      try {
        await this.pubClient.publish(`${CHANNEL_PREFIX}${matchId}`, JSON.stringify(message));
        return;
      } catch (err) {
        console.warn('[pubsub] Redis publish failed, dispatching locally:', (err as Error).message);
      }
    }
    this.dispatchLocal(matchId, message);
  }

  async close(): Promise<void> {
    this.handlers.clear();
    this.subscribedChannels.clear();
    if (this.pubClient) {
      await this.pubClient.quit().catch(() => undefined);
      this.pubClient = null;
    }
    if (this.subClient) {
      await this.subClient.quit().catch(() => undefined);
      this.subClient = null;
    }
  }
}
