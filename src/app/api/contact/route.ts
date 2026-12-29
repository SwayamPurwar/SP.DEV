import { NextRequest, NextResponse } from "next/server";
import { getTrustedClientIp, isSameOriginRequest } from "@/utils/request-security";
import { consumeRateLimit, RateLimitUnavailableError, type RateLimitEntry } from "@/utils/rate-limit";

interface ContactPayload {
  name: string;
  email: string;
  message: string;
  company?: string;
}

const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 5;
const submissionStore = new Map<string, RateLimitEntry>();

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function toSafeString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function validatePayload(payload: ContactPayload): string | null {
  if (!payload.name || payload.name.length < 2 || payload.name.length > 80) {
    return "Name must be between 2 and 80 characters.";
  }

  if (!payload.email || !EMAIL_REGEX.test(payload.email) || payload.email.length > 160) {
    return "Email must be valid and under 160 characters.";
  }

  if (!payload.message || payload.message.length < 10 || payload.message.length > 3000) {
    return "Message must be between 10 and 3000 characters.";
  }

  return null;
}

async function sendViaResend(payload: ContactPayload): Promise<{ ok: boolean; status: number }> {
  const apiKey = process.env.RESEND_API_KEY;
  const toEmail = process.env.CONTACT_TO_EMAIL;
  const fromEmail = process.env.CONTACT_FROM_EMAIL || "onboarding@resend.dev";

  if (!apiKey || !toEmail) {
    return { ok: false, status: 0 };
  }

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: fromEmail,
      to: [toEmail],
      reply_to: payload.email,
      subject: `New portfolio inquiry from ${payload.name}`,
      text: [
        `Name: ${payload.name}`,
        `Email: ${payload.email}`,
        "",
        "Message:",
        payload.message,
      ].join("\n"),
    }),
  });

  return { ok: response.ok, status: response.status };
}

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  }

  const ip = getTrustedClientIp(request);

  try {
    if (await consumeRateLimit(submissionStore, "contact", ip, RATE_LIMIT_WINDOW_MS, RATE_LIMIT_MAX_REQUESTS)) {
      return NextResponse.json(
        { error: "Too many submissions. Please try again later." },
        { status: 429 }
      );
    }

    const body: unknown = await request.json();

    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
    }

    const record = body as Record<string, unknown>;
    const payload: ContactPayload = {
      name: toSafeString(record.name),
      email: toSafeString(record.email).toLowerCase(),
      message: toSafeString(record.message),
      company: toSafeString(record.company),
    };

    // Honeypot field. Bots filling this field are silently accepted and dropped.
    if (payload.company) {
      return NextResponse.json(
        { success: true, message: "Transmission received successfully" },
        { status: 200 }
      );
    }

    const validationError = validatePayload(payload);
    if (validationError) {
      return NextResponse.json({ error: validationError }, { status: 400 });
    }

    const hasEmailConfig = Boolean(process.env.RESEND_API_KEY && process.env.CONTACT_TO_EMAIL);

    if (!hasEmailConfig) {
      if (process.env.NODE_ENV === "production") {
        console.error("Contact API is missing required email configuration.");
        return NextResponse.json(
          { error: "Contact delivery is currently unavailable." },
          { status: 503 }
        );
      }

      console.info("Contact form received in development mode:", {
        name: payload.name,
        email: payload.email,
        messageLength: payload.message.length,
      });

      return NextResponse.json(
        { success: true, message: "Transmission received successfully", mocked: true },
        { status: 200 }
      );
    }

    const delivery = await sendViaResend(payload);

    if (!delivery.ok) {
      console.error("Email delivery failed.", { status: delivery.status });
      return NextResponse.json(
        { error: "Unable to deliver your message right now." },
        { status: 502 }
      );
    }

    console.info("Contact Form Submission Delivered:", {
      name: payload.name,
      email: payload.email,
      messageLength: payload.message.length,
      ip,
    });

    return NextResponse.json(
      { success: true, message: "Transmission received successfully" },
      { status: 200 }
    );
  } catch (error) {
    if (error instanceof RateLimitUnavailableError) {
      return NextResponse.json({ error: "Submission protection is temporarily unavailable." }, { status: 503 });
    }
    console.error("Contact API Route Error:", error);
    return NextResponse.json(
      { error: "Internal Server Error" },
      { status: 500 }
    );
  }
}
