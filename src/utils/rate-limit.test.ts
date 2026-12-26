import { describe, expect, it } from "vitest";
import { consumeLocalRateLimit } from "./rate-limit";

describe("consumeLocalRateLimit", () => {
  it("allows requests through the configured limit, then blocks the next request", () => {
    const store = new Map();

    expect(consumeLocalRateLimit(store, "visitor", 60_000, 2)).toBe(false);
    expect(consumeLocalRateLimit(store, "visitor", 60_000, 2)).toBe(false);
    expect(consumeLocalRateLimit(store, "visitor", 60_000, 2)).toBe(true);
  });

  it("keeps the fallback store bounded", () => {
    const store = new Map();
    for (let index = 0; index < 10; index += 1) {
      consumeLocalRateLimit(store, `visitor-${index}`, 60_000, 1, 5);
    }

    expect(store.size).toBeLessThanOrEqual(5);
  });
});
