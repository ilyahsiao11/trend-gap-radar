"use client";

import {
  createContext, createElement, useContext, useEffect, useMemo, useState, useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  limitTranslationText, needsZhTranslation, translationBatchSize, translationFields, validZhTranslation,
  topicTranslationItem, type TopicTranslationLookup, type Translation, type TranslationItem,
} from "../translation-shared";
import type { IdeaTopic } from "./model";

export const bilingualKey = "trendgap.bilingual";
export const translationCacheKey = "trendgap.translations.v1";
const entryLimit = 500;
const storedLengthLimit = 500_000;
const retryDelayMs = 120_000;
type TranslationStorage = Pick<Storage, "getItem" | "setItem">;

function translationRetryDelay(response: Response, now: number) {
  const retryAfter = response.headers.get("Retry-After")?.trim();
  if (!retryAfter) return retryDelayMs;
  const delay = /^\d+$/u.test(retryAfter) ? Number(retryAfter) * 1000 : Date.parse(retryAfter) - now;
  return Number.isFinite(delay) && delay > 0 ? delay : retryDelayMs;
}

export function readBilingualPreference(storage: Pick<Storage, "getItem">): boolean {
  try { return storage.getItem(bilingualKey) !== "false"; }
  catch { return true; }
}

function browserStorage(): TranslationStorage | undefined {
  try { return window.localStorage; }
  catch { return undefined; }
}

export function readTranslationCache(storage?: TranslationStorage) {
  try {
    const raw = storage?.getItem(translationCacheKey);
    if (raw && raw.length <= storedLengthLimit) {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) return new Map<string, string>(
        parsed.slice(-entryLimit).filter((entry): entry is [string, string] =>
          Array.isArray(entry) && typeof entry[0] === "string" && entry[0].length <= 400 && validZhTranslation(entry[1])));
    }
  } catch { /* Continue with the in-memory cache. */ }
  return new Map<string, string>();
}

function writeTranslationCache(storage: TranslationStorage | undefined, cache: Map<string, string>) {
  if (!storage) return;
  const entries = [...cache];
  const size = entries.length;
  for (const count of [size, Math.floor(size / 2)]) {
    const raw = JSON.stringify(entries.slice(size - count));
    if (raw.length > storedLengthLimit) continue;
    try { storage.setItem(translationCacheKey, raw); return; }
    catch { if (!count) return; }
  }
}

const emptyCache = new Map<string, string>();
const emptyResults = Object.freeze(Object.create(null)) as Readonly<Record<string, Translation>>;
const emptySubscribe = () => () => {};
const getEmptyCache = () => emptyCache;

function cachedTranslation(item: TranslationItem, cache: ReadonlyMap<string, string>): Translation | undefined {
  const translated: Translation = {};
  for (const [field, localized] of translationFields) {
    const text = item[field];
    const value = text && cache.get(limitTranslationText(text, field));
    if (value) translated[localized] = value;
  }
  return translated.titleZh || translated.summaryZh ? translated : undefined;
}

export function translationsFor(items: readonly TranslationItem[], cache: ReadonlyMap<string, string>) {
  const results: Record<string, Translation> = Object.create(null);
  for (const item of items) {
    const translated = cachedTranslation(item, cache);
    if (translated) results[item.id] = translated;
  }
  return results;
}

const noCachedTranslation: TopicTranslationLookup = () => undefined;

export function cachedTopicLookup(cache: ReadonlyMap<string, string>, enabled: boolean): TopicTranslationLookup {
  if (!enabled || !cache.size) return noCachedTranslation;
  const resolved = new WeakMap<IdeaTopic, Translation | undefined>();
  return topic => {
    if (!resolved.has(topic)) resolved.set(topic, cachedTranslation(topicTranslationItem(topic), cache));
    return resolved.get(topic);
  };
}

