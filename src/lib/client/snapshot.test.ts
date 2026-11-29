import { describe, expect, it, vi } from "vitest";
import { sources } from "@/config/sources";
import { buildReports } from "../engine/reports";
import { summarizeTopic } from "../engine/summary";
import type { SourceItem } from "../types";
import {
  parseRadarResponse, readRadarSnapshot, reconcileRadar, snapshotKey, writeRadarSnapshot,
  type ClientRadarSnapshot, type RadarView,
} from "./snapshot";

const time = "2026-11-27T09:12:00.000Z";
const now = Date.parse(time);
const source: SourceItem = {
  id: "devto:47", source: "devto", region: "overseas", title: "How to deploy Postgres?",
  description: "Backup and restore guide", tags: ["postgres"], url: "https://dev.to/example/restore",
  publishedAt: time, comments: 5, points: 20,
};
const topic = summarizeTopic("backup", [source], now);
const { dailyDigest, surgingKeywords } = buildReports([topic], now);
const yesterday = buildReports([topic], now - 86_400_000).dailyDigest;
const snapshot: ClientRadarSnapshot = {
  topics: [topic], surgingKeywords, sourceHealth: [{ source: "devto", status: "ok", itemCount: 1, latencyMs: 18 }],
  dailyDigest, dailyDigests: [dailyDigest, yesterday], dataMode: "partial", itemCount: 1, fetchedAt: time, checkedAt: time,
};
const pending: RadarView = { data: null, cache: "", error: "", local: false };
const restored: RadarView = { ...pending, local: true, data: snapshot };
function storage() {
  const data = new Map<string, string>();
  return { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => { data.set(key, value); } };
}

