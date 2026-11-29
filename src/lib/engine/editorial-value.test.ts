import { describe, expect, it } from "vitest";
import { sources } from "../../config/sources";
import { gapLabels, type ArchivedTopic, type IdeaTopic } from "../client/model";
import type { GapType, LowSignalReason, SourceId, SourceItem, TopicCluster } from "../types";
import { editorialRating, editorialRatingLabels, evaluateEditorialValue, type EditorialDimension } from "./editorial-value";
import { clusterTopics } from "./topics";

function item(source: SourceId, counts: Partial<SourceItem> = {}): SourceItem {
  return {
    id: source, source, region: sources[source].region, title: "Measuring memory usage",
    description: "", url: "https://example.com/topic", publishedAt: null,
    points: 0, comments: 0, tags: [], ...counts,
  };
}

function topic(overrides: Partial<TopicCluster> = {}): TopicCluster {
  return {
    id: "topic", title: "Measuring memory usage", primaryItem: item("hackernews"), relatedItems: [],
    sourceIds: ["hackernews"], category: "development", keywords: [], velocityScore: 80, heatIndex: 78,
    trendStatus: "rising", sparkline: [], gapType: "tutorial", gapScore: 80, gapReason: "",
    ...overrides,
  };
}

function scoreDimension(entry: IdeaTopic, key: EditorialDimension["key"]) {
  const result = evaluateEditorialValue(entry).dimensions.find(dimension => dimension.key === key);
  if (!result) throw new Error(`Missing ${key} score`);
  return result;
}

const semanticResonance: TopicCluster["resonance"] = {
  entity: "Claude Code", sourceGroups: [["hackernews", "v2ex"]], kind: "semantic",
};