export function createClientTranslationStore(fetcher: typeof fetch = fetch) {
  let cache = emptyCache;
  let storage: TranslationStorage | undefined;
  const subscribers = new Set<() => void>();
  let waiting: TranslationItem[] = [];
  const pending = new Set<string>();
  const retryAt = new Map<string, number>();
  let pausedUntil = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let active: AbortController | undefined;

  function publish(next: Map<string, string>) {
    cache = next;
    subscribers.forEach(listener => listener());
  }

  function schedule() {
    if (!active && timer === undefined && waiting.length) timer = setTimeout(() => void flush(), 45);
  }

  async function flush() {
    timer = undefined;
    const ids = new Set<string>();
    const batch: TranslationItem[] = [];
    waiting = waiting.filter(item => {
      if (batch.length >= translationBatchSize || ids.has(item.id)) return true;
      ids.add(item.id);
      batch.push(item);
      return false;
    });
    if (!batch.length) return;
    const controller = new AbortController();
    active = controller;
    let values: Record<string, unknown> | undefined;
    let rateLimitedUntil = 0;
    try {
      const response = await fetcher("/api/translate", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items: batch }),
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(48_000)]),
      });
      if (response.ok) {
        const body = await response.json();
        if (body && typeof body.translations === "object" && body.translations !== null) values = body.translations;
      } else if (response.status === 429) {
        const now = Date.now();
        rateLimitedUntil = now + translationRetryDelay(response, now);
        void response.body?.cancel().catch(() => {});
      }
    } catch { /* The original remains visible if the network is unavailable. */ }
    if (active !== controller) return;
    if (rateLimitedUntil) {
      pausedUntil = rateLimitedUntil;
      waiting = [];
      pending.clear();
      active = undefined;
      return;
    }
    const next = new Map(cache);
    for (const item of batch) {
      const result = values && Object.hasOwn(values, item.id) ? values[item.id] : null;
      for (const [field, localized] of translationFields) {
        const text = item[field];
        if (!text) continue;
        pending.delete(text);
        const value = result && typeof result === "object" ? (result as Translation)[localized] : undefined;
        if (validZhTranslation(value)) next.set(text, value.trim());
        else retryAt.set(text, Date.now() + retryDelayMs);
      }
    }
    if (next.size > cache.size) {
      const recent = new Map([...next].slice(-entryLimit));
      publish(recent);
      writeTranslationCache(storage, recent);
    }
    active = undefined;
    schedule();
  }

  function load(items: readonly TranslationItem[]) {
    const now = Date.now();
    if (now < pausedUntil) return;
    for (const [text, time] of retryAt) if (time <= now) retryAt.delete(text);
    for (const item of items) {
      const missing: TranslationItem = { id: item.id };
      for (const [field] of translationFields) {
        const original = item[field];
        if (!original) continue;
        const text = limitTranslationText(original, field);
        if (!needsZhTranslation(text) || cache.has(text) || pending.has(text) || retryAt.has(text)) continue;
        pending.add(text);
        missing[field] = text;
      }
      if (missing.title || missing.summary) waiting.push(missing);
    }
    schedule();
  }

  return {
    subscribe(listener: () => void) { subscribers.add(listener); return () => { subscribers.delete(listener); }; },
    getCache: () => cache,
    restore(target?: TranslationStorage) {
      storage = target;
      publish(new Map([...new Map([...readTranslationCache(target), ...cache])].slice(-entryLimit)));
    },
    load,
    cancel() {
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
      waiting = [];
      pending.clear();
      active?.abort();
      active = undefined;
    },
  };
}

type Store = ReturnType<typeof createClientTranslationStore>;
const BilingualContext = createContext<{
  enabled: boolean; ready: boolean; setEnabled: (value: boolean) => void; store: Store;
} | null>(null);

export function TranslationProvider({ children }: { children: ReactNode }) {
  const [store] = useState(createClientTranslationStore);
  const [enabled, setPreference] = useState(true);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const storage = browserStorage();
    function sync() { setPreference(storage ? readBilingualPreference(storage) : true); }
    store.restore(storage);
    sync();
    setReady(true);
    function onStorage(event: StorageEvent) {
      if (event.key === bilingualKey || event.key === null) sync();
      if (event.key === translationCacheKey) store.restore(storage);
    }
    window.addEventListener("storage", onStorage);
    return () => { store.cancel(); window.removeEventListener("storage", onStorage); };
  }, [store]);

  useEffect(() => { if (!enabled) store.cancel(); }, [enabled, store]);
  function setEnabled(value: boolean) {
    if (!value) store.cancel();
    setPreference(value);
    try { browserStorage()?.setItem(bilingualKey, String(value)); }
    catch { /* The preference still applies to this tab. */ }
  }

  return createElement(BilingualContext.Provider, { value: { enabled, ready, setEnabled, store } }, children);
}

export function useBilingualPreference() {
  const context = useContext(BilingualContext);
  return { enabled: context?.enabled ?? true, setEnabled: context?.setEnabled };
}

function useBilingualCache(observe = true) {
  const { enabled, ready, store } = useContext(BilingualContext) ?? {};
  const activeStore = observe && enabled && ready ? store : undefined;
  const cache = useSyncExternalStore(activeStore?.subscribe ?? emptySubscribe, activeStore?.getCache ?? getEmptyCache, getEmptyCache);
  return { enabled: !!activeStore, store: activeStore, cache };
}

export function useCachedTranslationLookup(active = true): TopicTranslationLookup {
  const { enabled, cache } = useBilingualCache(active);
  return useMemo(() => cachedTopicLookup(cache, enabled), [cache, enabled]);
}

// Event handlers can read the latest cache without subscribing or queuing translations.
export function useCachedTranslationReader(): TopicTranslationLookup {
  const { enabled, ready, store } = useContext(BilingualContext) ?? {};
  return enabled && ready && store
    ? topic => cachedTranslation(topicTranslationItem(topic), store.getCache())
    : noCachedTranslation;
}

export function useBilingualTranslations(items: readonly TranslationItem[]): Readonly<Record<string, Translation>> {
  const { enabled, store, cache } = useBilingualCache();
  const signature = JSON.stringify(items);
  const requests = useMemo(() => JSON.parse(signature) as TranslationItem[], [signature]);
  useEffect(() => {
    if (enabled) store?.load(requests);
  }, [requests, enabled, store]);
  return useMemo(() => enabled ? translationsFor(requests, cache) : emptyResults, [requests, cache, enabled]);
}
