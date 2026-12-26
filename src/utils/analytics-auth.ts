import { createHmac, timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";

export const ANALYTICS_SESSION_COOKIE = "analytics_session";
export const ANALYTICS_SESSION_MAX_AGE_SECONDS = 60 * 60 * 8;

function configuredKey(): string | null {
  return process.env.ANALYTICS_DASHBOARD_KEY || null;
}

function constantTimeEqual(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer);
}

function sign(expiresAt: number): string | null {
  const key = configuredKey();
  if (!key) return null;

  return createHmac("sha256", key)
    .update(`analytics-session:${expiresAt}`)
    .digest("base64url");
}

export function isAnalyticsPasswordValid(password: string): boolean {
  const key = configuredKey();
  return Boolean(key && password && constantTimeEqual(password, key));
}

export function createAnalyticsSession(now = Date.now()): string | null {
  const expiresAt = now + ANALYTICS_SESSION_MAX_AGE_SECONDS * 1000;
  const signature = sign(expiresAt);
  return signature ? `${expiresAt}.${signature}` : null;
}

export function isAnalyticsSessionValid(request: NextRequest, now = Date.now()): boolean {
  const value = request.cookies.get(ANALYTICS_SESSION_COOKIE)?.value;
  if (!value) return false;

  const [expiresAtValue, signature, ...extra] = value.split(".");
  const expiresAt = Number(expiresAtValue);
  if (extra.length || !Number.isSafeInteger(expiresAt) || expiresAt <= now || !signature) {
    return false;
  }

  const expectedSignature = sign(expiresAt);
  return Boolean(expectedSignature && constantTimeEqual(signature, expectedSignature));
}