describe("editorial value", () => {
  it("explains four bounded dimensions whose maximum adds up to 100", () => {
    const result = evaluateEditorialValue(topic({
      primaryItem: item("hackernews", { points: 1000, comments: 300 }),
      relatedItems: [item("v2ex"), item("lobsters")], sourceIds: ["hackernews", "v2ex", "lobsters"],
      resonance: semanticResonance, velocityScore: 100, gapScore: 100,
    }));
    expect(result).toMatchObject({ score: 100, rating: "high", penalty: 0, capped: false });
    expect(result.dimensions.map(({ label, score, max }) => [label, score, max])).toEqual([
      ["传播流速", 30, 30], ["内容缺口", 35, 35], ["跨平台与信息差", 20, 20], ["信号质量", 15, 15],
    ]);
    expect(result.dimensions.map(value => value.reason)).toEqual([
      expect.stringContaining("1,000 赞、300 评论"), expect.stringContaining("求教程"),
      expect.stringContaining("语义共振 +4"), expect.stringContaining("Hacker News"),
    ]);
  });

  it.each([
    [0, "watch", "观察参考"], [57, "watch", "观察参考"], [58, "medium", "值得跟进"],
    [77, "medium", "值得跟进"], [78, "high", "高优先"], [100, "high", "高优先"],
  ] as const)("rates %i as %s", (score, rating, label) => {
    expect(editorialRating(score)).toBe(rating);
    expect(editorialRatingLabels[rating]).toBe(label);
  });

  it("counts actual interactions and distinguishes unavailable RSS metrics from reported zeros", () => {
    const rss = topic({ primaryItem: item("arstechnica"), sourceIds: ["arstechnica"] });
    const board = topic({ primaryItem: item("douyin", { heatValue: 12_000_000 }), sourceIds: ["douyin"] });
    const comments = topic({ primaryItem: item("hackernews", { comments: 499 }) });
    expect(scoreDimension(rss, "momentum")).toMatchObject({ score: 20, reason: expect.stringContaining("未提供可比互动量") });
    expect(scoreDimension(board, "momentum").score).toBe(20);
    expect(scoreDimension(topic(), "momentum")).toMatchObject({ score: 20, reason: expect.stringContaining("0 赞、0 评论") });
    expect(scoreDimension(comments, "momentum")).toMatchObject({ score: 25, reason: expect.stringContaining("互动折算 +5") });
  });

  it.each<GapType>(["tutorial", "alternative", "pain_point", "deep_dive"])("explains the %s content angle", gapType => {
    const withType = scoreDimension(topic({ gapType }), "gap");
    const withoutType = scoreDimension(topic({ gapType: null }), "gap");
    expect(withType.reason).toContain(gapLabels[gapType]);
    expect(withType.score - withoutType.score).toBe(5);
    expect(withoutType.reason).toContain("暂无明确缺口类型");
  });

  it.each([
    [["hackernews", "hackernews"], 44, 54, 0, "覆盖 1 个平台"],
    [["hackernews"], 45, 0, 5, "海外→国内信息差"],
    [["zhihu"], 0, 55, 5, "国内→海外信息差"],
    [["hackernews", "lobsters"], 0, 0, 9, "海外→国内信息差"],
    [["hackernews", "v2ex"], 0, 0, 12, "海内外共振"],
  ] satisfies [SourceId[], number, number, number, string][])("awards reach for %j at velocity %i and gap %i", (sourceIds, velocityScore, gapScore, score, signal) => {
    expect(scoreDimension(topic({ sourceIds, velocityScore, gapScore }), "reach")).toMatchObject({
      score, reason: expect.stringContaining(signal),
    });
  });

  it("awards a distinct semantic bonus alongside cross-region reach", () => {
    const base = topic({ sourceIds: ["hackernews", "v2ex"] });
    const semantic = scoreDimension({ ...base, resonance: semanticResonance }, "reach");
    expect(scoreDimension(base, "reach").score).toBe(12);
    expect(semantic.score).toBe(16);
    expect(semantic.reason).toContain("覆盖 2 个平台 +4");
    expect(semantic.reason).toContain("语义共振 +4");
    expect(scoreDimension(topic({ resonance: semanticResonance }), "reach").reason).not.toContain("语义共振");
  });

  it("does not reward cross-region reach for the unrelated Gemini stories in the live sample", () => {
    const posts = [
      item("v2ex", { url: "https://example.com/gemini-pricing", comments: 280,
        title: "我感觉免费的 Gemini 蛮好用的么，为什么大家还要买收费版" }),
      item("hackernews", { url: "https://example.com/neon-behavior", comments: 160,
        title: "Ask HN: Has anyone noticed Gemini Neon being overly enthusiastic?" }),
    ];
    const clusters = clusterTopics(posts, Date.UTC(2026, 10, 29));
    expect(clusters).toHaveLength(2);
    for (const cluster of clusters) {
      expect(scoreDimension(cluster, "reach").reason).not.toContain("海内外共振");
    }
  });

  it("provides a bounded bonus for evidence from specialist sources", () => {
    const broaderSources = topic({ sourceIds: ["baidu", "douyin"] });
    const specialist = topic({ sourceIds: ["baidu", "v2ex", "hackernews"] });
    expect(scoreDimension(broaderSources, "quality")).toMatchObject({ score: 8, reason: expect.stringContaining("基础质量分") });
    expect(scoreDimension(specialist, "quality")).toMatchObject({ score: 15, reason: expect.stringContaining("V2EX") });
  });

  it("deducts 25 points and restricts even a viral topic with high gap scores to watch when it is low-signal", () => {
    const candidate = topic({
      primaryItem: item("hackernews", { points: 2000, comments: 500 }),
      sourceIds: ["hackernews", "v2ex", "lobsters"], velocityScore: 100, gapScore: 100, resonance: semanticResonance,
    });
    const noise: TopicCluster = { ...candidate, lowSignal: true };
    const result = evaluateEditorialValue(noise);
    expect(evaluateEditorialValue(candidate).rating).toBe("high");
    expect(result).toMatchObject({ rating: "watch", penalty: 25 });
    expect(result.score).toBeLessThan(58);
    expect(scoreDimension(noise, "quality").score).toBe(0);
    expect(scoreDimension(noise, "quality").reason).toContain("历史记录标记为低质");
    expect(scoreDimension(noise, "reach").reason).not.toContain("海内外共振");
    expect(evaluateEditorialValue(topic({ lowSignal: true, velocityScore: 0, gapScore: 0, gapType: null })).score).toBe(0);
  });

  it.each([
    ["gossip", "娱乐八卦", "明星恋情曝光，狗仔晒红毯生图"],
    ["giveaway", "抽奖营销", "转发抽奖，抽一台新手机"],
    ["clickbait", "标题党", "震惊！99%的人都不知道"],
    ["promo", "广告引流", "扫码进群领资料"],
    ["fluff", "灌水闲聊", "每日打卡，来留个脚印"],
  ] satisfies [LowSignalReason, string, string][])("explains the stored or derived %s category", (reason, label, title) => {
    const base = topic({ title, primaryItem: item("hackernews", { title }), velocityScore: 100, gapScore: 100 });
    for (const entry of [base, { ...base, lowSignal: true as const }, { ...base, lowSignal: true as const, lowSignalReason: reason }]) {
      const result = evaluateEditorialValue(entry);
      expect(result).toMatchObject({ rating: "watch", penalty: 25 });
      expect(result.score).toBeLessThan(58);
      expect(scoreDimension(entry, "quality")).toMatchObject({
        score: 0, reason: `命中「${label}」低质规则，信号质量分归零，评级最高为「观察参考」。`,
      });
    }
  });

  it.each(["震惊！Rust 异步内存泄漏排查实录", "AI 提示词工程免费教程"])("retains quality credit for %s", title => {
    const entry = topic({ title, primaryItem: item("hackernews", { title }) });
    expect(evaluateEditorialValue(entry).penalty).toBe(0);
    expect(scoreDimension(entry, "quality").score).toBe(15);
  });

  it("degrades gracefully for an archived headline with no recorded interactions", () => {
    const stored: ArchivedTopic = {
      archived: true, id: "archived", title: "Measuring memory usage", sourceIds: ["hackernews"],
      velocityScore: 80, heatIndex: 78, gapScore: 80, gapReason: "", gapType: "tutorial",
      url: "https://example.com/topic", date: "2026-11-30",
    };
    expect(evaluateEditorialValue(stored)).toMatchObject({ score: 69, rating: "medium" });
    expect(scoreDimension(stored, "momentum").reason).toContain("归档未收录互动量");
    expect(evaluateEditorialValue({ ...stored, title: "转发抽奖，抽一台新手机" })).toMatchObject({ rating: "watch", penalty: 25 });
  });

  it("returns finite integer scores if a saved snapshot contains out-of-range values", () => {
    const result = evaluateEditorialValue(topic({ velocityScore: 105.6, gapScore: Number.NaN }));
    expect(result.score).toBe(50);
    expect(result.dimensions.every(value => Number.isInteger(value.score) && value.score <= value.max)).toBe(true);
  });
});
