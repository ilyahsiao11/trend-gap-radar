import { afterEach, describe, expect, it, vi } from "vitest";
import {
  bilingualKey, cachedTopicLookup, createClientTranslationStore, readBilingualPreference, readTranslationCache, translationCacheKey, translationsFor,
} from "./translations";
import type { ArchivedTopic } from "./model";

function storage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => { data.set(key, value); } };
}

afterEach(() => { vi.useRealTimers(); });

describe("browser translations", () => {
  it("gates the exact-text lookup on the current bilingual preference", () => {
    const topic: ArchivedTopic = {
      id: "archive-1", archived: true, date: "2026-11-28", url: "https://example.org/story", title: "Neural networks",
      sourceIds: ["hackernews"], velocityScore: 65, heatIndex: 61, gapScore: 0, gapType: null, gapReason: "",
    };
    const stored = new Map([[topic.title, "神经网络"]]);
    const lookup = cachedTopicLookup(stored, true);
    expect(lookup(topic)).toEqual({ titleZh: "神经网络" });
    expect(lookup({ ...topic, id: "archived-copy" })).toEqual({ titleZh: "神经网络" });
    expect(lookup({ ...topic, title: "Distributed systems" })).toBeUndefined();
    expect(cachedTopicLookup(stored, false)(topic)).toBeUndefined();
  });

  it("defaults to bilingual and preserves an explicit original-only preference", () => {
    expect(readBilingualPreference(storage())).toBe(true);
    expect(readBilingualPreference(storage({ [bilingualKey]: "false" }))).toBe(false);
    expect(readBilingualPreference({ getItem() { throw new Error("denied"); } })).toBe(true);
  });

  it("looks up exact normalized source text, independently of topic IDs or fields", () => {
    const cache = new Map([["Open a project", "打开项目"]]);
    expect(translationsFor([{ id: "first", title: "Ｏpen a    project" }, { id: "second", summary: "Open a project" }], cache))
      .toEqual({ first: { titleZh: "打开项目" }, second: { summaryZh: "打开项目" } });
    expect(translationsFor([{ id: "first", title: "Open a second project" }], cache)).toEqual({});
  });

  it("coalesces overlapping requests, skips Chinese prose, and persists verified translations", async () => {
    vi.useFakeTimers();
    const fetcher = vi.fn(async () => Response.json({ translations: { first: { titleZh: "打开项目", summaryZh: "a non-translation" } } }));
    const target = storage();
    const store = createClientTranslationStore(fetcher);
    store.restore(target);
    store.load([{ id: "skip", title: "如何建立项目？" }, { id: "first", title: "Open a project" }]);
    store.load([{ id: "second", summary: "Open a  project" }]);
    await vi.runAllTimersAsync();
    expect(fetcher).toHaveBeenCalledTimes(1);
    const config = (fetcher.mock.calls as unknown as [string, RequestInit][])[0][1];
    expect(JSON.parse(String(config.body))).toEqual({ items: [{ id: "first", title: "Open a project" }] });
    expect(readTranslationCache(target)).toEqual(new Map([["Open a project", "打开项目"]]));
    store.load([{ id: "third", title: "Open a project" }]);
    await vi.runAllTimersAsync();
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("keeps invalid storage isolated and cancels scheduled requests when switched off", async () => {
    vi.useFakeTimers();
    const fetcher = vi.fn();
    const store = createClientTranslationStore(fetcher);
    store.restore(storage({ [translationCacheKey]: "{" }));
    expect(store.getCache().size).toBe(0);
    store.load([{ id: "first", title: "Open a project" }]);
    store.cancel();
    await vi.runAllTimersAsync();
    expect(fetcher).not.toHaveBeenCalled();
  });
});
