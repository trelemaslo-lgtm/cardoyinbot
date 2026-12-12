import type { RateLimit } from './env';

/**
 * Fallback limiter used when the Cloudflare rate-limit binding is not configured (local dev, tests).
 * Per-isolate only — the binding is the real control in production.
 */
export class MemoryRateLimiter implements RateLimit {
  private hits = new Map<string, { count: number; resetAt: number }>();
  constructor(private readonly max: number, private readonly windowMs: number) {}

  async limit({ key }: { key: string }) {
    const now = Date.now();
    const entry = this.hits.get(key);
    if (!entry || entry.resetAt <= now) {
      this.hits.set(key, { count: 1, resetAt: now + this.windowMs });
      if (this.hits.size > 10_000) this.sweep(now);
      return { success: true };
    }
    entry.count++;
    return { success: entry.count <= this.max };
  }

  private sweep(now: number) {
    for (const [k, v] of this.hits) if (v.resetAt <= now) this.hits.delete(k);
  }
}
