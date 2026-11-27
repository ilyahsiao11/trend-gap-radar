"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { autoRefreshKey, readAutoRefresh, startRadarRefresh, writeAutoRefresh } from "@/lib/client/auto-refresh";
import {
  parseRadarResponse, readRadarSnapshot, reconcileRadar, writeRadarSnapshot, type RadarView,
} from "@/lib/client/snapshot";

export function useRadar() {
  const [view, setView] = useState<RadarView>({ data: null, local: false, cache: "", error: "" });
  const [busy, setBusy] = useState(true);
  const [autoRefresh, updateAutoRefresh] = useState(false);
  const schedule = useRef<ReturnType<typeof startRadarRefresh> | null>(null);
  const active = useRef<AbortController | null>(null);
  const load = useCallback(async (force: boolean) => {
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
    } catch {
      if (active.current === controller) {
        setView(previous => reconcileRadar(previous, null));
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
    const enabled = readAutoRefresh();
    updateAutoRefresh(enabled);
    const current = startRadarRefresh(document, enabled, load);
    schedule.current = current;
    const syncPreference = (event: StorageEvent) => {
      if (event.key !== autoRefreshKey && event.key !== null) return;
      const next = readAutoRefresh();
      current.setEnabled(next);
      updateAutoRefresh(next);
    };
    window.addEventListener("storage", syncPreference);
    return () => {
      current.dispose();
      schedule.current = null;
      active.current?.abort();
      active.current = null;
      window.removeEventListener("storage", syncPreference);
    };
  }, [load]);
  useEffect(() => {
    if (view.data && !view.local) writeRadarSnapshot(view.data);
  }, [view.data, view.local]);
  const setAutoRefresh = (enabled: boolean) => {
    schedule.current?.setEnabled(enabled);
    updateAutoRefresh(enabled);
    writeAutoRefresh(enabled);
  };
  return { ...view, busy, autoRefresh, setAutoRefresh, refresh: () => schedule.current?.refresh() };
}
