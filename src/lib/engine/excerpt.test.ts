import { describe, expect, it } from "vitest";
import { sources } from "../../config/sources";
import type { SourceId, SourceItem, TopicCluster } from "../types";
import { isPlaceholderExcerpt, isSubstantiveExcerpt, selectSourceExcerpt, topicExcerpt } from "./excerpt";

function item(source: SourceId, overrides: Partial<SourceItem> = {}): SourceItem {
  return {
    id: source, source, region: sources[source].region, title: "异地副本的自动核验",
    description: "", url: `https://example.com/${source}`, publishedAt: null, points: 0, comments: 0, tags: [], ...overrides,
  };
}

function cluster(primaryItem: SourceItem, relatedItems: SourceItem[] = [], extras: Partial<TopicCluster> = {}): TopicCluster {
  return {
    id: "backup", title: primaryItem.title, primaryItem, relatedItems,
    sourceIds: [...new Set([primaryItem, ...relatedItems].map(item => item.source))],
    category: "development", keywords: [], velocityScore: 20, heatIndex: 12,
    trendStatus: "steady", sparkline: [], gapType: null, gapScore: 0, gapReason: "", ...extras,
  };
}

describe("excerpt placeholders", () => {
  it.each([
    "", " \t……", "\ufeff\u200b —", "摘要", "暂无内容摘要", "暂无正文", "Read more.",
    "Read the full article!", "Read more at https://example.com/article", "查看原文 https://example.com/article",
    "百度实时热搜第 ２ 位，点击查看相关讨论与资讯。", "抖音热榜第七名！", "抖音实时热榜第 7 位，点击查看相关视频与讨论。",
    "收录于 百度热搜实时榜，点击查看相关讨论与资讯。", "收录于抖音实时热榜，点击查看相关视频与讨论。",
    "来自 m.example.org，收录于 IT之家。", "来自 blog.example，收录于 Dev.to。", "来自 docs.example.org，主题涉及 .NET、Rust。",
    "https://example.com/article?id=2#note", "<https://example.com/article>", "//example.com/post",
    "www.example.org", "lobste.rs", "[点击阅读](https://example.org/article)",
  ])("drops %s", description => {
    expect(isPlaceholderExcerpt(description)).toBe(true);
  });

  it.each([
    ["星河发布备份工具？！", "星河 发布备份工具。"],
    ["Ｒｕｓｔ　１．９０简介", "Rust 1.90 简介"],
    ["Ａ new backup tool!", "a new backup tool"],
  ])("drops the duplicate %s", (description, title) => {
    expect(isPlaceholderExcerpt(description, title)).toBe(true);
  });

  it.each([
    ["百度实时热搜第 2 位背后的榜单机制有哪些？", ""],
    ["来自 blog.example，收录于 Dev.to。文章记录了恢复时的 2 次失败。", ""],
    ["来自 blog.example，收录于 Hacker News. Firmware crashes on resume.", ""],
    ["原文见 https://example.org/archive，其中有 16 轮压测记录。", ""],
    ["Postgres 17 adds incremental backup. https://example.org/backup", ""],
    ["备份工具支持跨区核验。", "备份工具"],
    ["Swift now interoperates with C++ and Rust.", "Swift now interoperates with C# and Rust."],
  ])("keeps real source descriptions: %s", (description, title) => {
    expect(isPlaceholderExcerpt(description, title)).toBe(false);
  });
});

