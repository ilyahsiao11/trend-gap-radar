import { describe, expect, it } from "vitest";
import type { GapType, SourceItem, TopicCluster } from "../types";
import { buildReports, mergeDailyDigests } from "./reports";

const now = Date.parse("2026-11-27T16:30:00Z");

function item(id: string, source: SourceItem["source"], title: string): SourceItem {
  return {
    id, source, title, url: `https://example.org/${id}`, description: "", publishedAt: null,
    region: source === "sspai" || source === "v2ex" ? "cn" : "overseas", points: 10, comments: 2, tags: [],
  };
}

function cluster(id: string, primaryItem: SourceItem, fields: Partial<TopicCluster> = {}): TopicCluster {
  return {
    id, primaryItem, title: primaryItem.title, relatedItems: [], sourceIds: [primaryItem.source],
    category: "development", keywords: [], velocityScore: 72, heatIndex: 80,
    trendStatus: "rising", sparkline: Array(9).fill(10),
    gapType: null, gapScore: 0, gapReason: "", ...fields,
  };
}

const first = item("postgres", "hackernews", "PostgreSQL PostgreSQL performance");
const second = item("query-plan", "v2ex", "PostgreSQL tuning");
const shared = cluster("databases", first, { relatedItems: [second], sourceIds: ["hackernews", "v2ex"] });
const other = cluster("robots", item("robots", "devto", "Robotics industry"), { category: "business", velocityScore: 80 });

describe("heatmap and surging keywords", () => {
  it("compares category attention across regions without giving reposts a second share of heat", () => {
    const repost = item("repost", "v2ex", second.title);
    const clusters = [{ ...shared, relatedItems: [second, repost] }, other];
    const { heatmapData } = buildReports(clusters, now);
    expect(heatmapData).toContainEqual({
      category: "development", overseasHeat: 33.3, cnHeat: 100, tempDiff: -66.7, overseasItemCount: 1, cnItemCount: 2,
    });
    expect(heatmapData).toContainEqual({
      category: "business", overseasHeat: 66.7, cnHeat: 0, tempDiff: 66.7, overseasItemCount: 1, cnItemCount: 0,
    });
  });

  it("leaves an unobserved region and its temperature difference unknown", () => {
    const overseas = buildReports([other], now).heatmapData;
    expect(overseas).toEqual([{
      category: "business", overseasHeat: 100, cnHeat: null, tempDiff: null, overseasItemCount: 1, cnItemCount: 0,
    }]);
    const domestic = buildReports([cluster("domestic", second)], now).heatmapData;
    expect(domestic[0]).toMatchObject({ overseasHeat: null, cnHeat: 100, tempDiff: null });
  });

  it("counts distinct headlines per term and averages velocity over their occurrences", () => {
    const third = cluster("postgres-tools", item("postgres-tools", "reddit", "PostgreSQL monitoring"), { velocityScore: 42 });
    const { surgingKeywords } = buildReports([shared, third, other], now);
    expect(surgingKeywords).toEqual([expect.objectContaining({
      term: expect.stringMatching(/postgres/i), frequency: 3, averageVelocity: 62, category: "development",
      sourceIds: ["hackernews", "reddit", "v2ex"],
    })]);
  });

  it("excludes single-platform and exclusively cooling terms", () => {
    const { surgingKeywords } = buildReports([{ ...shared, trendStatus: "cooling" }, other], now);
    expect(surgingKeywords).toEqual([]);
  });
});

describe("daily digest", () => {
  const categories: GapType[] = ["tutorial", "alternative", "pain_point", "deep_dive"];
  const gaps = categories.map((gapType, index) => cluster(gapType, item(gapType, "devto", `[topic] ${gapType}`), {
    gapType, gapScore: 90 - index, velocityScore: 70 + index, gapReason: `分析 ${gapType} 的用户需求`,
  }));

  it("dates in Shanghai, ranks velocity and exports one linked Markdown section per gap class", () => {
    const { dailyDigest } = buildReports([...gaps, { ...shared, gapType: "tutorial", gapScore: 20 }], now);
    expect(dailyDigest.date).toBe("2026-11-28");
    expect(dailyDigest.topTrend?.id).toBe("deep_dive");
    for (const gapType of categories) {
      expect(dailyDigest.topGaps[gapType].map(topic => topic.id)).toEqual([gapType]);
      expect(dailyDigest.markdown).toContain(`<https://example.org/${gapType}>`);
    }
    for (const section of ["今日头号趋势", "求教程", "求平替对比", "痛点吐槽", "深度科普"]) {
      expect(dailyDigest.markdown).toContain(`## ${section}`);
    }
    expect(dailyDigest.markdown).toContain("\\[topic\\]");
    expect(dailyDigest.markdown).toContain("分析 tutorial 的用户需求");
  });

  it("exports empty days and renders unsafe source URLs as plain titles", () => {
    const { dailyDigest, heatmapData, surgingKeywords } = buildReports([], now);
    expect(dailyDigest.topTrend).toBeNull();
    expect(dailyDigest.markdown).toContain("当日尚未观测到可用话题");
    expect(heatmapData).toEqual([]);
    expect(surgingKeywords).toEqual([]);
    const invalid = { ...shared, primaryItem: { ...first, url: "javascript:alert(1)" } };
    expect(buildReports([invalid], now).dailyDigest.markdown).not.toContain("javascript:");
  });

  it("archives same-day peaks and distinct top gaps, with Markdown matching the merged result", () => {
    const earlier = buildReports(gaps, now).dailyDigest;
    const later = buildReports([
      { ...gaps[0], gapScore: 80 },
      { ...shared, gapType: "tutorial", gapScore: 91, velocityScore: 98, gapReason: "数据库查询教程" },
    ], now + 900_000).dailyDigest;
    const merged = mergeDailyDigests(earlier, later);
    expect(merged.topTrend?.id).toBe("databases");
    expect(merged.topGaps.tutorial.map(topic => [topic.id, topic.gapScore])).toEqual([["databases", 91], ["tutorial", 90]]);
    expect(merged.topGaps.deep_dive).toEqual(earlier.topGaps.deep_dive);
    expect(merged.markdown).toContain("数据库查询教程");
    expect(mergeDailyDigests(merged, later)).toEqual(merged);
    expect(mergeDailyDigests(merged, { ...later, date: "2026-11-29" }).topGaps.deep_dive).toEqual([]);
  });
});
