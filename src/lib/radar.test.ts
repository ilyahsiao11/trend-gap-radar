import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDigestArchive } from "./archive";
import { RETRY_TTL_MS } from "./cache";
import { renderDigest } from "./engine/reports";
import { summarizeTopic } from "./engine/summary";
import { clusterTopics } from "./engine/topics";
import { createRadarService } from "./radar";
import { RateLimitError } from "./rate-limit";
import type { SourceHealth, SourceItem, TopicCluster } from "./types";

let directory: string;
let now: number;
const item: SourceItem = {
  id: "hn:test", source: "hackernews", region: "overseas", title: "How to index SQLite documents",
  url: "https://example.org/sqlite", publishedAt: "2026-11-26T12:00:00Z", points: 60,
  comments: 25, tags: [], description: "",
};
const ok: SourceHealth = { source: "hackernews", status: "ok", itemCount: 1, latencyMs: 10 };
const error: SourceHealth = { source: "reddit", status: "error", itemCount: 0, latencyMs: 5, error: "HTTP 403" };
const partial = { items: [item], sourceHealth: [ok, error] };
const outage = { items: [], sourceHealth: [error] };
const chinese: SourceItem = { ...item, id: "v2ex:comparison", source: "v2ex", region: "cn",
  title: "如何把本地文档存进数据库，方便备份？", url: "https://www.v2ex.com/t/300", comments: 8 };
const twoSources = { items: [item, chinese], sourceHealth: [ok, { ...ok, source: "v2ex" as const }] };

function modelResult() {
  let resolve!: (topics: TopicCluster[]) => void;
  const promise = new Promise<TopicCluster[]>(done => { resolve = done; });
  return { promise, resolve };
}

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), "trend-gap-test-"));
  now = Date.parse("2026-11-26T15:55:00Z");
});
afterEach(async () => { await rm(directory, { recursive: true, force: true }); });

