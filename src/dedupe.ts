export class AlertDeduplicator {
  private readonly seen = new Map<string, number>();

  constructor(
    private readonly ttlMs: number,
    private readonly maxEntries = 5000,
  ) {}

  checkAndRemember(key: string, now = Date.now()): boolean {
    if (this.ttlMs <= 0 || !key) return false;
    this.prune(now);
    const expiresAt = this.seen.get(key);
    if (expiresAt !== undefined && expiresAt > now) {
      return true;
    }
    this.seen.set(key, now + this.ttlMs);
    if (this.seen.size > this.maxEntries) {
      const oldestKey = this.seen.keys().next().value;
      if (oldestKey !== undefined) {
        this.seen.delete(oldestKey);
      }
    }
    return false;
  }

  private prune(now: number): void {
    for (const [k, exp] of this.seen) {
      if (exp <= now) {
        this.seen.delete(k);
      }
    }
  }
}
