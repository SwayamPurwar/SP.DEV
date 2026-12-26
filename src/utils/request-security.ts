import { NextRequest } from "next/server";

/**
 * Forwarded headers are attacker-controlled unless the hosting platform
 * supplies a platform-specific header. Do not use x-forwarded-for here.
 */
export function getTrustedClientIp(request: Request): string {
  const proxyRealIp = process.env.TRUST_PROXY_REAL_IP === "true"
    ? request.headers.get("x-real-ip")?.trim()
    : undefined;
  return (
    request.headers.get("x-vercel-forwarded-for")?.trim() ||
    request.headers.get("cf-connecting-ip")?.trim() ||
    proxyRealIp ||
    "unknown"
  );
}

/** Blocks cross-site browser submissions. This is a CSRF/baseline abuse control,
 * not a replacement for rate limiting or bot protection. */
export function isSameOriginRequest(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  const fetchSite = request.headers.get("sec-fetch-site");
  if (!origin || fetchSite !== "same-origin") return false;

  try {
    return new URL(origin).origin === request.nextUrl.origin;
  } catch {
    return false;
  }
}
