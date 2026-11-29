import { describe, expect, it } from "vitest";
import { insightSlices } from "./insights";
import { detailNeighbors, moveTopicCursor } from "./shortcuts";
import type { TopicDeltas } from "./deltas";
import type { WritingStatus } from "./library";
import type { TopicTranslationLookup } from "../translation-shared";
import type { SourceId, SourceItem, TopicCluster } from "../types";
import { evaluateEditorialValue } from "../engine/editorial-value";
import { buildHeatmap, buildReports } from "../engine/reports";
import { pickInfoGapHighlights } from "../engine/info-gap";
import { summarizeTopic } from "../engine/summary";
import { mutedTopicIds } from "./mutewords";
import { matchesVerticalFocus, verticalFocusBoost } from "./vertical-focus";
import {
  defaultRankingSort, featuredCounts, filterFeaturedTopics, filterInfoGapTopics, filterPublishedTopics, filterTopicNoise, filterTopics, nextRankingSort, projectDigest,
  projectTopics, sortFeaturedTopics, sortRankingTopics, topFiveTopics, visibleKeywords,
} from "./filters";

const now = Date.parse("2026-11-27T04:00:00Z");
function item(source: SourceId, title: string, description = ""): SourceItem {
  return {
    id: source, source, title, description, region: source === "v2ex" ? "cn" : "overseas",
    url: "https://example.org/" + source, publishedAt: new Date(now - 3600000).toISOString(),
    points: 30, comments: 10, tags: [],
  };
}
const primary = item("hackernews", "How to configure PostgreSQL WAL?");
const related = item("v2ex", "Postgres 复制日志", "京沪两地切换");
const shared = summarizeTopic("postgres", [primary, related], now);
const solo = summarizeTopic("docker", [item("devto", "Docker containers")], now);

