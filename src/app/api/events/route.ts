import { NextRequest, NextResponse } from "next/server";
import { getServerDatabase } from "@/utils/firebase-server";
import { getTrustedClientIp, isSameOriginRequest } from "@/utils/request-security";
import { consumeRateLimit, RateLimitUnavailableError, type RateLimitEntry } from "@/utils/rate-limit";

type EventProps = Record<string, string | number | boolean>;

const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 60;
const eventStore = new Map<string, RateLimitEntry>();

function isValidEventName(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    value.length <= 80 &&
    ALLOWED_EVENT_NAMES.has(value)
  );
}

const ALLOWED_EVENT_NAMES = new Set([
  "project_click",
  "work_project_click",
  "work_filter_select",
  "resume_cta_click",
  "work_hub_cta_click",
  "about_cta_click",
  "contact_submit_attempt",
  "contact_submit_success",
  "contact_submit_failure",
]);

function toValidProps(value: unknown): EventProps {
  if (!value || typeof value !== "object") {
    return {};
  }

  const props: EventProps = {};
  for (const [key, propValue] of Object.entries(value)) {
    if (
      key.length <= 60 &&
      (typeof propValue === "string" || typeof propValue === "number" || typeof propValue === "boolean")
    ) {
      props[key] = propValue;
    }
  }

  return props;
}

function toMaskedIp(ip: string): string {
  if (ip.includes(".")) {
    const parts = ip.split(".");
    return `${parts[0]}.${parts[1]}.x.x`;
  }

  if (ip.includes(":")) {
    const parts = ip.split(":");
    return `${parts.slice(0, 3).join(":")}:xxxx`;
  }

  return "unknown";
}

function getPathFromReferer(referer: string | null): string {
  if (!referer) {
    return "unknown";
  }

  try {
    return new URL(referer).pathname || "unknown";
  } catch {
    return "unknown";
  }
}

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  }

  const ip = getTrustedClientIp(request);

  try {
    if (await consumeRateLimit(eventStore, "events", ip, RATE_LIMIT_WINDOW_MS, RATE_LIMIT_MAX_REQUESTS)) {
      return NextResponse.json({ error: "Too many events" }, { status: 429 });
    }

    const body: unknown = await request.json();
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
    }

    const record = body as Record<string, unknown>;
    if (!isValidEventName(record.event)) {
      return NextResponse.json({ error: "Invalid event" }, { status: 400 });
    }

    const props = toValidProps(record.props);
    const path = getPathFromReferer(request.headers.get("referer"));
    const timestamp = Date.now();

    const eventPayload = {
      event: record.event,
      props,
      path,
      timestamp,
      ip: toMaskedIp(ip),
      userAgent: request.headers.get("user-agent") || "unknown",
    };

    let persisted = true;

    try {
      const db = getServerDatabase();
      const eventsRef = db.ref("analytics/events");
      const eventRef = eventsRef.push();
      await eventRef.set(eventPayload);
    } catch (error) {
      // Event persistence should never break user flows.
      persisted = false;
      console.warn("Failed to write analytics event to Firebase", error);
    }

    console.info("Analytics event", {
      event: eventPayload.event,
      props,
      path,
      ip: eventPayload.ip,
      userAgent: eventPayload.userAgent,
    });

    return NextResponse.json(
      { ok: true, persisted },
      { status: persisted ? 200 : 202 },
    );
  } catch (error) {
    if (error instanceof RateLimitUnavailableError) {
      return NextResponse.json({ error: "Event protection is temporarily unavailable." }, { status: 503 });
    }
    console.error("Events API error", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
