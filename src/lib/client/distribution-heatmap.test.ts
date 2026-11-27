import { describe, expect, it } from "vitest";
import { gapDistribution } from "./gap-distribution";
import { heatmapCells, heatmapReading } from "./heatmap";
import { digestMarkdown, type DailyDigest, type HeatmapRow } from "../engine/reports";

describe("gap distribution", () => {
  it("counts classified topics only, preserving the four legend positions", () => {
    const chart = gapDistribution(["alternative", null, "tutorial", "alternative", "pain_point", null]);
    expect(chart.total).toBe(4);
    expect(chart.segments).toEqual([
      { type: "tutorial", count: 1, share: 0.25, start: 0 },
      { type: "alternative", count: 2, share: 0.5, start: 0.25 },
      { type: "pain_point", count: 1, share: 0.25, start: 0.75 },
      { type: "deep_dive", count: 0, share: 0, start: 1 },
    ]);
  });

  it("draws a complete stack using unrounded shares", () => {
    const { segments } = gapDistribution(["tutorial", "alternative", "deep_dive"]);
    expect(segments[0].share).toBeCloseTo(1 / 3);
    const last = segments.at(-1)!;
    expect(last.start + last.share).toBeCloseTo(1);
  });

  it("retains a defined empty geometry with no classifications", () => {
    const chart = gapDistribution([null, null]);
    expect(chart.total).toBe(0);
    expect(chart.segments.every(({ start, share, count }) => start === 0 && share === 0 && count === 0)).toBe(true);
  });
});

describe("heatmap display data", () => {
  const row: HeatmapRow = {
    category: "ai", overseasHeat: 43.1, cnHeat: 20, tempDiff: 23.1, overseasItemCount: 3, cnItemCount: 2,
  };
  it("encodes both signs with a common magnitude scale and explicit numeric units", () => {
    const warm = heatmapCells(row);
    const cool = heatmapCells({ ...row, overseasHeat: 20, cnHeat: 43.1, tempDiff: -23.1 });
    expect(warm.overseas.text).toBe("43.1%");
    expect(warm.cn.text).toBe("20%");
    expect(warm.difference).toMatchObject({ text: "+23.1", tone: "warm" });
    expect(cool.difference).toMatchObject({ text: "-23.1", tone: "cool", tint: warm.difference.tint });
    expect(heatmapCells({ ...row, tempDiff: 0 }).difference).toMatchObject({ text: "0", tint: 0 });
  });

  it("keeps unknown comparisons distinct from measured zero heat", () => {
    const cells = heatmapCells({ ...row, overseasHeat: 0, cnHeat: null, tempDiff: null, cnItemCount: 0 });
    expect(cells.overseas).toMatchObject({ text: "0%", tint: 0 });
    expect(cells.cn).toMatchObject({ text: "—", tint: 0 });
    expect(cells.difference).toMatchObject({ text: "—", tint: 0 });
  });

  it("describes the hotter region with the absolute difference in percentage points", () => {
    expect(heatmapReading(row)).toContain("海外热度占比高出中文社区 23.1 个百分点");
    expect(heatmapReading({ ...row, overseasHeat: 20, cnHeat: 43.1, tempDiff: -23.1 }))
      .toContain("中文热度占比高出海外社区 23.1 个百分点");
  });

  it("distinguishes equal shares from missing regional observations", () => {
    expect(heatmapReading({ ...row, cnHeat: 43.1, tempDiff: 0 })).toContain("热度占比持平");
    expect(heatmapReading({ ...row, cnHeat: null, tempDiff: null })).toContain("中文社区暂无数据");
    expect(heatmapReading({ ...row, overseasHeat: null, tempDiff: null })).toContain("海外社区暂无数据");
  });
});

it("exports the displayed daily leader and selected archive gap group", () => {
  const topic = { id: "a", title: "Day leader", url: "https://example.org/day",
    sourceIds: [], velocityScore: 80, heatIndex: 60, gapScore: 70, gapReason: "场景拆解" };
  const groups: DailyDigest["topGaps"] = {
    tutorial: [{ ...topic, title: "Selected tutorial" }], alternative: [], pain_point: [],
    deep_dive: [{ ...topic, title: "Other archived topic" }],
  };
  const markdown = digestMarkdown("2026-11-27", topic, groups, ["tutorial"]);
  expect(markdown).toContain("Day leader");
  expect(markdown).toContain("Selected tutorial");
  expect(markdown).not.toContain("Other archived topic");
  expect(markdown).not.toContain("## 深度科普");
});
