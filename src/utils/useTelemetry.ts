"use client";

import { useState, useEffect } from "react";

export interface TelemetryData {
  city: string;
  ip: string;
  distance: string;
  ping: string;
  os: string;
  org: string;
}

export interface TimeData {
  host: string;
  client: string;
}

function getCleanOS(): string {
  if (typeof window === "undefined") return "macOS";

  const ua = window.navigator.userAgent || "";
  
  if (/Macintosh|Mac OS X/i.test(ua)) {
    return window.navigator.maxTouchPoints > 1 ? "iPadOS" : "macOS";
  }
  if (/iPhone|iPod/i.test(ua)) return "iOS";
  if (/iPad/i.test(ua)) return "iPadOS";
  if (/Windows NT/i.test(ua)) return "Windows";
  if (/Android/i.test(ua)) return "Android";
  if (/Linux/i.test(ua)) return "Linux";

  return "macOS"; // Safe fallback
}

export function useTelemetry() {
  const [telemetry, setTelemetry] = useState<TelemetryData>({
    city: "Private",
    ip: "Not collected",
    distance: "Not shared",
    ping: "N/A",
    os: "macOS",
    org: "Identifying...",
  });

  const [time, setTime] = useState<TimeData>({
    host: "--:--",
    client: "--:--",
  });

  useEffect(() => {
    let isMounted = true;
    const os = getCleanOS();
    const setupFrame = window.requestAnimationFrame(() => {
      if (isMounted) setTelemetry((prev) => ({ ...prev, os, org: "Not collected" }));
    });

    const tick = () => {
      if (!isMounted) return;
      const now = new Date();
      setTime({
        host: now.toLocaleTimeString("en-US", {
          timeZone: "Asia/Kolkata",
          hour12: false,
        }),
        client: now.toLocaleTimeString("en-US", {
          hour12: false,
        }),
      });
    };

    tick();
    const interval = setInterval(tick, 1000);

    return () => {
      isMounted = false;
      window.cancelAnimationFrame(setupFrame);
      clearInterval(interval);
    };
  }, []);

  return { telemetry, time };
}