describe("source and feed filters", () => {
  it("composes information gaps and highlights with selected sources, regions, search and noise filters", () => {
    const choice = (id: string, source: SourceId, title: string) =>
      ({ ...summarizeTopic(id, [item(source, title)], now), velocityScore: 77 });
    const overseas = choice("test-heap", "hackernews", "Memory profiling with heap snapshots");
    const muted = choice("test-muted", "devto", "Memory profiling on unsupported stacks");
    const disabled = choice("test-disabled", "reddit", "Memory profiling by process");
    const domestic = choice("test-db", "v2ex", "数据库 memory 排查实录");
    const spam = { ...choice("test-spam", "devto", "Memory prize giveaway"), lowSignal: true as const };
    const both = { ...summarizeTopic("test-both", [{ ...primary, title: "Memory allocation explained" }, related], now), velocityScore: 90 };

    const scoped = projectTopics([overseas, muted, disabled, domestic, spam, both], ["hackernews", "devto", "v2ex"], now);
    for (const hideLowSignal of [false, true]) {
      const { topics } = filterTopicNoise(scoped, hideLowSignal, mutedTopicIds(scoped, ["unsupported"]));
      const search = filterTopics(topics, "all", "memory", "");
      expect(filterInfoGapTopics(search, false)).toBe(search);
      expect(filterInfoGapTopics(search, true).map(({ id }) => id).sort()).toEqual([domestic.id, overseas.id].sort());
      const regional = filterInfoGapTopics(filterTopics(topics, "overseas", "memory", ""), true);
      expect(regional).toEqual([overseas]);
      expect(pickInfoGapHighlights(regional)).toEqual([{ topic: overseas, kind: "overseas-to-cn" }]);
    }
  });

  it("applies both noise controls before deriving the ranking and Top 5 and counts an overlap once", () => {
    const giveaway = { ...solo, id: "giveaway", lowSignal: true as const, velocityScore: 98 };
    const gossip = { ...solo, id: "gossip", lowSignal: true as const, velocityScore: 99 };
    const optional = { ...solo, id: "mute-only", velocityScore: 97 };
    const stories = [giveaway, gossip, optional, shared];
    const hidden = filterTopicNoise(stories, true, new Set([gossip.id, optional.id, "missing"]));
    expect(hidden).toEqual({ topics: [shared], mutedCount: 2, lowSignalCount: 1 });
    expect(topFiveTopics(hidden.topics)).toEqual([shared]);
    expect(sortRankingTopics(hidden.topics)).toEqual([shared]);
    expect(filterTopicNoise(stories, false, new Set([optional.id])).topics).toEqual([giveaway, gossip, shared]);
    expect(filterTopicNoise(stories, false, new Set()).topics).toBe(stories);
  });

  it("preserves stable IDs, replaces a disabled primary and recomputes all visible signals", () => {
    const visible = projectTopics([shared, solo], ["v2ex"], now);
    expect(visible).toEqual([summarizeTopic(shared.id, [related], now)]);
    expect(visible[0].gapType).toBeNull();
    expect(visible[0].keywords).not.toContain("wal");
    expect(shared.primaryItem).toBe(primary);
    expect(projectTopics([shared], [], now)).toEqual([]);
  });

  it("reuses full clusters and recognizes related-region coverage, gaps and exact canonical keywords", () => {
    expect(projectTopics([shared], ["v2ex", "hackernews"], now)[0]).toBe(shared);
    expect(filterTopics([solo, shared], "cn", "京沪  ＰＯＳＴＧＲＥＳ", "postgres")).toEqual([shared]);
    expect(filterTopics([solo, shared], "gap", "", "")).toEqual([shared]);
    expect(filterTopics([shared], "overseas", "", "post")).toEqual([]);
    expect(filterTopics([shared, solo], "all", "missing", "")).toEqual([]);
    expect(filterTopics([shared], "all", "   ", "")).toEqual([shared]);
  });

  it("requires actual cross-platform mentions for keyword chips after toggling a source off", () => {
    expect(visibleKeywords([shared])).toContainEqual(expect.objectContaining({ term: "postgres", frequency: 2 }));
    expect(visibleKeywords(projectTopics([shared], ["v2ex"], now))).toEqual([]);
  });

  it("keeps semantic evidence through source projection only while distinct platforms remain visible", () => {
    const extra = item("lobsters", "PostgreSQL WAL replication options");
    const resonance = { kind: "semantic" as const, entity: "PostgreSQL WAL 配置",
      semanticReason: "这些讨论都说明如何在 PostgreSQL 中配置 WAL 复制。",
      sourceGroups: [["hackernews" as const], ["v2ex" as const], ["lobsters" as const]] };
    const topic = { ...summarizeTopic(shared.id, [primary, related, extra], now), resonance };
    const [twoSources] = projectTopics([topic], ["hackernews", "v2ex"], now);
    expect(twoSources.resonance).toEqual({ ...resonance, sourceGroups: [["hackernews"], ["v2ex"]] });
    expect(projectTopics([topic], ["v2ex"], now)[0].resonance).toBeUndefined();
  });
});