describe("local SWR snapshot", () => {
  it.each([5, 6, 7, 8])("backfills low signal reasons from v%i and preserves them in v9", oldVersion => {
    const gossip = summarizeTopic("gossip", [{ ...source, title: "明星恋情曝光，狗仔晒红毯生图", description: "" }], now);
    const { lowSignal: _, lowSignalReason: _reason, ...oldTopic } = gossip;
    const legacy = oldVersion === 5 ? oldTopic : { ...oldTopic, lowSignal: true as const };
    const target = storage();
    expect(writeRadarSnapshot({ ...snapshot, topics: [legacy] }, target)).toBe(true);
    const raw = JSON.parse(target.getItem(snapshotKey)!);
    raw.version = oldVersion;
    target.setItem(snapshotKey, JSON.stringify(raw));
    const quality = { lowSignal: true, lowSignalReason: "gossip" };
    expect(parseRadarResponse({ ...snapshot, topics: [legacy] })?.topics[0]).toMatchObject(quality);
    const restored = readRadarSnapshot(target)!;
    expect(restored.topics[0]).toMatchObject(quality);
    expect(writeRadarSnapshot(restored, target)).toBe(true);
    expect(JSON.parse(target.getItem(snapshotKey)!).version).toBe(9);
    expect(readRadarSnapshot(target)?.topics[0]).toMatchObject(quality);
    expect(parseRadarResponse({ ...snapshot, topics: [{ ...legacy, lowSignal: "true" }] })).toBeNull();
  });

  it.each([
    [6, "扫码进群领资料", "promo", []],
    [8, "🐾 DEV Pet Corner #8: Show Us Your Pets!", "fluff", ["watercooler"]],
  ])("reclassifies low-signal posts from an offline v%i snapshot", (oldVersion, title, reason, tags) => {
    const legacy = { ...topic, primaryItem: { ...source, title, description: "", tags }, title };
    const target = storage();
    expect(writeRadarSnapshot({ ...snapshot, topics: [legacy] }, target)).toBe(true);
    const raw = JSON.parse(target.getItem(snapshotKey)!);
    raw.version = oldVersion;
    target.setItem(snapshotKey, JSON.stringify(raw));
    expect(readRadarSnapshot(target)?.topics[0]).toMatchObject({ lowSignal: true, lowSignalReason: reason });
  });

  it.each([null, [], "unknown", "constructor", "__proto__"])("rejects an invalid low signal reason %j", reason => {
    const invalid = { ...topic, lowSignal: true, lowSignalReason: reason };
    expect(parseRadarResponse({ ...snapshot, topics: [invalid] })).toBeNull();
  });

  it("rejects a reason without its low signal marker", () => {
    expect(parseRadarResponse({ ...snapshot, topics: [{ ...topic, lowSignalReason: "fluff" }] })).toBeNull();
  });

  it("round-trips semantic evidence without persisting the instance's pending flag", () => {
    const merged = { ...topic, resonance: { kind: "semantic" as const, entity: "Postgres 备份",
      semanticReason: "两帖都在讨论同一备份流程。", sourceGroups: [["devto" as const], ["v2ex" as const]] } };
    const target = storage();
    const incoming = { ...snapshot, topics: [merged], semanticPending: true as const };
    expect(parseRadarResponse(incoming)?.semanticPending).toBe(true);
    expect(writeRadarSnapshot(incoming, target)).toBe(true);
    expect(readRadarSnapshot(target)).toMatchObject({ topics: [merged] });
    expect(readRadarSnapshot(target)?.semanticPending).toBeUndefined();
    for (const semanticReason of [null, { text: "对象" }, "  ", "字".repeat(241)]) {
      expect(parseRadarResponse({ ...incoming, topics: [{ ...merged, resonance: { ...merged.resonance, semanticReason } }] })).toBeNull();
    }
  });

  it("updates a stored Product Hunt topic's domain without discarding its scores or daily archive", () => {
    const tool: SourceItem = {
      ...source, id: "producthunt:servnook", source: "producthunt", title: "ServNook", tags: [],
      description: "XAMPP stopped at PHP 8.2. ServNook runs PHP 8.5 on Windows",
    };
    const current = summarizeTopic("servnook", [tool], now);
    const oldTopic = { ...current, category: "general", keywords: ["servnook", "windows"] };
    const report = buildReports([oldTopic], now).dailyDigest;
    const target = storage();
    expect(writeRadarSnapshot({ ...snapshot, topics: [oldTopic], dailyDigest: report, dailyDigests: [report] }, target)).toBe(true);
    const result = readRadarSnapshot(target)!;
    expect(result.topics[0]).toMatchObject({
      id: "servnook", category: "development", velocityScore: oldTopic.velocityScore, heatIndex: oldTopic.heatIndex,
      keywords: expect.arrayContaining(["php"]),
    });
    expect(result.dailyDigest.topTrend?.snapshot?.topic.category).toBe("development");
    expect(result.dailyDigest.markdown).toBe(report.markdown);
  });

  it("restores the primary refactoring angle in the cached feed and both generations of the daily archive", () => {
    const primary = { ...source, title: "重构后测试全过，还是不放心", description: "模拟超时、限流，核对新旧代码的行为。" };
    const related = { ...source, id: "hn:1", title: "Ask HN: Is Claude Code nerfing projects?" };
    const current = summarizeTopic("refactoring", [primary, related], now);
    const oldTopic = { ...current, gapScore: 82, gapReason: "可围绕「旧话题」做一次使用限制实测。记录触发限制的操作、受影响的功能和恢复条件，再验证不同账户或套餐能否完成同一任务。" };
    const today = buildReports([oldTopic], now).dailyDigest;
    const prior = buildReports([oldTopic], now - 86_400_000).dailyDigest;
    delete prior.topTrend!.snapshot;
    delete prior.topGaps.pain_point[0].snapshot;
    const target = storage();
    writeRadarSnapshot({ ...snapshot, topics: [oldTopic], dailyDigest: today, dailyDigests: [today, prior] }, target);
    const result = readRadarSnapshot(target)!;
    expect(result.topics[0]).toMatchObject({ gapReason: current.gapReason, gapScore: 82 });
    for (const day of result.dailyDigests) {
      expect(day.topTrend?.gapReason).toBe(current.gapReason);
      expect(day.topGaps.pain_point[0]?.gapReason).toBe(current.gapReason);
      expect(day.markdown).toContain("回滚");
      expect(day.markdown).not.toContain("使用限制实测");
    }
  });

  it("restores an old cached feed and digest without reviving the game as a product comparison", () => {
    const game = { ...source, title: "把《死神 vs 火影 2.6》搬进浏览器，欢迎试玩", description: "" };
    const oldTopic = { ...summarizeTopic("game", [game], now), gapType: "alternative" as const,
      gapScore: 68, gapReason: "旧的产品选型理由" };
    const oldDay = buildReports([oldTopic], now).dailyDigest;
    oldDay.topTrend!.snapshot!.scoringVersion = 5;
    oldDay.topGaps.alternative[0].snapshot!.scoringVersion = 5;
    const target = storage();
    expect(writeRadarSnapshot({ ...snapshot, topics: [oldTopic], dailyDigest: oldDay, dailyDigests: [oldDay] }, target)).toBe(true);
    const next = readRadarSnapshot(target)!;
    expect(next.topics[0]).toMatchObject({ id: "game", gapType: null, gapScore: 0 });
    expect(next.dailyDigest.topGaps.alternative).toEqual([]);
    expect(next.dailyDigest.topTrend).toMatchObject({ id: "game", gapScore: 0, velocityScore: oldTopic.velocityScore });
    expect(next.dailyDigest.markdown).not.toContain(oldTopic.gapReason);
  });

  it("rebuilds an older keywords list for both API and local snapshots using the original discussions", () => {
    const oldPost = { ...source, title: "A fun Postgres app" };
    const secondPost: SourceItem = { ...source, id: "v2ex:1", source: "v2ex", region: "cn", title: "免费 Postgres 应用" };
    const legacy = {
      ...snapshot, topics: [{ ...topic, primaryItem: oldPost, relatedItems: [secondPost],
        sourceIds: ["devto", "v2ex"] as SourceItem["source"][], trendStatus: "rising" as const }],
      surgingKeywords: [{ term: "fun", sourceIds: ["devto", "v2ex"] as SourceItem["source"][],
        frequency: 2, averageVelocity: 90, category: "general" }],
    };
    const target = storage();
    expect(writeRadarSnapshot(legacy, target)).toBe(true);
    for (const data of [parseRadarResponse(legacy), readRadarSnapshot(target)]) {
      expect(data?.surgingKeywords.map(word => word.term)).toEqual(["postgres"]);
      expect(data?.topics).toEqual(legacy.topics);
    }
  });

  it("removes low-signal-only terms from older caches even when those terms are not stopwords", () => {
    const promotion = summarizeTopic("draw", [
      { ...source, title: "转发抽奖，抽一台澄蓝杯", description: "", tags: [] },
      { ...source, id: "v2ex:draw", source: "v2ex", region: "cn", title: "转发抽奖，抽一台澄蓝杯", description: "", tags: [] },
    ], now);
    expect(promotion.lowSignal).toBe(true);
    const legacy: ClientRadarSnapshot = { ...snapshot, topics: [promotion],
      surgingKeywords: [{ term: "澄蓝杯", frequency: 2, averageVelocity: 90, category: "general", sourceIds: ["devto", "v2ex"] }] };
    const target = storage();
    expect(writeRadarSnapshot(legacy, target)).toBe(true);
    const raw = JSON.parse(target.getItem(snapshotKey)!);
    raw.version = 7;
    target.setItem(snapshotKey, JSON.stringify(raw));
    expect(readRadarSnapshot(target)?.surgingKeywords).toEqual([]);
    expect(parseRadarResponse(legacy)?.surgingKeywords).toEqual([]);
  });

  it("preserves RSS feed ranks across local restores and accepts snapshots predating the rank field", () => {
    const rssItem: SourceItem = { ...source, source: "sspai", region: "cn", points: 0, comments: 0 };
    const target = storage();
    for (const feedRank of [undefined, 3]) {
      const entry = summarizeTopic("rss-article", [{ ...rssItem, feedRank }], now);
      const input = { ...snapshot, topics: [entry] };
      expect(parseRadarResponse(input)).not.toBeNull();
      expect(writeRadarSnapshot(input, target)).toBe(true);
      expect(readRadarSnapshot(target)?.topics).toEqual([entry]);
    }
    const raw = JSON.parse(target.getItem(snapshotKey)!);
    raw.data.topics[0].primaryItem.feedRank = "3";
    target.setItem(snapshotKey, JSON.stringify(raw));
    expect(readRadarSnapshot(target)).toBeNull();
  });

  it("round-trips a partial feed with full history and a single copy of today's digest", () => {
    const target = storage();
    const payload = { ...snapshot, heatmapData: [], sources: [] };
    const next = parseRadarResponse(payload)!;
    expect(next).toEqual(snapshot);
    expect(writeRadarSnapshot(next, target)).toBe(true);
    const entry = JSON.parse(target.getItem(snapshotKey)!);
    expect(entry.days.map((day: {date: string}) => day.date)).toEqual([dailyDigest.date, yesterday.date]);
    expect(entry.days[0]).not.toHaveProperty("markdown");
    expect(target.getItem(snapshotKey)!.length).toBeLessThan(JSON.stringify(payload).length);
    expect(readRadarSnapshot(target)).toEqual(snapshot);
  });

  it.each([
    { source: "zhihu", url: "https://www.zhihu.com/question/8", publishedAt: time, heatValue: 11_630_000 },
    { source: "baidu", url: "https://www.baidu.com/s?wd=AI", publishedAt: null },
    { source: "ithome", url: "https://www.ithome.com/0/900/001.htm", publishedAt: time },
    { source: "lobsters", url: "https://lobste.rs/s/abc", publishedAt: time },
    { source: "huggingface", url: "https://huggingface.co/papers/2410.00001", publishedAt: time },
    { source: "arstechnica", url: "https://arstechnica.com/gadgets/2026/11/story/", publishedAt: time },
    { source: "techcrunch", url: "https://techcrunch.com/2026/11/28/story/", publishedAt: time },
  ] as const)("restores $source ranks, timestamps and health with the prior archive intact", entry => {
    const post: SourceItem = { ...source, ...entry, id: entry.source + ":8", region: sources[entry.source].region,
      points: 0, comments: 0, feedRank: 1 };
    const current = summarizeTopic("topic-" + entry.source, [post], now);
    const today = buildReports([current], now).dailyDigest;
    const input: ClientRadarSnapshot = { ...snapshot, topics: [current], dailyDigest: today,
      dailyDigests: [today, yesterday], sourceHealth: [{ source: entry.source, status: "ok", itemCount: 1, latencyMs: 78 }] };
    const target = storage();
    expect(parseRadarResponse(input)).toEqual(input);
    expect(writeRadarSnapshot(input, target)).toBe(true);
    expect(JSON.parse(target.getItem(snapshotKey)!).version).toBe(9);
    expect(readRadarSnapshot(target)).toEqual(input);
  });

  it("preserves the time and diagnostic of a retained source cache", () => {
    const health = { source: "v2ex", status: "degraded", itemCount: 30, latencyMs: 6500,
      error: "Request timed out；已保留上次缓存", cachedAt: time } as const;
    const input = { ...snapshot, sourceHealth: [health] };
    const target = storage();
    expect(writeRadarSnapshot(input, target)).toBe(true);
    expect(readRadarSnapshot(target)?.sourceHealth).toEqual([health]);
  });

  it.each([
    ["version", 1],
    ["version", 2],
    ["version", 3],
    ["version", 4],
    ["version", 90],
    ["data.sourceHealth.0.source", "unknown"],
    ["data.sourceHealth.0.cachedAt", "invalid"],
    ["data.checkedAt", "invalid"],
    ["data.dataMode", ["live"]],
    ["data.topics.0.primaryItem.url", "javascript:alert(1)"],
    ["data.topics.0.primaryItem.heatValue", -1],
    ["data.topics.0.primaryItem.heatValue", "62 万"],
    ["data.topics.0.primaryItem.interactionsUnavailable", "unknown"],
    ["data.topics.0.relatedItems", [{ ...source, url: "data:text/html,hello" }]],
    ["days.0.date", "??"],
    ["days.0.topTrend.url", "javascript:alert(1)"],
    ["days.0.topTrend.snapshot.topic", {}],
    ["days.0.topTrend.snapshot.topic.relatedItems", [{ ...source, url: "vbscript:demo" }]],
    ["data.surgingKeywords", [{ term: { bad: true } }]],
  ] as const)("discards an invalid %s", (path, replacement) => {
    const target = storage();
    writeRadarSnapshot(snapshot, target);
    const value: Record<string, unknown> = JSON.parse(target.getItem(snapshotKey)!);
    const keys = path.split(".");
    let container = value;
    for (const key of keys.slice(0, -1)) container = container[key] as Record<string, unknown>;
    container[keys.at(-1)!] = replacement;
    target.setItem(snapshotKey, JSON.stringify(value));
    expect(readRadarSnapshot(target)).toBeNull();
  });

  it("handles inaccessible, oversized and corrupt storage without hiding the live result", () => {
    const target = storage();
    expect(readRadarSnapshot(target)).toBeNull();
    target.setItem(snapshotKey, "{");
    expect(readRadarSnapshot(target)).toBeNull();
    target.setItem(snapshotKey, "x".repeat(1_000_000));
    expect(readRadarSnapshot(target)).toBeNull();
    const blocked = { getItem: () => { throw new Error("SecurityError"); }, setItem: () => { throw new Error("SecurityError"); } };
    expect(writeRadarSnapshot(snapshot, blocked)).toBe(false);
    expect(readRadarSnapshot(blocked)).toBeNull();
    expect(reconcileRadar(pending, snapshot).data).toBe(snapshot);
  });

  it("keeps the current day's full snapshot when history cannot fit, preserving other browser data", () => {
    const target = storage();
    target.setItem("brief", "saved notes");
    const small = {
      ...target,
      setItem: (key: string, raw: string) => {
        if (JSON.parse(raw).days.length > 1) throw new Error("QuotaExceededError");
        target.setItem(key, raw);
      },
    };
    expect(writeRadarSnapshot(snapshot, small)).toBe(true);
    expect(readRadarSnapshot(target)).toEqual({ ...snapshot, dailyDigests: [dailyDigest] });
    const full = { ...target, setItem: vi.fn(() => { throw new Error("QuotaExceededError"); }) };
    expect(writeRadarSnapshot(snapshot, full)).toBe(false);
    expect(target.getItem("brief")).toBe("saved notes");
    expect(readRadarSnapshot(target)?.topics).toEqual(snapshot.topics);
  });

  it("does not replace the last successful cache with outages or a slower tab's earlier response", () => {
    const target = storage();
    writeRadarSnapshot(snapshot, target);
    const observations: Partial<ClientRadarSnapshot>[] = [
      { dataMode: "offline" }, { dataMode: "stale" }, { topics: [], itemCount: 0 }, { fetchedAt: "2026-11-26T08:00:00Z" },
    ];
    for (const change of observations) expect(writeRadarSnapshot({ ...snapshot, ...change }, target)).toBe(false);
    expect(readRadarSnapshot(target)).toEqual(snapshot);
  });
});

