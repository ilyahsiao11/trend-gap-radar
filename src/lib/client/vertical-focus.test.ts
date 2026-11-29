import { describe, expect, it, vi } from "vitest";
import type { TopicTranslationLookup } from "../translation-shared";
import type { TopicCluster } from "../types";
import { matchesVerticalFocus, parseVerticalFocus, verticalFocusLabels, verticalFocuses, type VerticalFocus } from "./vertical-focus";

function topic(title = "A closer look", summary = "", category = "general"): TopicCluster {
  const id = "vertical-example";
  return { id, title, category, sourceIds: ["hackernews"], relatedItems: [], keywords: [], velocityScore: 65, heatIndex: 60,
    trendStatus: "rising", sparkline: [], gapType: null, gapScore: 0, gapReason: "",
    primaryItem: { id, title, description: summary, source: "hackernews", region: "overseas", url: "https://example.org/story",
      publishedAt: null, points: 15, comments: 2, tags: [] } };
}

describe("vertical focus preferences", () => {
  it("parses the five documented presets and recovers to all for invalid values", () => {
    expect(verticalFocuses).toEqual(["all", "ai", "dev", "biz", "tech"]);
    for (const focus of verticalFocuses) {
      expect(parseVerticalFocus(focus)).toBe(focus);
      expect(verticalFocusLabels[focus]).not.toBe("");
    }
    for (const invalid of [null, undefined, true, "AI", "technology", "__proto__", ["ai"]]) {
      expect(parseVerticalFocus(invalid)).toBe("all");
    }
  });

  it.each([
    ["ai", "ai"], ["dev", "development"], ["biz", "business"], ["tech", "technology"], ["tech", "science"],
  ] as const)("maps a %s focus to the existing %s category", (focus, category) => {
    const item = topic("Background report", "", category);
    const matches = verticalFocuses.filter(candidate => matchesVerticalFocus(item, candidate));
    expect(matches).toEqual([focus]);
  });

  it.each<readonly [VerticalFocus, string, string]>([
    ["ai", "New inference formats for ＬＬＭｓ", ""], ["ai", "运行记录", "本地大模型推理的长期测试"],
    ["dev", "Memory profiling with the Rust compiler", ""], ["dev", "项目笔记", "整理了代码库中的版本控制细节"],
    ["biz", "Wall Street reacts to the earnings report", ""], ["biz", "融资之后发生了什么", "关注营收变化"],
    ["tech", "Comparing sodium-ion cells at low temperatures", ""], ["tech", "晶圆的几种光刻流程", ""],
  ])("matches %s from the original title or summary %s", (focus, title, summary) => {
    expect(matchesVerticalFocus(topic(title, summary), focus)).toBe(true);
  });

  it.each([
    ["ai", "大模型推理的实验", undefined], ["dev", undefined, "逐步拆解开源编译器"],
    ["biz", "两种融资方案", undefined], ["tech", undefined, "低温下的固态电池样本"],
  ] as const)("matches %s from the supplied cached translation", (focus, titleZh, summaryZh) => {
    const item = topic();
    const lookup: TopicTranslationLookup = () => ({ titleZh, summaryZh });
    expect(matchesVerticalFocus(item, focus)).toBe(false);
    expect(matchesVerticalFocus(item, focus, lookup)).toBe(true);
  });

  it("leaves all topics unweighted in balanced mode and always skips low signal topics", () => {
    const lookup = vi.fn<TopicTranslationLookup>(() => ({ titleZh: "开源大模型硬件公司的财报" }));
    expect(matchesVerticalFocus(topic("A new AI evaluation", "", "ai"), "all", lookup)).toBe(false);
    const low: TopicCluster = { ...topic("Claude and GPU giveaway", "开源", "ai"), lowSignal: true };
    expect(verticalFocuses.some(focus => matchesVerticalFocus(low, focus, lookup))).toBe(false);
    expect(lookup).not.toHaveBeenCalled();
  });

  it("does not mistake incidental URL, substring and product vocabulary for a match", () => {
    const item = topic("A portrait model took a train to the bakery", "A chocolate chip recipe is at https://example.org/ai/.");
    expect(verticalFocuses.some(focus => matchesVerticalFocus(item, focus))).toBe(false);
  });
});