describe("featured and ranking text search", () => {
  const topic = {
    ...shared, title: "Ｃｌａｕｄｅ workspace", gapReason: "复盘 agent 的费用", keywords: ["MCP"],
    category: "development", primaryItem: {
      ...primary, title: "Dispatch queues", description: "用 C++ 构建 [worker]", tags: ["runtime"],
    },
    relatedItems: [{ ...related, title: "多进程队列", description: "排队延迟飙升" }],
  };

  it.each([
    ["title and gap reason", "claude agent"],
    ["full-width text and ideographic spaces", "Ｃｌａｕｄｅ　ａｇｅｎｔ"],
    ["primary summary and literal punctuation", "ｃ＋＋ [WORKER]"],
    ["keyword and primary title", "mcp DISPATCH"],
    ["related title and summary", "延迟\n多进程"],
    ["English category and tag", "development runtime"],
    ["visible Chinese category label", "开发技术 ＭＣＰ"],
  ])("matches all terms across %s", (_label, query) => {
    expect(filterTopics([solo, topic], "all", query, "")).toEqual([topic]);
  });

  it("requires every term in a single topic and its discussions", () => {
    expect(filterTopics([topic, solo], "all", "claude Docker", "")).toEqual([]);
  });

  it("treats regex metacharacters as plain text even when other terms match", () => {
    expect(filterTopics([topic], "all", "claude .*", "")).toEqual([]);
  });

  it("searches only discussions visible after source projection", () => {
    const projected = projectTopics([topic], ["hackernews"], now);
    expect(filterTopics(projected, "all", "dispatch 多进程", "")).toEqual([]);
    expect(filterTopics(projected, "all", "dispatch c++", "")).toEqual(projected);
  });

  const english = summarizeTopic("network-storage", [
    item("hackernews", "Neural networks for storage", "Report on disk usage"),
  ], now);
  const lookupTranslation: TopicTranslationLookup = candidate => candidate.id === english.id
    ? { titleZh: "用于存储的神经网络", summaryZh: "报告比较不同硬盘的使用量" } : undefined;

  it.each(["神经网络", "硬盘", "神经网络　硬盘", "Neural 硬盘"])(
    "matches %s across the original fields and cached translated title and summary",
    query => {
      expect(filterTopics([solo, english], "all", query, "", lookupTranslation)).toEqual([english]);
      expect(filterTopics([solo, english], "all", query, "", () => undefined)).toEqual([]);
      expect(filterTopics([solo, english], "all", query, "")).toEqual([]);
    },
  );

  it("preserves original matching and independent region, keyword and multi-term constraints", () => {
    expect(filterTopics([english], "overseas", "Neural", "", lookupTranslation)).toEqual([english]);
    expect(filterTopics([english], "cn", "神经网络", "", lookupTranslation)).toEqual([]);
    expect(filterTopics([english], "all", "神经网络", "硬盘", lookupTranslation)).toEqual([]);
    expect(filterTopics([english, solo], "all", "神经网络 Docker", "", lookupTranslation)).toEqual([]);
  });
});

describe("hide published topics", () => {
  const unsaved = { ...shared, id: "unsaved" };
  const draft = { ...solo, id: "draft" };
  const topics = [unsaved, shared, solo, draft];
  const statuses = new Map<string, WritingStatus>([[solo.id, "planned"], [draft.id, "drafting"], [shared.id, "published"]]);

  it("keeps the original feed when the switch is off", () => {
    expect(filterPublishedTopics(topics, statuses, false)).toBe(topics);
  });

  it("filters only published IDs, preserving order, same-title topics and library records", () => {
    expect(filterPublishedTopics(topics, statuses, true)).toEqual([unsaved, solo, draft]);
    expect(topics).toEqual([unsaved, shared, solo, draft]);
    expect(statuses.get(shared.id)).toBe("published");
  });

  it("restores the topic when the last published entry changes status or is removed", () => {
    const updated = new Map(statuses);
    updated.set(shared.id, "drafting");
    expect(filterPublishedTopics(topics, updated, true)).toEqual(topics);
    updated.delete(shared.id);
    expect(filterPublishedTopics(topics, updated, true)).toEqual(topics);
    expect(filterPublishedTopics(topics, new Map(), true)).toEqual(topics);
  });

  it("matches IDs after source projection and removes them before chart counts and ranking", () => {
    const golden = { ...projectTopics([shared], ["v2ex"], now)[0], velocityScore: 90, gapScore: 75 };
    const eligible = filterPublishedTopics([golden, solo], statuses, true);
    expect(featuredCounts(eligible).golden).toBe(0);
    expect(sortRankingTopics(eligible)).toEqual([solo]);
  });
});