describe("radar service", () => {
  it("returns rules immediately, then publishes one refined snapshot and drops replaced daily entries", async () => {
    const pending = modelResult();
    const refine = vi.fn(() => pending.promise);
    const fetcher = vi.fn().mockResolvedValue(twoSources);
    const digestArchive = createDigestArchive(directory);
    const read = createRadarService(fetcher, digestArchive, () => now, { refine, enabled: () => true });
    const tasks: (() => Promise<void>)[] = [];
    const schedule = (task: () => Promise<void>) => { tasks.push(task); };
    const initial = await read(false, schedule);
    expect(initial.value.topics).toHaveLength(2);
    expect(initial.value.semanticPending).toBe(true);
    expect(refine).not.toHaveBeenCalled();
    expect((await read(false, schedule)).value).toBe(initial.value);
    expect(tasks).toHaveLength(1);

    const [primary, secondary] = initial.value.topics;
    const topic = summarizeTopic(primary.id, [primary.primaryItem, secondary.primaryItem], now, undefined, true);
    topic.resonance = { entity: "SQLite 文档索引", kind: "semantic", semanticReason: "两帖讨论使用 SQLite 存储和索引本地文档。",
      sourceGroups: [["hackernews"], ["v2ex"]] };
    const background = tasks[0]();
    expect(refine).toHaveBeenCalledOnce();
    expect(read.peek()?.value).toBe(initial.value);
    pending.resolve([topic]);
    await background;

    const enriched = await read(false, schedule);
    expect(enriched.expiresAt).toBe(initial.expiresAt);
    expect(enriched.value.fetchedAt).toBe(initial.value.fetchedAt);
    expect(enriched.value.semanticPending).toBeUndefined();
    expect(enriched.value.topics).toEqual([topic]);
    expect(enriched.value.dailyDigest.topTrend?.snapshot?.topic.resonance).toEqual(topic.resonance);
    expect(Object.values(enriched.value.dailyDigest.topGaps).flat().map(entry => entry.id)).not.toContain(secondary.id);
    expect((await createDigestArchive(directory)(enriched.value.dailyDigest, false)).dailyDigest).toEqual(enriched.value.dailyDigest);
    expect(fetcher).toHaveBeenCalledOnce();
    expect(tasks).toHaveLength(1);
  });

  it("does not schedule a model call without configuration and settles failed refinement in place", async () => {
    const schedule = vi.fn<(task: () => Promise<void>) => void>();
    const refine = vi.fn<typeof import("./engine/semantic-cluster").refineSemanticClusters>().mockRejectedValue(new Error("Model unavailable"));
    const archive = createDigestArchive(directory);
    const disabled = createRadarService(async () => twoSources, archive, () => now, { refine, enabled: () => false });
    const base = await disabled(false, schedule);
    expect(base.value.semanticPending).toBeUndefined();
    expect(schedule).not.toHaveBeenCalled();
    const enabled = createRadarService(async () => twoSources, archive, () => now, { refine, enabled: () => true });
    const initial = await enabled(false, schedule);
    await schedule.mock.calls[0][0]();
    expect(enabled.peek()?.value).toEqual(base.value);
    expect(enabled.peek()?.value.topics).toBe(initial.value.topics);
    await enabled(false, schedule);
    expect(schedule).toHaveBeenCalledOnce();
  });

  it("settles a rate-limited background refinement without changing the original rules or cache lifetime", async () => {
    const schedule = vi.fn<(task: () => Promise<void>) => void>();
    const beforeRequest = vi.fn(() => { throw new RateLimitError(30); });
    const refine = vi.fn<typeof import("./engine/semantic-cluster").refineSemanticClusters>(async (topics, _now, limit) => {
      limit?.beforeRequest();
      return topics;
    });
    const read = createRadarService(async () => twoSources, createDigestArchive(directory), () => now, { refine, enabled: () => true });
    const initial = await read(true, schedule, { client: "203.0.113.7", beforeRequest });
    expect(initial.value.semanticPending).toBe(true);
    expect(beforeRequest).not.toHaveBeenCalled();
    await expect(schedule.mock.calls[0][0]()).resolves.toBeUndefined();
    expect(beforeRequest).toHaveBeenCalledOnce();
    const settled = read.peek();
    expect(settled?.value.semanticPending).toBeUndefined();
    expect(settled?.value.topics).toBe(initial.value.topics);
    expect(settled?.value.dailyDigest).toBe(initial.value.dailyDigest);
    expect(settled?.expiresAt).toBe(initial.expiresAt);
  });

  it("discards completed background work from an older snapshot after a newer refresh", async () => {
    const pending = modelResult();
    const fetcher = vi.fn().mockResolvedValueOnce(twoSources).mockResolvedValueOnce(partial);
    const archive = createDigestArchive(directory);
    const read = createRadarService(fetcher, archive, () => now, { refine: () => pending.promise, enabled: () => true });
    const schedule = vi.fn<(task: () => Promise<void>) => void>();
    const initial = await read(false, schedule);
    const background = schedule.mock.calls[0][0]();
    now += 60_000;
    const newer = await read(true, schedule);
    pending.resolve(initial.value.topics.slice(0, 1));
    await background;
    expect(read.peek()?.value).toBe(newer.value);
  });

  it("clears the pending flag when its background task overlaps a failed refresh", async () => {
    const pending = modelResult();
    let fail!: (error: Error) => void;
    const fetcher = vi.fn().mockResolvedValueOnce(twoSources)
      .mockImplementationOnce(() => new Promise((_resolve, reject) => { fail = reject; }));
    const read = createRadarService(fetcher, createDigestArchive(directory), () => now,
      { refine: () => pending.promise, enabled: () => true });
    const schedule = vi.fn<(task: () => Promise<void>) => void>();
    const initial = await read(false, schedule);
    const background = schedule.mock.calls[0][0]();
    const forced = read(true);
    pending.resolve(initial.value.topics.slice(0, 1));
    await background;
    fail(new Error("Fetch failed"));
    await expect(forced).rejects.toThrow("Fetch failed");
    expect((await read()).value).toMatchObject({ topics: initial.value.topics });
    expect(read.peek()?.value.semanticPending).toBeUndefined();
  });

  it("returns a marked empty cold outage and retries before the 15-minute interval", async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(outage).mockResolvedValueOnce(partial);
    const read = createRadarService(fetcher, createDigestArchive(directory), () => now);
    const result = await read();
    expect(result.value).toMatchObject({ dataMode: "offline", topics: [], dailyDigests: [] });
    expect(result.value.dailyDigest.topTrend).toBeNull();
    now += RETRY_TTL_MS;
    expect((await read()).value).toMatchObject({ dataMode: "partial", itemCount: 1, sourceHealth: [ok, error] });
  });

  it("marks the last live snapshot stale, preserving its time and reporting current failures", async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(partial).mockResolvedValueOnce(outage);
    const read = createRadarService(fetcher, createDigestArchive(directory), () => now);
    const first = await read();
    now += 3600000;
    const { value } = await read(true);
    expect(value).toMatchObject({
      fetchedAt: first.value.fetchedAt, checkedAt: new Date(now).toISOString(), dataMode: "stale",
      topics: first.value.topics, sourceHealth: [error], dailyDigests: first.value.dailyDigests,
    });
  });

  it("retains only the timed-out source's last successful items and replaces them after recovery", async () => {
    const v2ex: SourceItem = {
      ...item, id: "v2ex:old", source: "v2ex", region: "cn", title: "一份服务调试笔记",
      url: "https://www.v2ex.com/t/101",
    };
    const v2exHealth: SourceHealth = { source: "v2ex", status: "ok", itemCount: 1, latencyMs: 20 };
    const timedOut: SourceHealth = {
      ...v2exHealth, status: "error", itemCount: 0, latencyMs: 6500, error: "Request timed out",
    };
    const freshHn = { ...item, id: "hn:fresh", title: "Building a reliable scheduler", url: "https://example.org/scheduler" };
    const freshV2ex = { ...v2ex, id: "v2ex:new", title: "独立工具正式发布", url: "https://www.v2ex.com/t/102" };
    const fetcher = vi.fn()
      .mockResolvedValueOnce({ items: [item, v2ex], sourceHealth: [ok, v2exHealth] })
      .mockResolvedValueOnce({ items: [freshHn], sourceHealth: [ok, timedOut] })
      .mockResolvedValueOnce({ items: [freshHn, freshV2ex], sourceHealth: [ok, v2exHealth] });
    const read = createRadarService(fetcher, createDigestArchive(directory), () => now);
    const initial = (await read()).value;
    now += 60_000;
    const degraded = (await read(true)).value;
    expect(degraded).toMatchObject({ dataMode: "partial", itemCount: 2, fetchedAt: new Date(now).toISOString() });
    expect(degraded.topics.map(topic => topic.primaryItem.id)).toEqual(expect.arrayContaining([freshHn.id, v2ex.id]));
    expect(degraded.topics.some(topic => topic.primaryItem.id === item.id)).toBe(false);
    expect(degraded.sourceHealth).toEqual([ok, { ...timedOut, status: "degraded", itemCount: 1,
      cachedAt: initial.fetchedAt, error: "Request timed out；已保留上次缓存" }]);
    now += 60_000;
    const recovered = (await read(true)).value;
    expect(recovered).toMatchObject({ dataMode: "live", itemCount: 2, sourceHealth: [ok, v2exHealth] });
    expect(recovered.topics.some(topic => topic.primaryItem.id === freshV2ex.id)).toBe(true);
    expect(recovered.topics.some(topic => topic.primaryItem.id === v2ex.id)).toBe(false);
  });

  it("preserves the last observed snapshot in a total outage, including empty successful responses", async () => {
    const empty: SourceHealth = { ...ok, status: "degraded", itemCount: 0, error: "Empty feed" };
    const read = createRadarService(vi.fn().mockResolvedValueOnce({ items: [], sourceHealth: [empty] })
      .mockResolvedValueOnce(partial).mockResolvedValueOnce({ items: [], sourceHealth: [empty, error] }),
    createDigestArchive(directory), () => now);
    expect((await read()).value).toMatchObject({ dataMode: "offline", itemCount: 0, sourceHealth: [empty] });
    const warm = (await read(true)).value;
    now += 60_000;
    const degraded = (await read(true)).value;
    expect(degraded).toMatchObject({ dataMode: "stale", fetchedAt: warm.fetchedAt, checkedAt: new Date(now).toISOString(),
      topics: warm.topics, sourceHealth: [{ ...empty, itemCount: 1, cachedAt: warm.fetchedAt, error: "Empty feed；已保留上次缓存" }, error] });
  });

  it("reopens a local archive after restart and orders observed Shanghai dates newest first", async () => {
    const fetcher = vi.fn().mockResolvedValue(partial);
    const restart = () => createRadarService(fetcher, createDigestArchive(directory), () => now);
    const first = await restart()();
    expect(first.value.dailyDigest.date).toBe("2026-11-26");
    now += 600000;
    const second = await restart()();
    expect(second.value.dailyDigests.map(day => day.date)).toEqual(["2026-11-27", "2026-11-26"]);
    expect(second.value.archiveStorage).toBe("disk");
    expect(second.value.dailyDigests[1]).toEqual(first.value.dailyDigest);
  });

  it("rebuilds an incomplete archive record from the new live snapshot", async () => {
    await writeFile(join(directory, "2026-11-26.json"), JSON.stringify({
      date: "2026-11-26", markdown: "incomplete", topTrend: null, topGaps: {},
    }));
    const read = createRadarService(async () => partial, createDigestArchive(directory), () => now);
    const { value } = await read();
    expect(value.dailyDigest.topTrend?.title).toBe(item.title);
    expect(value.dailyDigests).toEqual([value.dailyDigest]);
  });

  it("skips a disk archive containing an unsafe nested discussion without discarding current data", async () => {
    const open = () => createRadarService(async () => partial, createDigestArchive(directory), () => now);
    const { dailyDigest } = (await open()()).value;
    const lead = dailyDigest.topTrend!;
    const saved = lead.snapshot!;
    const previous = { ...dailyDigest, date: "2026-11-25", topTrend: { ...lead, snapshot: { ...saved,
      topic: { ...saved.topic, relatedItems: [{ ...item, url: "data:text/html,hello" }] },
    } } };
    await writeFile(join(directory, previous.date + ".json"), JSON.stringify(previous));
    expect((await open()()).value.dailyDigests).toEqual([dailyDigest]);
  });

  it("updates legacy same-day classifications from the full feed and retains unobserved peaks", async () => {
    const camera: SourceItem = {
      ...item, id: "v2ex:1260208", source: "v2ex", region: "cn", title: "2-3k 可以买到比较可以的相机吗",
      url: "https://www.v2ex.com/t/1260208", points: 0, comments: 2,
    };
    const items = [camera, item];
    const legacy = (post: SourceItem) => ({
      id: clusterTopics([post], now)[0].id, title: post.title, url: post.url, sourceIds: [post.source],
      velocityScore: 99, heatIndex: 99, gapScore: 99, gapReason: "旧版理由",
    });
    const absent = { ...legacy(camera), title: "早些时候的两款设备对比",
      id: "earlier-product-comparison", url: "https://www.v2ex.com/t/1200000" };
    const previous = renderDigest("2026-11-26", legacy(camera), {
      alternative: [legacy(camera), absent], tutorial: [legacy(item)], pain_point: [], deep_dive: [],
    });
    await writeFile(join(directory, previous.date + ".json"), JSON.stringify(previous));
    const fetcher = async () => ({ items, sourceHealth: [ok] });
    const read = createRadarService(fetcher, createDigestArchive(directory), () => now);
    const { value } = await read();
    expect(value.topics.find(topic => topic.title === camera.title)?.gapType).toBeNull();
    const digest = value.dailyDigest;
    expect(digest.topTrend?.title).toBe(item.title);
    expect(digest.topGaps.alternative).toEqual([absent]);
    const tutorial = value.topics.find(topic => topic.title === item.title)!;
    expect(digest.topGaps.tutorial[0]).toMatchObject({ gapScore: tutorial.gapScore, gapReason: tutorial.gapReason });
    expect(digest.markdown).not.toContain(camera.title);
    const reopened = createRadarService(fetcher, createDigestArchive(directory), () => now);
    expect((await reopened()).value.dailyDigest).toEqual(digest);
  });
});
