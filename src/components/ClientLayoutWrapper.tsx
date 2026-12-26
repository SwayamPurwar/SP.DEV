// src/components/ClientLayoutWrapper.tsx
"use client"; // Required for browser APIs and global scripts

import { useEffect } from "react";
import { usePathname } from "next/navigation";

export default function ClientLayoutWrapper({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();

  // Run global initializations on mount
  useEffect(() => {
    let disposed = false;
    let cleanupAnimations: (() => void) | undefined;
    let cleanupUtils: (() => void) | undefined;
    let cleanupEasterEggs: (() => void) | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const initializeEnhancements = async () => {
      const [audio, animations, utils, easterEggs, terminal] = await Promise.all([
        import("@/utils/audio-system"),
        import("@/utils/animations"),
        import("@/utils/utils"),
        import("@/utils/easter-eggs"),
        import("@/utils/terminal"),
      ]);
      if (disposed) return;

      audio.initAudio();
      cleanupAnimations = animations.initAnimations();
      cleanupUtils = utils.initUtils();
      cleanupEasterEggs = easterEggs.initEasterEggs();
      timer = setTimeout(() => terminal.initTerminal(), 100);
    };

    void initializeEnhancements();

    return () => {
      disposed = true;
      if (timer) clearTimeout(timer);
      cleanupAnimations?.();
      cleanupUtils?.();
      cleanupEasterEggs?.();
    };
  }, []);

  // SCROLL TO TOP AUTOMATICALLY WHEN ROUTE CHANGES
  useEffect(() => {
    const forceScrollToTop = () => {
      window.scrollTo({ top: 0, left: 0, behavior: "instant" });
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;

      window.__spDevLenis?.scrollTo(0, { immediate: true });
    };

    forceScrollToTop();
    const timer1 = setTimeout(() => forceScrollToTop(), 50);
    const timer2 = setTimeout(() => forceScrollToTop(), 400);

    return () => {
      clearTimeout(timer1);
      clearTimeout(timer2);
    };
  }, [pathname]);
  
  // Terminal Observer
  useEffect(() => {
    const terminal = document.getElementById("cmd-terminal");
    if (!terminal) return;

    const observer = new MutationObserver((mutations) => {
      mutations.forEach((mutation) => {
        if (mutation.attributeName === "class") {
          const isActive = terminal.classList.contains("active");
          document.body.style.overflow = isActive ? "hidden" : "";
        }
      });
    });

    observer.observe(terminal, { attributes: true });
    return () => observer.disconnect();
  }, []);

  return (
    <>
      <div id="ambient-glow" aria-hidden="true"></div>
      <div id="cursor" aria-hidden="true"></div>

      {/* GOD MODE TERMINAL */}
      <div id="cmd-terminal" aria-hidden="true" inert>
        <div className="cmd-header">
          <span>SWAYAM.OS [VERSION 1.0.0]</span>
          <span>ADMIN ACCESS: GRANTED</span>
          <span
            id="cmd-close-mobile"
            onClick={() =>
              document.getElementById("cmd-terminal")?.classList.remove("active")
            }
            style={{ cursor: "pointer" }}
          >
            X
          </span>
        </div>
        <div id="cmd-output" className="cmd-output" data-lenis-prevent="true">
          <div>
            Welcome to S.A.M. Terminal. Type 'help' to see available commands.
          </div>
        </div>
        <div className="cmd-input-line">
          <span className="cmd-prompt">user@swayam:~$</span>
          <input
            type="text"
            id="cmd-input"
            autoComplete="off"
            spellCheck="false"
          />
        </div>
      </div>

      {children}
    </>
  );
}
