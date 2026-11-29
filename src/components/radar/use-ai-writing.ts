"use client";

import { useEffect, useMemo, useSyncExternalStore } from "react";
import { parseAiBrief, parseAiDigestIntro, type AiContentProvider } from "@/lib/ai-content";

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

export function useAiWriting<T>(endpoint: string, query: string | null, parse: (body: unknown) => Result<T> | null) {
  const store = useMemo(() => createAiWritingStore(endpoint, parse), [endpoint, parse]);
  useEffect(() => () => store.dispose(), [store]);
  return useWritingStore(store, query);
}

// Keep date-specific drafts and pending actions when the user leaves the digest view.
const digestIntroStore = createAiWritingStore("/api/ai/digest-intro", readAiDigestIntro, fetch, true);

export function useDigestIntro(date: string) {
  return useWritingStore(digestIntroStore, new URLSearchParams({ date }).toString());
}
