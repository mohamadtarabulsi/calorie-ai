/**
 * In-memory limits for one server instance. They keep a public demo from running up a bill;
 * the hard ceiling is the spend limit on the API key itself.
 */

export type Clock = () => number;

/** At most `limit` requests per key in any `windowMs` span. */
export class WindowLimiter {
  private readonly hits = new Map<string, number[]>();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
    private readonly now: Clock = Date.now,
  ) {}

  /** Records a hit if allowed. When not, `retryAfterSec` says when the oldest hit leaves the window. */
  take(key: string): { ok: boolean; retryAfterSec: number } {
    const t = this.now();
    const recent = (this.hits.get(key) ?? []).filter((h) => t - h < this.windowMs);
    if (recent.length >= this.limit) {
      this.hits.set(key, recent);
      return { ok: false, retryAfterSec: Math.max(1, Math.ceil((recent[0] + this.windowMs - t) / 1000)) };
    }
    recent.push(t);
    this.hits.set(key, recent);
    if (this.hits.size > 10_000) this.prune(t);
    return { ok: true, retryAfterSec: 0 };
  }

  private prune(t: number) {
    for (const [key, list] of this.hits) {
      if (list.every((h) => t - h >= this.windowMs)) this.hits.delete(key);
    }
  }
}

/** At most `max` requests per UTC day. */
export class DailyBudget {
  private day = '';
  private used = 0;

  constructor(
    private readonly max: number,
    private readonly now: Clock = Date.now,
  ) {}

  take(): boolean {
    const today = new Date(this.now()).toISOString().slice(0, 10);
    if (today !== this.day) {
      this.day = today;
      this.used = 0;
    }
    if (this.used >= this.max) return false;
    this.used += 1;
    return true;
  }
}