describe("filtered archive and Markdown", () => {
  it("can select a current source's leading story outside the global digest without leaking it into an older archive", () => {
    const digest = buildReports([shared], now).dailyDigest;
    const story = summarizeTopic("engineering", [{ ...item("juejin", "用 Rust 手把手构建搜索索引"), region: "cn" }], now);
    const current = projectDigest(digest, ["juejin"], { visibleTopics: [story], observedAt: now });
    expect(current.topTrend?.sourceIds).toEqual(["juejin"]);
    expect(current.topGaps.tutorial.map(entry => entry.id)).toContain(story.id);
    expect(current.markdown).toContain(story.title);
    const past = projectDigest({ ...digest, date: "2026-11-26" }, ["juejin"], { visibleTopics: [story], observedAt: now });
    expect(past.topTrend).toBeNull();
    expect(past.topGaps.tutorial).toEqual([]);
  });
  it("uses archived observations for scores, source URLs and the exported brief", () => {
    const digest = buildReports([shared], now).dailyDigest;
    const result = projectDigest(digest, ["v2ex"]);
    expect(result.date).toBe(digest.date);
    expect(result.topTrend?.snapshot?.topic).toEqual(summarizeTopic("postgres", [related], now));
    expect(result.markdown).toContain(related.url);
    expect(result.markdown).not.toContain(primary.url);
    expect(result.topGaps.tutorial).toEqual([]);
  });

  it("supports older summary-only entries without exposing unavailable links in partial filters", () => {
    const digest = buildReports([shared], now).dailyDigest;
    const summary = { ...digest.topTrend! };
    delete summary.snapshot;
    const old = { ...digest, topTrend: summary, topGaps: { ...digest.topGaps, tutorial: [summary] } };
    expect(projectDigest(old, ["hackernews", "v2ex"]).topTrend).toEqual(summary);
    const hidden = projectDigest(old, ["v2ex"]);
    expect(hidden.topTrend).toBeNull();
    expect(hidden.markdown).not.toContain(primary.url);
    expect(projectDigest(old, []).topGaps.tutorial).toEqual([]);
  });
});

describe("linked chart filters", () => {
  it("keeps Chinese-only card categories and clickable heatmap rows in sync after a source change", () => {
    const hardware = summarizeTopic("memory", [
      item("hackernews", "Memory hardware prices"),
      item("v2ex", "内存涨价预期大幅下调"),
    ], now);
    const finance = summarizeTopic("savings", [item("v2ex", "10万起存的大额存单要来了")], now);
    const visible = projectTopics([hardware, finance], ["v2ex"], now);
    const { shown, heatmap } = insightSlices(visible, { category: "technology", gap: null, keyword: "" });
    expect(shown.map(topic => topic.title)).toEqual(["内存涨价预期大幅下调"]);
    expect(buildHeatmap(heatmap).map(row => [row.category, row.cnItemCount, row.overseasHeat]))
      .toEqual([["business", 1, null], ["technology", 1, null]]);
  });

  it("combines all selections for the scatter and list, keeping alternatives for each chart", () => {
    const candidate = { ...shared, category: "development", gapType: "tutorial" as const, keywords: ["postgres"] };
    const otherArea = { ...candidate, id: "ai-post", category: "ai" };
    const otherGap = { ...candidate, id: "alternate", gapType: "alternative" as const };
    const otherWord = { ...candidate, id: "other-word", keywords: ["sqlite"] };
    const slices = insightSlices([candidate, otherArea, otherGap, otherWord], {
      category: "development", gap: "tutorial", keyword: "postgres",
    });
    expect(slices.shown).toEqual([candidate]);
    expect(slices.heatmap).toEqual([candidate, otherArea]);
    expect(slices.distribution).toEqual([candidate, otherGap]);
    expect(slices.keywords).toEqual([candidate, otherWord]);
  });
});