describe("radar revalidation", () => {
  it("keeps a restored feed on network errors, invalid responses, or an empty outage from the server", () => {
    for (const next of [null, parseRadarResponse({ ...snapshot, topics: [null] }),
      { ...snapshot, dataMode: "offline" as const, itemCount: 0, topics: [] }]) {
      expect(reconcileRadar(restored, next)).toMatchObject({ data: { topics: snapshot.topics }, local: true });
      expect(reconcileRadar(restored, next).error).toMatch(/快照/u);
    }
    expect(reconcileRadar(pending, null)).toMatchObject({ data: null, error: expect.stringContaining("连接失败") });
  });

  it("keeps local content and reports the new failed health check on a 200 stale response", () => {
    const check: ClientRadarSnapshot = { ...snapshot, dataMode: "stale", checkedAt: new Date(now + 12000).toISOString(),
      sourceHealth: [{ source: "devto", status: "error", itemCount: 0, latencyMs: 5000 }] };
    const view = reconcileRadar(restored, check);
    expect(view).toMatchObject({ local: true, data: { fetchedAt: snapshot.fetchedAt, itemCount: snapshot.itemCount,
      checkedAt: check.checkedAt, sourceHealth: check.sourceHealth } });
    expect(view.data?.topics).toBe(snapshot.topics);
    expect(view.error).toContain("继续显示上次快照");
    expect(reconcileRadar(restored, { ...check, fetchedAt: new Date(now + 5000).toISOString() }))
      .toMatchObject({ local: false, data: { dataMode: "stale" }, error: expect.stringContaining("上次快照") });
  });

  it("installs the new observation and clears the fallback notice after a successful retry", () => {
    const retry = reconcileRadar(restored, null);
    const next = { ...snapshot, fetchedAt: new Date(now + 1000).toISOString() };
    expect(reconcileRadar(retry, next, "miss")).toEqual({ data: next, local: false, cache: "miss", error: "" });
    expect(reconcileRadar({ ...restored, data: next }, snapshot).data).toBe(next);
  });

  it("shows the API's normal cold offline and server stale responses on a browser without a snapshot", () => {
    const offline = { ...snapshot, topics: [], dataMode: "offline" as const, itemCount: 0 };
    expect(reconcileRadar(pending, offline).data).toBe(offline);
    const stale = { ...snapshot, dataMode: "stale" as const };
    expect(reconcileRadar(pending, stale).data).toBe(stale);
  });
});
