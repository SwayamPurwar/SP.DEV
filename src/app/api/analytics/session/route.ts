import { NextRequest, NextResponse } from "next/server";
import {
  ANALYTICS_SESSION_COOKIE,
  ANALYTICS_SESSION_MAX_AGE_SECONDS,
  createAnalyticsSession,
  isAnalyticsPasswordValid,
  isAnalyticsSessionValid,
} from "@/utils/analytics-auth";
import { getTrustedClientIp, isSameOriginRequest } from "@/utils/request-security";
import { consumeRateLimit, RateLimitUnavailableError, type RateLimitEntry } from "@/utils/rate-limit";

const attempts = new Map<string, RateLimitEntry>();
const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 10;

function withSessionCookie(response: NextResponse, session: string) {
  response.cookies.set(ANALYTICS_SESSION_COOKIE, session, {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: ANALYTICS_SESSION_MAX_AGE_SECONDS,
    priority: "high",
  });
  return response;
}

export function GET(request: NextRequest) {
  return NextResponse.json({ authenticated: isAnalyticsSessionValid(request) });
}

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  }

  const ip = getTrustedClientIp(request);
  try {
    if (await consumeRateLimit(attempts, "analytics_session", ip, WINDOW_MS, MAX_ATTEMPTS)) {
      return NextResponse.json({ error: "Too many sign-in attempts. Please try again later." }, { status: 429 });
    }

    const body: unknown = await request.json();
    const password = body && typeof body === "object" && typeof (body as Record<string, unknown>).password === "string"
      ? (body as Record<string, string>).password
      : "";

    if (!isAnalyticsPasswordValid(password)) {
      return NextResponse.json({ error: "Invalid dashboard key" }, { status: 401 });
    }

    const session = createAnalyticsSession();
    if (!session) {
      return NextResponse.json({ error: "Analytics authentication is not configured" }, { status: 503 });
    }

    return withSessionCookie(NextResponse.json({ ok: true }), session);
  } catch (error) {
    if (error instanceof RateLimitUnavailableError) {
      return NextResponse.json({ error: "Sign-in protection is temporarily unavailable." }, { status: 503 });
    }
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }
}

export function DELETE(request: NextRequest) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  }

  const response = NextResponse.json({ ok: true });
  response.cookies.set(ANALYTICS_SESSION_COOKIE, "", {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  return response;
}