describe("featured pills", () => {
  const edge = { ...shared, velocityScore: 50, gapScore: 55 };
  const justSlow = { ...solo, id: "slow", velocityScore: 49, gapScore: 90 };
  const justShallow = { ...solo, id: "shallow", velocityScore: 90, gapScore: 54 };

  it("includes both golden boundaries and counts two visible sources even for exact reposts", () => {
    const input = [justSlow, justShallow, edge];
    expect(featuredCounts(input)).toEqual({ golden: 1, resonance: 1, new: 0 });
    expect(filterFeaturedTopics(input, "golden")).toEqual([edge]);
    expect(filterFeaturedTopics(input, "resonance")).toEqual([edge]);
    expect(filterFeaturedTopics(input, null)).toBe(input);
    expect(featuredCounts([])).toEqual({ golden: 0, resonance: 0, new: 0 });
  });

  it("counts projected discussions under the current region, search and chart constraints", () => {
    const topics = [edge, justSlow, justShallow];
    const regional = filterTopics(topics, "cn", "复制", "");
    const selected = { category: edge.category, gap: edge.gapType, keyword: "postgres" };
    const chart = insightSlices(regional, selected);
    expect(featuredCounts(chart.shown)).toEqual({ golden: 1, resonance: 1, new: 0 });
    for (const pill of ["golden", "resonance"] as const) {
      expect(insightSlices(filterFeaturedTopics(regional, pill), selected).shown).toHaveLength(featuredCounts(chart.shown)[pill]);
    }
    const oneSource = projectTopics(topics, ["v2ex"], now);
    expect(featuredCounts(oneSource)).toEqual({ golden: 0, resonance: 0, new: 0 });
    expect(filterFeaturedTopics(oneSource, "resonance")).toEqual([]);
  });

  it("counts and filters newly listed IDs without including warming or unchanged topics", () => {
    const topics = [justSlow, edge, justShallow];
    const deltas: TopicDeltas = new Map([
      [edge.id, { kind: "new" }],
      [justSlow.id, { kind: "warming", increase: 5 }],
    ]);
    expect(featuredCounts(topics, deltas).new).toBe(1);
    expect(filterFeaturedTopics(topics, "new", deltas)).toEqual([edge]);
    expect(filterFeaturedTopics(topics, "new")).toEqual([]);
    expect(filterFeaturedTopics(topics, null, deltas)).toBe(topics);
  });

  it("counts only new topics still visible under the selected sources and search", () => {
    const deltas: TopicDeltas = new Map([[edge.id, { kind: "new" }], [justSlow.id, { kind: "new" }]]);
    const visible = filterTopics(projectTopics([edge, justSlow], ["v2ex"], now), "cn", "复制", "");
    expect(featuredCounts(visible, deltas).new).toBe(1);
    expect(filterFeaturedTopics(visible, "new", deltas).map(topic => topic.id)).toEqual([edge.id]);
    const missing = filterTopics(visible, "all", "missing", "");
    expect(featuredCounts(missing, deltas).new).toBe(0);
  });
});

describe("ranking opportunity filters", () => {
  const edge = { ...shared, id: "edge", velocityScore: 50, gapScore: 55, heatIndex: 85 };
  const fast = { ...solo, id: "fast", velocityScore: 89, gapScore: 75, heatIndex: 33 };
  const echo = { ...shared, id: "echo", velocityScore: 35, gapScore: 87, heatIndex: 95 };
  const topics = [echo, fast, edge];

  it.each([
    ["golden", "velocity", ["fast", "edge"]],
    ["golden", "platforms", ["edge", "fast"]],
    ["golden", "heat", ["edge", "fast"]],
    ["resonance", "velocity", ["edge", "echo"]],
    ["resonance", "platforms", ["edge", "echo"]],
    ["resonance", "heat", ["echo", "edge"]],
  ] as const)("keeps the %s chip, %s descending order and keyboard sequence in agreement", (filter, key, ids) => {
    const shown = sortRankingTopics(filterFeaturedTopics(topics, filter), { key, direction: "desc" });
    expect(shown.map(topic => topic.id)).toEqual(ids);
    expect(featuredCounts(topics)[filter]).toBe(shown.length);
    expect(moveTopicCursor(shown, null, 1)).toBe(ids[0]);
    expect(moveTopicCursor(shown, ids[0], 1)).toBe(ids[1]);
    expect(detailNeighbors(shown, ids[1])?.previous?.id).toBe(ids[0]);
  });

  it("updates ranking counts when a single community remains and a prior resonance no longer qualifies", () => {
    const projected = projectTopics(topics, ["v2ex"], now);
    const eligible = filterTopics(projected, "cn", "复制", "");
    expect(eligible).toHaveLength(2);
    expect(featuredCounts(eligible).resonance).toBe(0);
    expect(sortRankingTopics(filterFeaturedTopics(eligible, "resonance"))).toEqual([]);
  });
});

