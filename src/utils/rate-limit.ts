export type RateLimitEntry = { count: number; resetAt: number };

export class RateLimitUnavailableError extends Error {
  constructor() {
    super("A trusted client IP and shared rate-limit store are required in production.");
    this.name = "RateLimitUnavailableError";
  }
}

/** A bounded fallback limiter for single-process development deployments.
 * Production should use a shared edge/KV limiter when the application scales. */
export function consumeLocalRateLimit(
  store: Map<string, RateLimitEntry>,
  key: string,
  windowMs: number,
  maxRequests: number,
  maxEntries = 10_000,
): boolean {
  const now = Date.now();

  for (const [entryKey, entry] of store) {
    if (entry.resetAt <= now) store.delete(entryKey);
  }
  while (store.size >= maxEntries) {
    const oldestKey = store.keys().next().value;
    if (oldestKey === undefined) break;
    store.delete(oldestKey);
  }

  const existing = store.get(key);
  if (!existing) {
    store.set(key, { count: 1, resetAt: now + windowMs });
    return false;
  }

  store.delete(key);
  existing.count += 1;
  store.set(key, existing);
  return existing.count > maxRequests;
}
import { getServerDatabase } from "@/utils/firebase-server";


function safeKey(key: string): string {
  return encodeURIComponent(key).replaceAll(".", "%2E");
}

/**
 * Uses Realtime Database transactions when configured, which keeps limits
 * consistent across serverless instances. The bounded local limiter is only a
 * development/configuration fallback.
 */
export async function consumeRateLimit(
  store: Map<string, RateLimitEntry>,
  namespace: string,
  key: string,
  windowMs: number,
  maxRequests: number,
): Promise<boolean> {
  const now = Date.now();
  if (process.env.NODE_ENV === "production" && key === "unknown") {
    throw new RateLimitUnavailableError();
  }

  try {
    const db = getServerDatabase();
    const collection = db.ref(`rate_limits/${namespace}`);
    const target = collection.child(safeKey(key));
    const transaction = await target.transaction((current: RateLimitEntry | null) => {
      if (!current || current.resetAt <= now) return { count: 1, resetAt: now + windowMs };
      return { count: current.count + 1, resetAt: current.resetAt };
    });

    // Remove expired records incrementally so rate-limit storage stays bounded.
    void collection.orderByChild("resetAt").endAt(now).limitToFirst(100).once("value")
      .then((snapshot) => {
        const expired = snapshot.val() as Record<string, unknown> | null;
        if (!expired) return;
        return collection.update(Object.fromEntries(Object.keys(expired).map((entry) => [entry, null])));
      })
      .catch(() => undefined);

    const entry = transaction.snapshot.val() as RateLimitEntry;
    return entry.count > maxRequests;
  } catch {
    if (process.env.NODE_ENV === "production") {
      throw new RateLimitUnavailableError();
    }
    return consumeLocalRateLimit(store, key, windowMs, maxRequests);
  }
}
