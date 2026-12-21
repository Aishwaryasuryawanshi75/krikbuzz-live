export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
}

/**
 * Sliding-window in-memory rate limiter.
 * Default chat requirement (M5): max 5 messages per 10 seconds.
 */
export class SlidingWindowRateLimiter {
  private buckets = new Map<string, number[]>();
  private maxEvents: number;
  private windowMs: number;
  private cleanupTimer: NodeJS.Timeout;

  constructor(maxEvents: number, windowMs: number) {
    this.maxEvents = maxEvents;
    this.windowMs = windowMs;

    this.cleanupTimer = setInterval(() => {
      const cutoff = Date.now() - this.windowMs;
      for (const [key, timestamps] of this.buckets.entries()) {
        const filtered = timestamps.filter((t) => t > cutoff);
        if (filtered.length === 0) {
          this.buckets.delete(key);
        } else {
          this.buckets.set(key, filtered);
        }
      }
    }, Math.max(this.windowMs, 30_000));
    this.cleanupTimer.unref?.();
  }

  check(key: string): RateLimitResult {
    const now = Date.now();
    const cutoff = now - this.windowMs;
    const prev = this.buckets.get(key) ?? [];
    const active = prev.filter((t) => t > cutoff);

    if (active.length >= this.maxEvents) {
      const oldest = active[0];
      const retryMs = Math.max(100, oldest + this.windowMs - now);
      this.buckets.set(key, active);
      return {
        allowed: false,
        remaining: 0,
        retryAfterSec: Math.ceil(retryMs / 1000),
      };
    }

    active.push(now);
    this.buckets.set(key, active);
    return {
      allowed: true,
      remaining: this.maxEvents - active.length,
      retryAfterSec: 0,
    };
  }
}
