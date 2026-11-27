"use client";

import { useSyncExternalStore } from "react";
import { ArrowUp } from "lucide-react";

function subscribe(notify: () => void) {
  window.addEventListener("scroll", notify, { passive: true });
  return () => window.removeEventListener("scroll", notify);
}

export function BackToTop() {
  const visible = useSyncExternalStore(subscribe, () => window.scrollY > 600, () => false);
  if (!visible) return null;
  return <button type="button" className="back-to-top" aria-label="回到顶部" title="回到顶部" onClick={() => {
    document.getElementById("radar-main")?.focus({ preventScroll: true });
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: reduceMotion ? "instant" : "smooth" });
  }}><ArrowUp size={17} aria-hidden="true" /></button>;
}
