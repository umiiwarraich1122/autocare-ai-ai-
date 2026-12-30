"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

export default function GlobalActivityOverlay() {
  const pathname = usePathname();
  const [busyCount, setBusyCount] = useState(0);
  const [navigating, setNavigating] = useState(false);

  // Clear navigation spinner whenever route completes
  useEffect(() => {
    setNavigating(false);
  }, [pathname]);

  // Listen to API request lifecycle events from apiFetch
  useEffect(() => {
    const onBusy = (e: Event) => {
      const delta = (e as CustomEvent<number>).detail;
      if (typeof delta === "number") {
        setBusyCount((prev) => Math.max(0, prev + delta));
      }
    };
    window.addEventListener("autocare:busy", onBusy);
    return () => window.removeEventListener("autocare:busy", onBusy);
  }, []);

  // Show blur + spinner immediately when clicking internal navigation links
  useEffect(() => {
    let safetyTimer: ReturnType<typeof setTimeout> | null = null;

    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) {
        return;
      }
      const target = e.target as HTMLElement | null;
      const anchor = target?.closest("a");
      if (!anchor) return;
      const href = anchor.getAttribute("href");
      if (
        !href ||
        href.startsWith("#") ||
        href.startsWith("http") ||
        href.startsWith("mailto:") ||
        anchor.getAttribute("target") === "_blank"
      ) {
        return;
      }
      const cleanHref = href.split("?")[0];
      if (cleanHref && cleanHref !== pathname) {
        setNavigating(true);
        if (safetyTimer) clearTimeout(safetyTimer);
        safetyTimer = setTimeout(() => setNavigating(false), 8000);
      }
    };

    document.addEventListener("click", onClick, true);
    return () => {
      document.removeEventListener("click", onClick, true);
      if (safetyTimer) clearTimeout(safetyTimer);
    };
  }, [pathname]);

  if (!navigating && busyCount <= 0) return null;

  return (
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-900/25 backdrop-blur-[3px]"
      role="status"
      aria-live="polite"
      aria-label="Loading"
    >
      <div className="flex flex-col items-center gap-3 rounded-2xl border border-slate-200/80 bg-white/95 px-6 py-5 shadow-xl">
        <div className="h-9 w-9 animate-spin rounded-full border-[3.5px] border-slate-200 border-t-blue-600" />
        <span className="text-xs font-bold tracking-wide text-slate-700">
          {navigating ? "Opening page..." : "Processing..."}
        </span>
      </div>
    </div>
  );
}
