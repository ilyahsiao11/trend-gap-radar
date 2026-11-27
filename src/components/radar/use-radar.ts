"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  parseRadarResponse, readRadarSnapshot, reconcileRadar, writeRadarSnapshot, type RadarView,
} from "@/lib/client/snapshot";

export function useRadar() {
  const [view, setView] = useState<RadarView>({ data: null, local: false, cache: "", error: "" });
  const [busy, setBusy] = useState(true);
  const active = useRef<AbortController | null>(null);
  const lastRead = useRef(0);
  const load = useCallback(async (force = false) => {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setView(previous => previous.error ? { ...previous, error: "" } : previous);
    try {
      const response = await fetch(force ? "/api/radar?refresh=1" : "/api/radar", {
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20000)]), cache: "no-store",
      });
      if (!response.ok) throw new Error("Radar request failed");
      const next = parseRadarResponse(await response.json());
      if (active.current !== controller) return;
      setView(previous => reconcileRadar(previous, next, response.headers.get("X-Radar-Cache") ?? ""));
      lastRead.current = next && (next.dataMode === "live" || next.dataMode === "partial") && next.topics.length
        ? Date.now() : 0;
    } catch {
      if (active.current === controller) {
        setView(previous => reconcileRadar(previous, null));
        lastRead.current = 0;
      }
    } finally {
      if (active.current === controller) {
        active.current = null;
        setBusy(false);
      }
    }
  }, []);
  useEffect(() => {
    // Both the server and the initial browser render start with the same empty state.
    const restored = readRadarSnapshot();
    if (restored) setView({ data: restored, local: true, error: "", cache: "" });
    void load();
    const check = () => {
      if (!document.hidden && Date.now() - lastRead.current >= 900000) void load();
    };
    const timer = window.setInterval(check, 60000);
    document.addEventListener("visibilitychange", check);
    return () => {
      active.current?.abort();
      active.current = null;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [load]);
  useEffect(() => {
    if (view.data && !view.local) writeRadarSnapshot(view.data);
  }, [view.data, view.local]);
  return { ...view, busy, refresh: () => void load(true) };
}
