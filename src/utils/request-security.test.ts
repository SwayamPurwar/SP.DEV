import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { getTrustedClientIp, isSameOriginRequest } from "./request-security";

describe("request security helpers", () => {
  it("uses platform-provided IP headers and ignores x-real-ip by default", () => {
    const request = new Request("https://example.com", {
      headers: { "cf-connecting-ip": "203.0.113.10", "x-real-ip": "203.0.113.11" },
    });
    expect(getTrustedClientIp(request)).toBe("203.0.113.10");
    expect(getTrustedClientIp(new Request("https://example.com", { headers: { "x-real-ip": "203.0.113.11" } }))).toBe("unknown");
  });

  it("accepts a same-origin browser request and rejects cross-site requests", () => {
    const valid = new NextRequest("https://example.com/api/contact", {
      headers: { origin: "https://example.com", "sec-fetch-site": "same-origin" },
    });
    const invalid = new NextRequest("https://example.com/api/contact", {
      headers: { origin: "https://attacker.example", "sec-fetch-site": "cross-site" },
    });

    expect(isSameOriginRequest(valid)).toBe(true);
    expect(isSameOriginRequest(invalid)).toBe(false);
  });
});
