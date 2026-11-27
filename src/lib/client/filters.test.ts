import { describe, expect, it } from "vitest";
import { insightSlices } from "./insights";
import type { SourceId, SourceItem } from "../types";
import { buildReports } from "../engine/reports";
import { summarizeTopic } from "../engine/summary";
import { filterTopics, projectDigest, projectTopics, visibleKeywords } from "./filters";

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
});

describe("filtered archive and Markdown", () => {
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
