import { NextRequest, NextResponse } from "next/server";
import { getServerDatabase } from "@/utils/firebase-server";
import { getTrustedClientIp, isSameOriginRequest } from "@/utils/request-security";
import { consumeRateLimit, RateLimitUnavailableError, type RateLimitEntry } from "@/utils/rate-limit";

type TerminalMessage = { id: string; text: string; timestamp: number };
const requests = new Map<string, RateLimitEntry>();
const WINDOW_MS = 60_000;
const MAX_REQUESTS = 30;
const SESSION_COOKIE = "terminal_session";

async function isRateLimited(request: Request) {
  return consumeRateLimit(requests, "terminal", getTrustedClientIp(request), WINDOW_MS, MAX_REQUESTS);
}

async function removeStalePresence() {
  const db = getServerDatabase();
  const cutoff = Date.now() - 90_000;
  const staleSnapshot = await db.ref("presence").orderByValue().endAt(cutoff).limitToFirst(100).once("value");
  const staleEntries = staleSnapshot.val() as Record<string, number> | null;
  if (!staleEntries) return;

  const deletes = Object.fromEntries(Object.keys(staleEntries).map((id) => [id, null]));
  await db.ref("presence").update(deletes);
}

async function removeExpiredMessages() {
  const db = getServerDatabase();
  const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
  const snapshot = await db.ref("messages").orderByChild("timestamp").endAt(cutoff).limitToFirst(100).once("value");
  const expired = snapshot.val() as Record<string, unknown> | null;
  if (!expired) return;
  await db.ref("messages").update(Object.fromEntries(Object.keys(expired).map((id) => [id, null])));
}

export async function GET(request: NextRequest) {
  const sessionId = request.cookies.get(SESSION_COOKIE)?.value || crypto.randomUUID();

  try {
    if (await isRateLimited(request)) return NextResponse.json({ error: "Too many requests" }, { status: 429 });
    const db = getServerDatabase();
    const snapshot = await db.ref("messages").orderByChild("timestamp").limitToLast(15).once("value");
    const messages = Object.entries(snapshot.val() ?? {})
      .flatMap(([id, raw]) => {
        const value = raw as Record<string, unknown>;
        return typeof value.text === "string" && typeof value.timestamp === "number"
          ? [{ id, text: value.text, timestamp: value.timestamp }]
          : [];
      })
      .sort((a, b) => a.timestamp - b.timestamp) as TerminalMessage[];

    const cutoff = Date.now() - 90_000;
    const presence = (await db.ref("presence").orderByValue().startAt(cutoff).once("value")).val() as Record<string, number> | null;
    const onlineCount = presence ? Object.keys(presence).length : 0;
    const response = NextResponse.json({ messages, onlineCount });
    response.cookies.set(SESSION_COOKIE, sessionId, {
      httpOnly: true,
      sameSite: "strict",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24,
    });
    return response;
  } catch (error) {
    if (error instanceof RateLimitUnavailableError) {
      return NextResponse.json({ error: "Request protection is temporarily unavailable." }, { status: 503 });
    }
    return NextResponse.json({ error: "Terminal unavailable" }, { status: 503 });
  }
}

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });

  try {
    if (await isRateLimited(request)) return NextResponse.json({ error: "Too many requests" }, { status: 429 });
    const body: unknown = await request.json();
    const record = body && typeof body === "object" ? body as Record<string, unknown> : {};
    const sessionId = request.cookies.get(SESSION_COOKIE)?.value;
    const type = record.type;
    if (!sessionId || !/^[a-f0-9-]{36}$/i.test(sessionId)) return NextResponse.json({ error: "Terminal session required" }, { status: 403 });

    const db = getServerDatabase();
    if (type === "presence") {
      await db.ref(`presence/${sessionId}`).set(Date.now());
      void removeStalePresence().catch(() => undefined);
      return NextResponse.json({ ok: true });
    }

    const text = typeof record.text === "string" ? record.text.trim() : "";
    if (type !== "message" || !text || text.length > 500) return NextResponse.json({ error: "Invalid message" }, { status: 400 });
    const messageRef = await db.ref("messages").push({ text, timestamp: Date.now() });
    void removeExpiredMessages().catch(() => undefined);
    return NextResponse.json({ ok: true, id: messageRef.key });
  } catch (error) {
    if (error instanceof RateLimitUnavailableError) {
      return NextResponse.json({ error: "Request protection is temporarily unavailable." }, { status: 503 });
    }
    return NextResponse.json({ error: "Terminal unavailable" }, { status: 503 });
  }
}
