import { XMLParser, XMLValidator } from "fast-xml-parser";
import { describe, expect, it } from "vitest";
import { contentOutline } from "../client/outline";
import { parseFeed } from "../fetchers/rss";
import { parseRssFilters } from "../rss-subscription";
import type { TopicCluster } from "../types";
import { renderRssFeed } from "./rss-feed";

const base = "https://radar.example/api/rss";
const fetchedAt = "2026-11-27T15:04:05.123Z";
const publishedAt = "2026-11-26T20:01:02+08:00";
function topic(id: string, changes: Partial<TopicCluster> = {}): TopicCluster {
  const title = `Topic ${id}`;
  return {
    id, title, sourceIds: ["v2ex"], primaryItem: {
      id, title, source: "v2ex", region: "cn", url: "https://v2ex.example/t/1?a=1&b=2",
      description: "", publishedAt, points: 0, comments: 10, tags: [],
    },
    relatedItems: [], category: "development", keywords: [], sparkline: [], trendStatus: "steady",
    heatIndex: 22, velocityScore: 50, gapScore: 60, gapType: "tutorial", gapReason: "补充可复现的操作步骤。",
    ...changes,
  };
}

describe("RSS 2.0 output", () => {
  it("provides required channel metadata, a canonical self link and a valid empty feed", () => {
    const xml = renderRssFeed({ fetchedAt, topics: [] }, base + "?mode=gaps");
    expect(XMLValidator.validate(xml)).toBe(true);
    const { rss } = new XMLParser({ ignoreAttributes: false }).parse(xml);
    expect(rss["@_version"]).toBe("2.0");
    expect(rss.channel).toMatchObject({
      title: expect.stringContaining("TrendGap Radar"), link: "https://radar.example/",
      description: expect.stringContaining("黄金选题"), ttl: 15, language: "zh-CN",
      lastBuildDate: "Fri, 27 Nov 2026 15:04:05 GMT",
      "atom:link": { "@_href": base, "@_rel": "self" },
    });
    expect(parseFeed(xml, base)).toEqual([]);
  });

  it("selects the union of high-scoring gaps and inclusive golden opportunities by default", () => {
    const topics = [
      topic("ordinary", { gapType: null, gapScore: 0, velocityScore: 100 }),
      topic("below-gap", { gapScore: 54 }), topic("below-velocity", { gapScore: 59, velocityScore: 49 }),
      topic("golden", { gapScore: 55 }), topic("high", { gapScore: 60, velocityScore: 12 }),
      topic("both", { gapScore: 80 }),
    ];
    const snapshot = { topics, fetchedAt };
    const xml = renderRssFeed(snapshot, base);
    expect(xml).toBe(renderRssFeed(snapshot, base, "gaps"));
    expect(parseFeed(xml, base).map(item => item.id)).toEqual(["trendgap:both", "trendgap:high", "trendgap:golden"]);
  });

  it("keeps the top 30 usable items by velocity, heat and ID in all mode without reordering the snapshot", () => {
    const topics = Array.from({ length: 33 }, (_, index) => topic(String(index).padStart(2, "0"),
      { gapType: null, gapScore: 0, velocityScore: index, heatIndex: 10 }));
    topics.push(topic("tie-b", { velocityScore: 32, heatIndex: 11 }),
      topic("tie-a", { velocityScore: 32, heatIndex: 11 }));
    const broken = topic("broken-link", { velocityScore: 100 });
    broken.primaryItem.url = "data:text/html,unexpected";
    const snapshot = { fetchedAt, topics: [broken, ...topics] };
    const xml = renderRssFeed(snapshot, base, "all");
    const items = parseFeed(xml, base);
    expect(xml).toContain(`href="${base}?mode=all"`);
    expect(items).toHaveLength(30);
    expect(items.slice(0, 4).map(item => item.id)).toEqual(["trendgap:tie-a", "trendgap:tie-b", "trendgap:32", "trendgap:31"]);
    expect(items.at(-1)?.id).toBe("trendgap:05");
    expect(snapshot.topics[0]).toBe(broken);
    expect(items[2].tags).toEqual(["development"]);
  });

  it("does not drop qualifying gaps when more than 30 are available", () => {
    const topics = Array.from({ length: 35 }, (_, i) => topic(String(i)));
    expect(parseFeed(renderRssFeed({ topics, fetchedAt }, base), base)).toHaveLength(35);
  });

  it("intersects mode, gap type, region and keyword across a cluster's discussions", () => {
    const match = topic("match", { title: "Claude pricing", gapType: "pain_point", sourceIds: ["v2ex", "devto"] });
    match.relatedItems = [{ ...match.primaryItem, source: "devto", region: "overseas" }];
    const snapshot = { fetchedAt, topics: [
      match, { ...match, id: "wrong-gap", gapType: "deep_dive" as const },
      { ...match, id: "wrong-word", title: "Storage pricing" },
      { ...match, id: "cn-only", relatedItems: [], sourceIds: ["v2ex" as const] },
      { ...match, id: "low", gapScore: 34 },
    ] };
    const filters = { gap: "pain_point", region: "overseas", q: "claude" } as const;
    const ids = (xml: string) => parseFeed(xml, base).map(entry => entry.id);
    expect(ids(renderRssFeed(snapshot, base, filters))).toEqual(["trendgap:match"]);
    expect(ids(renderRssFeed(snapshot, base, { ...filters, region: "cn" }))).toEqual(["trendgap:cn-only", "trendgap:match"]);
    expect(ids(renderRssFeed(snapshot, base, { ...filters, mode: "all" }))).toEqual(["trendgap:low", "trendgap:match"]);
  });

  it("matches all query terms literally across titles, summaries, gap reason and keywords", () => {
    const live = topic("fields", { title: "使用Ｃｌａｕｄｅ", gapReason: "费率变化", keywords: ["工作流"] });
    live.primaryItem.title = "Python";
    live.primaryItem.description = "C++";
    live.relatedItems = [{ ...live.primaryItem, title: "SQLite", description: "R&D" }];
    const snapshot = { fetchedAt, topics: [live] };
    const q = "CLauDE  PYTHON　c++ 费率 工作流 sqlite r&d";
    expect(parseFeed(renderRssFeed(snapshot, base, { q }), base).map(entry => entry.id)).toEqual(["trendgap:fields"]);
    for (const unmatched of ["Claude Ruby", "C.+", ".*"]) {
      expect(parseFeed(renderRssFeed(snapshot, base, { q: unmatched }), base)).toEqual([]);
    }
  });

  it("selects the union of platforms including related discussions, retaining each matching cluster once", () => {
    const shared = topic("shared", { sourceIds: ["v2ex", "zhihu"], velocityScore: 65 });
    shared.relatedItems = [{ ...shared.primaryItem, source: "zhihu", url: "https://www.zhihu.com/question/1" }];
    const board = topic("board", { sourceIds: ["douyin"], title: "今日热榜", gapType: null, gapScore: 0 });
    board.primaryItem = { ...board.primaryItem, source: "douyin", url: "https://www.douyin.com/search/topic" };
    const snapshot = { fetchedAt, topics: [shared, board, topic("other")] };
    const read = (query: string) => parseFeed(renderRssFeed(snapshot, base, parseRssFilters(new URLSearchParams(query))), base)
      .map(entry => entry.id);
    expect(read("source=zhihu")).toEqual(["trendgap:shared"]);
    expect(read("source=douyin")).toEqual([]);
    expect(read("mode=all&source=douyin")).toEqual(["trendgap:board"]);
    expect(read("mode=all&source=douyin,zhihu")).toEqual(["trendgap:shared", "trendgap:board"]);
    expect(read("mode=all&source=v2ex,zhihu")).toEqual(["trendgap:shared", "trendgap:other"]);
    expect(read("source=zhihu&gap=tutorial&region=cn&q=shared")).toEqual(["trendgap:shared"]);
    expect(read("source=zhihu&gap=alternative&region=cn&q=shared")).toEqual([]);
  });

  it("escapes the channel title and canonical self URL with a platform selection and literal search", () => {
    const q = 'R&D <AI> "词"';
    const filters = parseRssFilters(new URLSearchParams({ source: "zhihu,bogus,douyin,zhihu", q }));
    const xml = renderRssFeed({ fetchedAt, topics: [] }, base, filters);
    expect(XMLValidator.validate(xml)).toBe(true);
    expect(xml).toContain("R&amp;D &lt;AI&gt; &quot;词&quot;");
    expect(xml).toContain("&amp;source=douyin%2Czhihu");
    const channel = new XMLParser({ ignoreAttributes: false }).parse(xml).rss.channel;
    expect(channel.title).toBe(`TrendGap Radar · 选题订阅 · 抖音热榜、知乎热榜 · 关键词「${q}」`);
    expect(channel["atom:link"]["@_rel"]).toBe("self");
    const self = new URL(channel["atom:link"]["@_href"]);
    expect(parseRssFilters(self.searchParams)).toEqual(filters);
    expect(parseFeed(xml, base)).toEqual([]);
  });

  it("applies the Top 30 cap to the filtered ranking, including slower matching topics", () => {
    const topics = Array.from({ length: 45 }, (_, i) => topic(String(i), { velocityScore: i,
      keywords: i < 35 ? ["指数"] : [], gapScore: 0, gapType: null }));
    const xml = renderRssFeed({ topics, fetchedAt }, base, { mode: "all", q: "指数" });
    const ids = parseFeed(xml, base).map(entry => entry.id);
    expect(ids).toHaveLength(30);
    expect(ids[0]).toBe("trendgap:34");
    expect(ids.at(-1)).toBe("trendgap:5");
  });

  it("round-trips a targeted channel title and self URL with XML and URL punctuation", () => {
    const q = `C++ R&D <chip> "' #1`;
    const live = topic("punctuation", { title: q });
    const xml = renderRssFeed({ fetchedAt, topics: [live] }, base + "?unrelated=1",
      { mode: "all", gap: "tutorial", region: "cn", q });
    expect(XMLValidator.validate(xml)).toBe(true);
    expect(xml).toContain("关键词「C++ R&amp;D &lt;chip&gt; &quot;&apos; #1」");
    expect(xml.match(/<atom:link [^>]+>/)?.[0]).toContain("&amp;");
    const { channel } = new XMLParser({ ignoreAttributes: false }).parse(xml).rss;
    expect(channel.title).toBe(`TrendGap Radar · 热点排行 · 求教程 · 中文社区 · 关键词「${q}」`);
    const self = new URL(channel["atom:link"]["@_href"]);
    expect(self.origin + self.pathname).toBe(base);
    expect(Object.fromEntries(self.searchParams)).toEqual({ mode: "all", gap: "tutorial", region: "cn", q });
    expect(parseFeed(xml, base)[0].title).toBe("【流速 50 · 缺口 60】" + q);
  });

  it("round-trips literal markup, entities, URLs, categories, the full outline and all discussion lines", () => {
    const title = `Rust <T> & "' · &amp; 💡`;
    const live = topic("abc&def", { title, sourceIds: ["v2ex", "hackernews"], category: "R&D",
      gapReason: `研究 <script>alert("x")</script> 与 &amp; 的差异。` });
    live.primaryItem.title = title;
    live.primaryItem.description = "示例 <br/>，以及 **原样**。".repeat(90);
    live.relatedItems = [{ ...live.primaryItem, id: "hackernews:42", source: "hackernews", region: "overseas",
      title: `关联 <b>文字</b> &amp; "'`, url: "https://example.org/a?x=1&amp;keep=2" }];
    const xml = renderRssFeed({ fetchedAt, topics: [live] }, base);
    expect(XMLValidator.validate(xml)).toBe(true);
    expect(xml).toContain("Rust &lt;T&gt; &amp; &quot;&apos; · &amp;amp; 💡");
    expect(xml).toContain('<guid isPermaLink="false">trendgap:abc&amp;def</guid>');
    expect(xml).toContain("<pubDate>Thu, 26 Nov 2026 12:01:02 GMT</pubDate>");
    const rawDescription = new XMLParser().parse(xml).rss.channel.item.description;
    expect(rawDescription).not.toContain("<script>");
    expect(rawDescription).toContain("&lt;script&gt;");
    expect(rawDescription).toContain('<a href="https://example.org/a?x=1&amp;amp;keep=2">');
    const [entry] = parseFeed(xml, base);
    expect(entry).toMatchObject({ id: "trendgap:abc&def", title: "【流速 50 · 缺口 60】" + title,
      tags: ["R&D", "求教程", "黄金选题"], url: live.primaryItem.url, publishedAt: "2026-11-26T12:01:02.000Z" });
    expect(entry.description).toBe([
      live.primaryItem.description, "选题切入\n" + live.gapReason,
      "建议内容大纲\n" + contentOutline(live).map((step, i) => `${i + 1}. ${step}`).join("\n"),
      `原帖\nV2EX · ${title} · ${live.primaryItem.url}`,
      `关联讨论\nHacker News · ${live.relatedItems[0].title} · ${live.relatedItems[0].url} · https://news.ycombinator.com/item?id=42`,
    ].join("\n\n"));
  });

  it("removes XML-forbidden characters and does not render unsafe related URLs as links", () => {
    const live = topic("unicode", { title: "A\u0000B\ud800C\uffffD\u000b📖" });
    live.relatedItems = [{ ...live.primaryItem, title: "相关阅读", url: "javascript:alert(1)" }];
    const xml = renderRssFeed({ fetchedAt, topics: [live] }, base);
    expect(XMLValidator.validate(xml)).toBe(true);
    expect(xml).not.toContain("javascript:");
    expect(parseFeed(xml, base)[0].title).toBe("【流速 50 · 缺口 60】ABCD📖");
  });

  it.each([null, "", "unavailable"])("uses snapshot time when article publication date is %s", value => {
    const live = topic("dated");
    live.primaryItem.publishedAt = value;
    const snapshot = { fetchedAt, topics: [live] };
    const [entry] = parseFeed(renderRssFeed(snapshot, base), base);
    expect(entry.publishedAt).toBe("2026-11-27T15:04:05.000Z");
    live.velocityScore = 82;
    expect(parseFeed(renderRssFeed(snapshot, base, "all"), base)[0].id).toBe(entry.id);
  });
});
