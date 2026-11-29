"use client";

import { useEffect, useMemo, useSyncExternalStore } from "react";
import { aiBriefStyles, type AiBriefStyle } from "@/lib/ai-brief-style";
import { parseAiBrief, parseAiDigestIntro, type AiBrief, type AiContentProvider } from "@/lib/ai-content";
import { aiBriefQuery } from "@/lib/client/ai-writing";

type Result<T> = { value: T; provider: Exclude<AiContentProvider, "none"> };
type State<T> = ({ phase: "idle" | "checking" | "pending" | "unavailable" }
  | { phase: "ready"; result: Result<T>; refreshing?: boolean; refreshFailed?: boolean }) & { rateLimitMessage?: string };
const idle = { phase: "idle" } as const;

export const aiProviderLabels = { openai: "OpenAI", deepseek: "DeepSeek", cache: "缓存" } as const;

function resultOf<T>(body: unknown, parse: (value: Record<string, unknown>) => T | null) {
  if (!body || typeof body !== "object") return null;
  const data = body as Record<string, unknown>;
  const provider = data.provider;
  if (provider !== "openai" && provider !== "deepseek" && provider !== "cache") return null;
  const value = parse(data);
  return value === null ? null : { value, provider } satisfies Result<T>;
}

export function readAiBrief(body: unknown) {
  return resultOf(body, value => parseAiBrief(value.brief));
}

export function readAiDigestIntro(body: unknown) {
  return resultOf(body, value => parseAiDigestIntro({ intro: value.intro }));
}

async function readRateLimitMessage(response: Response) {
  try {
    const body: unknown = await response.json();
    if (body && typeof body === "object" && "error" in body && typeof body.error === "string" && body.error.trim()) return body.error;
  } catch { /* The Retry-After header still describes the wait. */ }
  const seconds = Number(response.headers.get("Retry-After"));
  return Number.isSafeInteger(seconds) && seconds > 0 ? `请求过于频繁，请 ${seconds} 秒后再试。` : "请求过于频繁，请稍后再试。";
}

export function createAiWritingStore<T>(endpoint: string, parse: (body: unknown) => Result<T> | null,
  fetcher: typeof fetch = fetch, rememberCacheMisses = false,
) {
  const states = new Map<string, State<T>>();
  const requests = new Map<string, AbortController>();
  const checked = new Set<string>();
  const listeners = new Set<() => void>();
  const get = (query: string | null): State<T> => query === null ? idle : states.get(query) ?? idle;

  function publish(query: string, state: State<T>) {
    states.set(query, state);
    for (const listener of listeners) listener();
  }

  async function readBatch(query: string, keys: readonly string[], parseBatch: (body: unknown) => ReadonlyMap<string, Result<T>>) {
    if (requests.has(query) || checked.has(query)) return;
    const missing = keys.filter(key => get(key).phase === "idle");
    if (!missing.length) return;
    const controller = new AbortController();
    requests.set(query, controller);
    for (const key of missing) publish(key, { phase: "checking" });
    let results: ReadonlyMap<string, Result<T>> | undefined;
    try {
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]);
      const response = await fetcher(endpoint + "?" + query, { method: "GET", cache: "no-store", signal });
      if (response.ok) results = parseBatch(await response.json());
    } catch { /* The user can still request an individual brief. */ }
    if (requests.get(query) !== controller) return;
    requests.delete(query);
    if (results) checked.add(query);
    for (const key of missing) {
      if (get(key).phase !== "checking") continue;
      const result = results?.get(key);
      publish(key, result ? { phase: "ready", result } : idle);
    }
  }

  async function request(query: string, phase: "checking" | "pending", input?: unknown, previous?: Result<T>) {
    const lookup = phase === "checking";
    const controller = new AbortController();
    requests.set(query, controller);
    publish(query, previous ? { phase: "ready", result: previous, refreshing: true } : { phase });
    let result: Result<T> | null = null;
    let cacheRead = false;
    let rateLimitMessage: string | undefined;
    try {
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(lookup ? 5000 : 40_000)]);
      const response = lookup
        ? await fetcher(endpoint + "?" + query, { method: "GET", cache: "no-store", signal })
        : await fetcher(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input), signal });
      if (response.ok) {
        result = parse(await response.json());
        cacheRead = lookup;
      } else if (response.status === 429) rateLimitMessage = await readRateLimitMessage(response);
    } catch { /* Keep the existing editorial content usable. */ }
    if (requests.get(query) !== controller) return;
    requests.delete(query);
    if (cacheRead && rememberCacheMisses) checked.add(query);
    if (result) publish(query, { phase: "ready", result });
    else if (rateLimitMessage) publish(query, previous
      ? { phase: "ready", result: previous, rateLimitMessage }
      : { phase: "unavailable", rateLimitMessage });
    else if (previous) publish(query, { phase: "ready", result: previous, refreshFailed: true });
    else publish(query, lookup ? idle : { phase: "unavailable" });
  }

  return {
    get,
    readBatch,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    read(query: string) {
      if (get(query).phase === "ready" || requests.has(query) || checked.has(query)) return;
      return request(query, "checking");
    },
    generate(query: string, input: unknown, force = false) {
      const current = get(query);
      if (current.phase === "pending" || (current.phase === "ready" && (!force || current.refreshing))) return;
      requests.get(query)?.abort();
      return request(query, "pending", input, current.phase === "ready" ? current.result : undefined);
    },
    dispose() {
      for (const [query, controller] of requests) {
        controller.abort();
        states.delete(query);
      }
      requests.clear();
      for (const [query, state] of states) if (state.phase === "checking") states.delete(query);
    },
  };
}

