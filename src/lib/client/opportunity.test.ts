import { describe, expect, it } from "vitest";
import type { TopicCluster } from "../types";
import { filterFeaturedTopics, nextFeaturedFilter, type FeaturedFilter } from "./filters";
import { insightSlices } from "./insights";
import { opportunityPoints } from "./opportunity";

function topic(id: string, velocityScore: number, gapScore: number): TopicCluster {
  return {
    id, velocityScore, gapScore, title: id, sourceIds: ["v2ex"],
    primaryItem: { id, source: "v2ex", title: id, region: "cn", url: "https://v2ex.com/t/1",
      publishedAt: null, description: "", points: 0, comments: 0, tags: [] },
    relatedItems: [], category: "general", gapType: null, heatIndex: 0,
    gapReason: "", keywords: [], trendStatus: "steady", sparkline: [],
  };
}

describe("opportunity scatter data", () => {
  it("keeps exact domain edges and includes both golden thresholds", () => {
    const input = [topic("origin", 0, 0), topic("edge", 100, 100),
      topic("threshold", 50, 55), topic("left", 49, 55), topic("below", 50, 54)];
    expect(opportunityPoints(input).map(({ x, y, golden }) => [x, y, golden])).toEqual([
      [0, 0, false], [100, 100, true], [50, 55, true], [49, 55, false], [50, 54, false],
    ]);
  });

  it("retains a separate detail target at coincident coordinates", () => {
    const first = topic("first", 50, 75);
    const second = topic("second", 50, 75);
    const points = opportunityPoints([first, second]);
    expect(points.map(point => point.topic)).toEqual([first, second]);
    expect(points[0].topic).toBe(first);
    expect(points[1].topic).toBe(second);
    expect(points.map(({ x, y }) => [x, y])).toEqual([[50, 75], [50, 75]]);
  });

  it("excludes invalid measurements and preserves measured zero", () => {
    const valid = topic("zero-gap", 64, 0);
    const input = [topic("nan", NaN, 20), topic("negative", 50, -1),
      topic("infinite", Infinity, 25), topic("outside", 101, 90), valid];
    expect(opportunityPoints(input).map(point => point.topic)).toEqual([valid]);
    expect(opportunityPoints([])).toEqual([]);
  });

  it("switches from resonance to golden and back to all while keeping the heatmap selection", () => {
    const golden = topic("golden", 50, 55);
    const resonant: TopicCluster = { ...topic("resonant", 49, 55), sourceIds: ["v2ex", "devto"] };
    const otherCategory = { ...golden, id: "ai", category: "ai" };
    const topics = [golden, resonant, otherCategory];
    const chartSelection = { category: golden.category, keyword: "", gap: null };
    const results = (filter: FeaturedFilter | null) => insightSlices(filterFeaturedTopics(topics, filter), chartSelection).shown;

    const before = nextFeaturedFilter(null, "resonance");
    expect(results(before)).toEqual([resonant]);
    const firstClick = nextFeaturedFilter(before, "golden");
    expect(firstClick).toBe("golden");
    expect(results(firstClick)).toEqual([golden]);
    const secondClick = nextFeaturedFilter(firstClick, "golden");
    expect(secondClick).toBeNull();
    expect(results(secondClick)).toEqual([golden, resonant]);
  });
});
