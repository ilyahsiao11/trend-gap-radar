"use client";

import { useEffect, useMemo, useSyncExternalStore } from "react";
import { parseAiBrief, parseAiDigestIntro, type AiContentProvider } from "@/lib/ai-content";

type Result<T> = { value: T; provider: Exclude<AiContentProvider, "none"> };
type State<T> = { phase: "idle" | "checking" | "pending" | "unavailable" } | { phase: "ready"; result: Result<T> };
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

export function createAiWritingStore<T>(endpoint: string, parse: (body: unknown) => Result<T> | null,
  fetcher: typeof fetch = fetch,
) {
  const states = new Map<string, State<T>>();
  const requests = new Map<string, AbortController>();
  const listeners = new Set<() => void>();
  const get = (query: string | null): State<T> => query === null ? idle : states.get(query) ?? idle;

  function publish(query: string, state: State<T>) {
    states.set(query, state);
    for (const listener of listeners) listener();
  }

  async function request(query: string, phase: "checking" | "pending", input?: unknown) {
    const lookup = phase === "checking";
    const controller = new AbortController();
    requests.set(query, controller);
    publish(query, { phase });
    let result: Result<T> | null = null;
    try {
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(lookup ? 5000 : 40_000)]);
      const response = lookup
        ? await fetcher(endpoint + "?" + query, { method: "GET", cache: "no-store", signal })
        : await fetcher(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input), signal });
      result = response.ok ? parse(await response.json()) : null;
    } catch { /* Keep the existing editorial content usable. */ }
    if (requests.get(query) !== controller) return;
    requests.delete(query);
    publish(query, result ? { phase: "ready", result } : lookup ? idle : { phase: "unavailable" });
  }

  return {
    get,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    read(query: string) {
      if (get(query).phase === "ready" || requests.has(query)) return;
      return request(query, "checking");
    },
    generate(query: string, input: unknown) {
      const phase = get(query).phase;
      if (phase === "ready" || phase === "pending") return;
      requests.get(query)?.abort();
      return request(query, "pending", input);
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

export function useAiWriting<T>(endpoint: string, query: string | null, parse: (body: unknown) => Result<T> | null) {
  const store = useMemo(() => createAiWritingStore(endpoint, parse), [endpoint, parse]);
  const state = useSyncExternalStore(store.subscribe, () => store.get(query), () => idle);
  useEffect(() => () => store.dispose(), [store]);
  useEffect(() => { if (query !== null) void store.read(query); }, [store, query]);
  function generate(input: unknown) {
    if (query !== null) return store.generate(query, input);
  }

  return { state, generate };
}