describe("featured sorting", () => {
  const fast = { ...solo, id: "fast", velocityScore: 95, gapScore: 0, heatIndex: 10 };
  const gap = { ...shared, id: "gap", velocityScore: 65, gapScore: 100, heatIndex: 20,
    primaryItem: { ...primary, publishedAt: null }, relatedItems: [{ ...related, publishedAt: "2030-11-01T00:00:00Z" }] };
  const balanced = { ...solo, id: "balanced", velocityScore: 80, gapScore: 80, heatIndex: 90,
    primaryItem: { ...solo.primaryItem, publishedAt: new Date(now).toISOString() } };
  it.each([
    ["combined", ["balanced", "gap", "fast"]],
    ["velocity", ["fast", "balanced", "gap"]],
    ["gap", ["gap", "balanced", "fast"]],
    ["latest", ["balanced", "fast", "gap"]],
  ] as const)("orders by %s without changing the shared input", (sort, ids) => {
    const topics = [gap, fast, balanced];
    expect(sortFeaturedTopics(topics, sort).map(t => t.id)).toEqual(ids);
    expect(topics).toEqual([gap, fast, balanced]);
  });

  it("keeps missing or malformed dates last and breaks equal scores and dates consistently", () => {
    const unknown = { ...gap, id: "unknown", primaryItem: { ...primary, publishedAt: "invalid" } };
    expect(sortFeaturedTopics([unknown, fast, gap], "latest").map(t => t.id)).toEqual(["fast", "gap", "unknown"]);
    expect(sortFeaturedTopics([unknown, gap], "gap").map(t => t.id)).toEqual(["gap", "unknown"]);
  });

  it("ranks an actionable cross-region topic above faster topics and demotes high-velocity noise", () => {
    const regional = { ...gap, gapType: "tutorial" as const };
    const noise = { ...fast, id: "giveaway", velocityScore: 100, lowSignal: true as const };
    const topics = [noise, fast, regional];

    expect(sortFeaturedTopics(topics, "velocity")).toEqual(topics);
    expect(sortFeaturedTopics(topics, "value")).toEqual([regional, fast, noise]);
    expect(evaluateEditorialValue(noise).rating).toBe("watch");
  });

  it("adds focus only to eligible ranking scores and breaks value ties consistently", () => {
    const focused = { ...balanced, id: "focused", category: "ai" as const };
    const close = { ...focused, id: "close", category: "science" as const };
    const twin = { ...close, id: "alpha" };
    const noise = { ...focused, id: "noise", lowSignal: true as const };
    const topics = [noise, close, focused, twin];
    const scores = new Map([[focused.id, 65], [close.id, 73], [twin.id, 73], [noise.id, 57]]);
    const boost = (topic: TopicCluster) => topic.category === "ai" ? verticalFocusBoost : 0;

    expect(sortFeaturedTopics(topics, "value", undefined, scores)).toEqual([twin, close, focused, noise]);
    expect(sortFeaturedTopics(topics, "value", boost, scores)).toEqual([focused, twin, close, noise]);
    expect(scores.get(focused.id)).toBe(65);
    expect(topics).toEqual([noise, close, focused, twin]);
  });

  it("promotes relevant topics by 18 points without hiding other topics or displacing overwhelming signals", () => {
    const leading = { ...solo, id: "leading", category: "science", velocityScore: 100, gapScore: 100, heatIndex: 100 };
    const close = { ...solo, id: "close", category: "general", velocityScore: 78, gapScore: 50, heatIndex: 75 };
    const focused = { ...solo, id: "focus", category: "ai", velocityScore: 70, gapScore: 48, heatIndex: 60 };
    const noise = { ...focused, id: "noise", lowSignal: true as const, velocityScore: 66 };
    const topics = [focused, close, leading, noise];
    const boost = (topic: TopicCluster) => matchesVerticalFocus(topic, "ai") ? verticalFocusBoost : 0;

    expect(sortFeaturedTopics(topics, "combined")).toEqual([leading, close, focused, noise]);
    expect(sortFeaturedTopics(topics, "combined", boost)).toEqual([leading, focused, close, noise]);
    expect(sortFeaturedTopics(topics, "combined", topic => topic === noise ? verticalFocusBoost : 0)).toEqual([leading, close, focused, noise]);
    for (const sort of ["velocity", "gap", "latest"] as const) {
      expect(sortFeaturedTopics(topics, sort, boost)).toEqual(sortFeaturedTopics(topics, sort));
    }
    expect(topics).toEqual([focused, close, leading, noise]);
  });
});