function useWritingStore<T>(store: ReturnType<typeof createAiWritingStore<T>>, query: string | null) {
  const state = useSyncExternalStore(store.subscribe, () => store.get(query), () => idle);
  useEffect(() => { if (query !== null) void store.read(query); }, [store, query]);
  function generate(input: unknown, force = false) {
    if (query !== null) return store.generate(query, input, force);
  }

  return { state, generate };
}

export function createAiBriefStore(fetcher: typeof fetch = fetch) {
  const store = createAiWritingStore("/api/ai/brief", readAiBrief, fetcher);
  return {
    ...store,
    readTopic(id: string) {
      const keys = aiBriefStyles.map(style => aiBriefQuery(id, style));
      const query = new URLSearchParams({ id, styles: "all" }).toString();
      return store.readBatch(query, keys, body => {
        const results = new Map<string, Result<AiBrief>>();
        if (!body || typeof body !== "object" || !("briefs" in body) || !body.briefs || typeof body.briefs !== "object") return results;
        const briefs = body.briefs as Partial<Record<AiBriefStyle, unknown>>;
        for (const style of aiBriefStyles) {
          const value = parseAiBrief(briefs[style]);
          if (value) results.set(aiBriefQuery(id, style), { value, provider: "cache" });
        }
        return results;
      });
    },
  };
}

export function useAiBrief(id: string, style: AiBriefStyle) {
  const store = useMemo(createAiBriefStore, []);
  const query = aiBriefQuery(id, style);
  useEffect(() => () => store.dispose(), [store]);
  useEffect(() => { void store.readTopic(id); }, [store, id]);
  const state = useSyncExternalStore(store.subscribe, () => store.get(query), () => idle);
  return { state, generate: (input: unknown) => store.generate(query, input) };
}

// Keep date-specific drafts and pending actions when the user leaves the digest view.
const digestIntroStore = createAiWritingStore("/api/ai/digest-intro", readAiDigestIntro, fetch, true);

export function useDigestIntro(date: string) {
  return useWritingStore(digestIntroStore, new URLSearchParams({ date }).toString());
}
