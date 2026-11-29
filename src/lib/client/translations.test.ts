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

  it("preserves cached content and waits for Retry-After without sending queued or new requests", async () => {
    vi.useFakeTimers();
    const example = { id: "first", title: "Open a project" };
    let finish!: (response: Response) => void;
    const fetcher = vi.fn<typeof fetch>()
      .mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }))
      .mockResolvedValueOnce(Response.json({ translations: { first: { titleZh: "打开项目" } } }));
    const store = createClientTranslationStore(fetcher);
    const target = storage({ [translationCacheKey]: '[["Known cached text","已经保存"]]' });
    store.restore(target);
    store.load([example]);
    await vi.advanceTimersByTimeAsync(45);
    store.load([{ id: "queued", title: "Translate another heading" }]);
    finish(Response.json({ error: "请求过于频繁，请 5 秒后再试。" }, { status: 429, headers: { "Retry-After": "5" } }));
    await vi.advanceTimersByTimeAsync(0);
    expect([...store.getCache()]).toEqual([["Known cached text", "已经保存"]]);
    expect(translationsFor([example], store.getCache())).toEqual({});
    store.load([example, { id: "new", title: "A totally different text" }]);
    await vi.advanceTimersByTimeAsync(4_999);
    expect(fetcher).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    store.load([example]);
    await vi.advanceTimersByTimeAsync(45);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(JSON.parse(String(fetcher.mock.calls[1][1]?.body))).toEqual({ items: [example] });
    expect([...store.getCache()]).toEqual([["Known cached text", "已经保存"], ["Open a project", "打开项目"]]);
  });
});
