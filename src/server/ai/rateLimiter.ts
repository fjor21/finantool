export interface RateLimitConfig {
  windowMs: number;
  maxRequestsPerUser: number;
  maxRequestsPerIp: number;
}

export interface RateLimitDecision {
  allowed: boolean;
  retryAfterSeconds: number;
  scope: 'user' | 'ip' | null;
}

export class SlidingWindowRateLimiter {
  private readonly userBuckets = new Map<string, number[]>();
  private readonly ipBuckets = new Map<string, number[]>();
  private readonly config: RateLimitConfig;
  private readonly nowFn: () => number;

  constructor(
    config: Partial<RateLimitConfig> = {},
    nowFn: () => number = () => Date.now()
  ) {
    this.config = {
      windowMs: Math.max(1000, config.windowMs ?? 60_000),
      maxRequestsPerUser: Math.max(1, config.maxRequestsPerUser ?? 10),
      maxRequestsPerIp: Math.max(1, config.maxRequestsPerIp ?? 30),
    };
    this.nowFn = nowFn;
  }

  checkAndRecord(uid: string, clientIp: string): RateLimitDecision {
    const now = this.nowFn();
    const cutoff = now - this.config.windowMs;

    const ipKey = clientIp || 'unknown';
    const ipTimestamps = (this.ipBuckets.get(ipKey) ?? []).filter((t) => t > cutoff);
    if (ipTimestamps.length >= this.config.maxRequestsPerIp) {
      this.ipBuckets.set(ipKey, ipTimestamps);
      const oldest = ipTimestamps[0] ?? now;
      return {
        allowed: false,
        retryAfterSeconds: Math.max(
          1,
          Math.ceil((oldest + this.config.windowMs - now) / 1000)
        ),
        scope: 'ip',
      };
    }

    const userTimestamps = (this.userBuckets.get(uid) ?? []).filter((t) => t > cutoff);
    if (userTimestamps.length >= this.config.maxRequestsPerUser) {
      this.userBuckets.set(uid, userTimestamps);
      const oldest = userTimestamps[0] ?? now;
      return {
        allowed: false,
        retryAfterSeconds: Math.max(
          1,
          Math.ceil((oldest + this.config.windowMs - now) / 1000)
        ),
        scope: 'user',
      };
    }

    ipTimestamps.push(now);
    userTimestamps.push(now);
    this.ipBuckets.set(ipKey, ipTimestamps);
    this.userBuckets.set(uid, userTimestamps);
    this.pruneIfNeeded(cutoff);

    return {
      allowed: true,
      retryAfterSeconds: 0,
      scope: null,
    };
  }

  private pruneIfNeeded(cutoff: number): void {
    if (this.userBuckets.size > 2000) {
      for (const [key, stamps] of this.userBuckets.entries()) {
        const active = stamps.filter((t) => t > cutoff);
        if (active.length === 0) {
          this.userBuckets.delete(key);
        } else {
          this.userBuckets.set(key, active);
        }
      }
    }
    if (this.ipBuckets.size > 2000) {
      for (const [key, stamps] of this.ipBuckets.entries()) {
        const active = stamps.filter((t) => t > cutoff);
        if (active.length === 0) {
          this.ipBuckets.delete(key);
        } else {
          this.ipBuckets.set(key, active);
        }
      }
    }
  }
}
