import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDigestArchive } from "./archive";
import { RETRY_TTL_MS } from "./cache";
import { renderDigest } from "./engine/reports";
import { clusterTopics } from "./engine/topics";
import { createRadarService } from "./radar";
import type { SourceHealth, SourceItem } from "./types";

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

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), "trend-gap-test-"));
  now = Date.parse("2026-11-26T15:55:00Z");
});
afterEach(async () => { await rm(directory, { recursive: true, force: true }); });

describe("radar service", () => {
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
