import { afterEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import {
  ANALYTICS_SESSION_COOKIE,
  ANALYTICS_SESSION_MAX_AGE_SECONDS,
  createAnalyticsSession,
  isAnalyticsPasswordValid,
  isAnalyticsSessionValid,
} from "./analytics-auth";

const originalKey = process.env.ANALYTICS_DASHBOARD_KEY;

afterEach(() => {
  if (originalKey === undefined) delete process.env.ANALYTICS_DASHBOARD_KEY;
  else process.env.ANALYTICS_DASHBOARD_KEY = originalKey;
});

describe("analytics authentication", () => {
  it("creates a signed, expiring session without exposing the dashboard key", () => {
    process.env.ANALYTICS_DASHBOARD_KEY = "test-dashboard-key";
    const now = 1_700_000_000_000;
    const session = createAnalyticsSession(now);

    expect(session).toBeTruthy();
    expect(session).not.toContain("test-dashboard-key");
    expect(
      isAnalyticsSessionValid(
        new NextRequest("https://example.com/api/analytics/summary", {
          headers: { cookie: `${ANALYTICS_SESSION_COOKIE}=${session}` },
        }),
        now + 1,
      ),
    ).toBe(true);
    expect(
      isAnalyticsSessionValid(
        new NextRequest("https://example.com/api/analytics/summary", {
          headers: { cookie: `${ANALYTICS_SESSION_COOKIE}=${session}tampered` },
        }),
        now + 1,
      ),
    ).toBe(false);
    expect(
      isAnalyticsSessionValid(
        new NextRequest("https://example.com/api/analytics/summary", {
          headers: { cookie: `${ANALYTICS_SESSION_COOKIE}=${session}` },
        }),
        now + ANALYTICS_SESSION_MAX_AGE_SECONDS * 1000 + 1,
      ),
    ).toBe(false);
  });

  it("compares the submitted key without accepting empty or incorrect values", () => {
    process.env.ANALYTICS_DASHBOARD_KEY = "test-dashboard-key";
    expect(isAnalyticsPasswordValid("test-dashboard-key")).toBe(true);
    expect(isAnalyticsPasswordValid("wrong-key")).toBe(false);
    expect(isAnalyticsPasswordValid("")).toBe(false);
  });
});
