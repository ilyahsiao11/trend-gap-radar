"use client";

import { useEffect, useRef, useState } from "react";
import { parseAiBrief, parseAiDigestIntro, type AiContentProvider } from "@/lib/ai-content";

type Result<T> = { value: T; provider: Exclude<AiContentProvider, "none"> };
type State<T> = { phase: "idle" | "pending" | "unavailable" } | { phase: "ready"; result: Result<T> };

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

export function useAiWriting<T>(endpoint: string, query: string, parse: (body: unknown) => Result<T> | null) {
  const [state, setState] = useState<State<T>>({ phase: "idle" });
  const lookup = useRef<AbortController | null>(null);
  const generation = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    lookup.current = controller;
    async function loadCached() {
      try {
        const response = await fetch(endpoint + "?" + query, {
          cache: "no-store", signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5_000)]),
        });
        const result = response.ok ? parse(await response.json()) : null;
        if (result && !controller.signal.aborted) setState({ phase: "ready", result });
      } catch { /* A cache lookup never starts generation. */ }
    }
    void loadCached();
    return () => { controller.abort(); generation.current?.abort(); };
  }, [endpoint, query, parse]);

  async function generate(input: unknown) {
    if (generation.current || state.phase === "ready") return;
    lookup.current?.abort();
    const controller = new AbortController();
    generation.current = controller;
    setState({ phase: "pending" });
    let result: Result<T> | null = null;
    try {
      const response = await fetch(endpoint, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input),
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(40_000)]),
      });
      result = response.ok ? parse(await response.json()) : null;
    } catch { /* Keep the existing editorial content usable. */ }
    finally { if (generation.current === controller) generation.current = null; }
    if (!controller.signal.aborted) setState(result ? { phase: "ready", result } : { phase: "unavailable" });
  }

  return { state, generate };
}
