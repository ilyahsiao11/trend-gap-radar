"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { RadarSnapshot } from "@/lib/radar";

export function useRadar() {
  const [data, setData] = useState<RadarSnapshot | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [cache, setCache] = useState("");
  const active = useRef<AbortController | null>(null);
  const lastRead = useRef(0);
  const load = useCallback(async (force = false) => {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(force ? "/api/radar?refresh=1" : "/api/radar", {
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20000)]), cache: "no-store",
      });
      if (!response.ok) throw new Error("Radar request failed");
      const next: RadarSnapshot = await response.json();
      if (!controller.signal.aborted) {
        setData(next);
        setCache(response.headers.get("X-Radar-Cache") ?? "");
        lastRead.current = Date.now();
      }
    } catch {
      if (!controller.signal.aborted) setError("连接失败，请重新抓取。");
    } finally {
      if (active.current === controller) {
        active.current = null;
        setBusy(false);
      }
    }
  }, []);
  useEffect(() => {
    void load();
    const check = () => {
      if (!document.hidden && Date.now() - lastRead.current >= 900000) void load();
    };
    const timer = window.setInterval(check, 60000);
    document.addEventListener("visibilitychange", check);
    return () => {
      active.current?.abort();
      active.current = null;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [load]);
  return { data, busy, error, cache, refresh: () => void load(true) };
}
