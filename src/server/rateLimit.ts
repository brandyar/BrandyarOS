import type { NextFunction, Request, Response } from 'express';

interface WindowEntry {
  timestamps: number[];
}

interface RateLimitOptions {
  bucket: string;
  windowMs: number;
  maxRequests: number;
  keyExtractor?: (req: Request) => string;
  message?: string;
}

const stores = new Map<string, Map<string, WindowEntry>>();
const MAX_KEYS_PER_BUCKET = 5000;

function getBucketStore(bucket: string): Map<string, WindowEntry> {
  let store = stores.get(bucket);
  if (!store) {
    store = new Map<string, WindowEntry>();
    stores.set(bucket, store);
  }
  return store;
}

function getNormalizedIp(req: Request): string {
  return (req.ip || req.socket.remoteAddress || 'unknown').slice(0, 80);
}

export function createRateLimiter(options: RateLimitOptions) {
  const store = getBucketStore(options.bucket);

  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    const cutoff = now - options.windowMs;
    const key = options.keyExtractor
      ? options.keyExtractor(req)
      : getNormalizedIp(req);

    // Prevent unbounded memory growth on long-running self-hosted containers
    if (store.size >= MAX_KEYS_PER_BUCKET && !store.has(key)) {
      for (const [k, v] of store.entries()) {
        if (v.timestamps.length === 0 || v.timestamps[v.timestamps.length - 1] <= cutoff) {
          store.delete(k);
        }
      }
      if (store.size >= MAX_KEYS_PER_BUCKET) {
        const oldestKey = store.keys().next().value;
        if (oldestKey) store.delete(oldestKey);
      }
    }

    const entry = store.get(key) ?? { timestamps: [] };
    entry.timestamps = entry.timestamps.filter((ts) => ts > cutoff);

    if (entry.timestamps.length >= options.maxRequests) {
      const oldestInWindow = entry.timestamps[0] ?? now;
      const retryAfterSec = Math.max(
        1,
        Math.ceil((oldestInWindow + options.windowMs - now) / 1000),
      );
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        error:
          options.message ??
          `Too many requests. Please try again in ${retryAfterSec} seconds.`,
      });
      return;
    }

    entry.timestamps.push(now);
    store.set(key, entry);
    next();
  };
}
