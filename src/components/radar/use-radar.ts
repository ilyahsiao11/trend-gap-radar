"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { autoRefreshKey, readAutoRefresh, startRadarRefresh, writeAutoRefresh } from "@/lib/client/auto-refresh";
import {
  compareTopicSnapshot, emptyDeltas, readTopicBaseline, writeTopicBaseline, type TopicBaseline, type TopicDeltas,
} from "@/lib/client/deltas";
import {
  parseRadarResponse, readRadarSnapshot, reconcileRadar, writeRadarSnapshot, type RadarView,
} from "@/lib/client/snapshot";

export function useRadar() {
  const [view, setView] = useState<RadarView>({ data: null, local: false, cache: "", error: "" });
  const [busy, setBusy] = useState(true);
  const [autoRefresh, updateAutoRefresh] = useState(false);
  const baseline = useRef<TopicBaseline | null>(null);
  const [changes, setChanges] = useState<{ fetchedAt: string; deltas: TopicDeltas } | null>(null);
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
  const refinement = !view.local && view.data?.semanticPending ? view.data.fetchedAt : null;
  useEffect(() => {
    if (!refinement) return;
    const controller = new AbortController();
    const url = "/api/radar?" + new URLSearchParams({ semantic: refinement });
    let timer: ReturnType<typeof setTimeout>;
    let attempts = 0;
    async function poll() {
      try {
        const response = await fetch(url, { cache: "no-store",
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(2500)]) });
        if (response.status === 200) {
          const data = parseRadarResponse(await response.json());
          if (!controller.signal.aborted && data?.fetchedAt === refinement && !data.semanticPending) {
            setView(previous => previous.data?.fetchedAt === refinement && previous.data.semanticPending
              ? reconcileRadar(previous, data, previous.cache) : previous);
            return;
          }
        }
      } catch { /* The initial radar data stays visible. */ }
      if (!controller.signal.aborted && ++attempts < 7) timer = setTimeout(poll, 1800);
    }
    timer = setTimeout(poll, 1500);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [refinement]);
  useEffect(() => {
    if (view.data && !view.local) writeRadarSnapshot(view.data);
    // Another tab may have already compared this response. Prefer its newer observation.
    const stored = readTopicBaseline();
    const previous = stored && (!baseline.current || stored.fetchedAt > baseline.current.fetchedAt)
      ? stored : baseline.current;
    const result = compareTopicSnapshot(previous, view.data, view.local, Date.now());
    baseline.current = result.baseline;
    if (result.baseline && result.baseline !== previous) writeTopicBaseline(result.baseline);
    if (view.data) setChanges({ fetchedAt: view.data.fetchedAt, deltas: result.deltas });
  }, [view.data, view.local]);
  const setAutoRefresh = (enabled: boolean) => {
    schedule.current?.setEnabled(enabled);
    updateAutoRefresh(enabled);
    writeAutoRefresh(enabled);
  };
  const deltasReady = changes !== null && changes.fetchedAt === view.data?.fetchedAt;
  const deltas = deltasReady ? changes.deltas : emptyDeltas;
  return { ...view, deltas, deltasReady, busy, autoRefresh, setAutoRefresh, refresh: () => schedule.current?.refresh() };
}