describe("source excerpt selection", () => {
  it("keeps the lead's factual summary and typography", () => {
    const lead = item("baidu", { description: "  备份可校验，\n保留云端快照。 " });
    const support = item("devto", { description: "Retains a full snapshot for faster recovery." });
    expect(topicExcerpt(cluster(lead, [support]))).toEqual({ kind: "source", source: "baidu", text: "备份可校验， 保留云端快照。" });
  });

  it("uses the first substantive discussion and preserves all original objects", () => {
    const lead = item("baidu", { description: "百度实时热搜第 2 位，点击查看相关讨论与资讯。" });
    const duplicate = item("douyin", { description: "异地副本的自动核验！" });
    const thin = item("reddit", { description: "Wow, cool!" });
    const rss = item("arstechnica", { description: "Independent readers can reproduce the result from two restored snapshots. Discussion | Link" });
    const after = item("ithome", { description: "另有一套等价测试覆盖离线副本。" });
    const topic = cluster(lead, [duplicate, thin, rss, after]);
    const expected = { kind: "source", text: "Independent readers can reproduce the result from two restored snapshots.", source: "arstechnica" };
    expect(selectSourceExcerpt(topic)).toEqual(expected);
    expect(topicExcerpt(topic)).toEqual(expected);
    expect(topic.primaryItem).toBe(lead);
    expect(topic.relatedItems).toEqual([duplicate, thin, rss, after]);
    expect(rss.description).toContain("Discussion | Link");
  });

  it("does not treat an RSS navigation footer with no prose as a source excerpt", () => {
    const onlyFooter = item("producthunt", { description: "Discussion | Link" });
    expect(topicExcerpt(cluster(onlyFooter))).toMatchObject({ kind: "highlight" });
  });

  it("does not treat a duplicate of the display title as a related summary", () => {
    const lead = item("baidu");
    const related = item("ithome", { title: "新版本带来核验工具", description: lead.title });
    expect(selectSourceExcerpt(cluster(lead, [related]))).toBeUndefined();
  });

  it("recognizes compact substantive descriptions in Chinese, English and mixed text", () => {
    expect(isSubstantiveExcerpt("支持增量备份")).toBe(true);
    expect(isSubstantiveExcerpt("Added OAuth support.")).toBe(true);
    expect(isSubstantiveExcerpt("支持 OAuth 登录")).toBe(true);
    expect(isSubstantiveExcerpt("仅有描述")).toBe(false);
    expect(isSubstantiveExcerpt("测试覆盖 Claude 登录。")).toBe(true);
    expect(isSubstantiveExcerpt("Cool! https://example.com")).toBe(false);
  });
});

describe("structured highlights", () => {
  it("uses observed interactions and the actual gap instead of inferring comment content", () => {
    const lead = item("hackernews", { points: 320, comments: 95 });
    const excerpt = topicExcerpt(cluster(lead, [], { velocityScore: 86, gapType: "tutorial", gapScore: 84 }));
    expect(excerpt).toMatchObject({ kind: "highlight" });
    expect(excerpt?.text).toContain("320 赞、95 条评论");
    expect(excerpt?.text).toContain("该话题当前仅收录海外信源");
    expect(excerpt?.text).toContain("「求教程」信号较强，适合整理复现步骤与常见问题");
    expect(excerpt?.text).not.toMatch(/评论区聚焦|中文圈尚未|点击查看/u);
  });

  it("counts unique platforms and communicates both regional and single-region coverage", () => {
    const a = item("hackernews", { id: "a", points: 21 });
    const duplicateSource = item("hackernews", { id: "b", points: 2 });
    const b = item("ithome");
    expect(topicExcerpt(cluster(a, [duplicateSource, b]))?.text).toContain("海内外共 2 个平台收录");
    expect(topicExcerpt(cluster(a, [item("lobsters")]))?.text).toContain("2 个海外平台收录");
    expect(topicExcerpt(cluster(b, [], { velocityScore: 75 }))?.text).toContain("该话题当前仅收录中文信源");
  });

  it("uses rank and native popularity without inventing votes on a single-source trend board", () => {
    const lead = item("baidu", { feedRank: 2, heatValue: 1_032_000 });
    const excerpt = topicExcerpt(cluster(lead));
    expect(excerpt).toEqual({ kind: "highlight", text: "百度热搜列第 2 位，记录 百度热搜热度 103.2 万。" });
    expect(excerpt?.text).not.toMatch(/点击查看|点赞|条评论/u);
  });

  it("does not attach gap or information-gap advice to low-signal content", () => {
    const lead = item("hackernews", { points: 320, comments: 95 });
    const topic = cluster(lead, [], { lowSignal: true, lowSignalReason: "clickbait", velocityScore: 90, gapType: "tutorial", gapScore: 90 });
    expect(topicExcerpt(topic)?.text).toBe("Hacker News收录，记录 320 赞、95 条评论。");
  });

  it("leaves absent metrics, low gap scores and invalid trend ranks out", () => {
    const excerpt = topicExcerpt(cluster(item("zhihu", { feedRank: -5 }), [], { gapType: "tutorial", gapScore: 54 }));
    expect(excerpt?.text).toBe("知乎热榜收录，暂无可用摘录。");
    expect(excerpt?.text).not.toMatch(/第 -5 位|0 赞|0 条评论|信号较强/u);
  });

  it("leaves existing archives without source material untouched", () => {
    expect(topicExcerpt({
      archived: true, id: "archived", title: "A backup FAQ", sourceIds: ["devto"], velocityScore: 82,
      heatIndex: 30, gapType: "tutorial", gapScore: 71, gapReason: "", url: "https://example.com/backup", date: "2026-11-30",
    })).toBeUndefined();
  });
});