describe("ranking sorting", () => {
  const broad = { ...shared, id: "broad", velocityScore: 50, heatIndex: 70 };
  const fast = { ...solo, id: "fast", velocityScore: 95, heatIndex: 70 };
  const hot = { ...solo, id: "hot", velocityScore: 50, heatIndex: 96 };
  const alpha = { ...fast, id: "alpha" };
  const topics = [broad, fast, hot, alpha] as const;

  it("defaults to velocity, then heat, then a stable ID without mutating the source", () => {
    expect(sortRankingTopics(topics)).toEqual([alpha, fast, hot, broad]);
    expect(topics).toEqual([broad, fast, hot, alpha]);
    expect(sortRankingTopics([])).toEqual([]);
  });

  it("limits the rail and its drawer to the same five ranked items including tied scores", () => {
    const warm = { ...hot, id: "warm", velocityScore: 51 };
    const cool = { ...hot, id: "cool", velocityScore: 49 };
    const ranked = topFiveTopics([cool, ...topics, warm]);
    expect(ranked).toEqual([alpha, fast, warm, hot, broad]);
    for (const [index, topic] of ranked.entries()) {
      expect(detailNeighbors(ranked, topic.id)).toEqual({
        index, total: 5, previous: ranked[index - 1] ?? null, next: ranked[index + 1] ?? null,
      });
    }
    expect(detailNeighbors(ranked, cool.id)).toBeNull();
  });

  it("uses the actual number of visible rail items on a short list", () => {
    expect(topFiveTopics([])).toEqual([]);
    expect(detailNeighbors(topFiveTopics([fast]), fast.id)).toBeNull();
    expect(detailNeighbors(topFiveTopics([hot, fast]), hot.id)).toEqual({
      index: 1, total: 2, previous: fast, next: null,
    });
  });

  it.each([
    ["platforms", "desc", [broad, alpha, fast, hot]],
    ["platforms", "asc", [alpha, fast, hot, broad]],
    ["heat", "desc", [hot, alpha, fast, broad]],
    ["heat", "asc", [alpha, fast, broad, hot]],
    ["velocity", "desc", [alpha, fast, hot, broad]],
    ["velocity", "asc", [hot, broad, alpha, fast]],
  ] as const)("orders %s %s with deterministic ties after snapshot reorder", (key, direction, expected) => {
    expect(sortRankingTopics(topics, { key, direction })).toEqual(expected);
    expect(sortRankingTopics([...topics].reverse(), { key, direction })).toEqual(expected);
  });

  it("uses the projected visible platform count when a source is disabled", () => {
    const projected = projectTopics([broad, fast], ["hackernews", "devto"], now);
    const visible = projected.find(topic => topic.id === broad.id)!;
    expect(visible.sourceIds).toEqual(["hackernews"]);
    expect(sortRankingTopics(projected, { key: "platforms", direction: "desc" })).toEqual(sortRankingTopics(projected));
  });

  it("toggles the active column and starts each newly selected column descending", () => {
    expect(defaultRankingSort).toEqual({ key: "velocity", direction: "desc" });
    const ascending = nextRankingSort(defaultRankingSort, "velocity");
    expect(ascending).toEqual({ key: "velocity", direction: "asc" });
    expect(nextRankingSort(ascending, "velocity")).toEqual(defaultRankingSort);
    expect(nextRankingSort(ascending, "heat")).toEqual({ key: "heat", direction: "desc" });
    expect(nextRankingSort(defaultRankingSort, "platforms")).toEqual({ key: "platforms", direction: "desc" });
  });
});
