import { describe, expect, it } from "vitest";
import { sources } from "../../config/sources";
import { fetchAllSources } from "./index";
import { parseRanking } from "./rankings";

const rankingSources = ["douyin", "zhihu", "bilibili", "juejin"] as const;
const video = { bvid: "BV15Q1WzRENh", title: "视频", desc: "第一行\n\n\n第二行", tname: "科技",
  stat: { like: 102_000, reply: 666 }, pubdate: 1704067200 };
const article = { content: { content_id: "7712359514976731177", title: "编程实战", brief: "摘要", ctime: 0 },
  content_counter: { like: 40, comment_count: 27 } };
const question = { target: { id: "2109643924381726663", title: "问题", url: "https://api.zhihu.com/questions/2109643924381726663",
  excerpt: "<p>摘要</p>", created: 1704067200, answer_count: 731, comment_count: 0 }, detail_text: "1163 万热度" };
const word = { word: "AI & 搜索 / #1?", hot_value: 11_166_077 };
const bodies = {
  douyin: { status_code: 0, active_time: "2024-01-01 08:00:00", word_list: [word] },
  zhihu: { data: [question] },
  bilibili: { code: 0, data: { list: [video] } },
  juejin: { err_no: 0, data: [article] },
};

describe("Chinese platform rankings", () => {
  it("starts all four public requests immediately with independent five-second signals", async () => {
    const seen = new Map<string, AbortSignal>();
    let release!: () => void;
    const barrier = new Promise<void>(resolve => { release = resolve; });
    const result = fetchAllSources(async (input, init) => {
      const source = rankingSources.find(id => sources[id].endpoints[0] === String(input));
      if (!source) return new Response(null, { status: 503 });
      seen.set(source, init!.signal!);
      await barrier;
      return Response.json(bodies[source]);
    });
    expect([...seen.keys()].sort()).toEqual([...rankingSources].sort());
    expect(new Set(seen.values()).size).toBe(4);
    release();
    const { items, sourceHealth } = await result;
    expect(items).toHaveLength(4);
    for (const source of rankingSources) {
      expect(sourceHealth).toContainEqual(expect.objectContaining({ source, itemCount: 1, status: "ok" }));
      expect(items).toContainEqual(expect.objectContaining({ source, region: "cn", feedRank: 1, url: expect.stringMatching(/^https:\/\//) }));
    }
  });

  it("keeps native Douyin popularity separate from votes and encodes the search term as one path segment", () => {
    const [item] = parseRanking("douyin", JSON.stringify(bodies.douyin));
    expect(item).toMatchObject({ title: word.word, url: "https://www.douyin.com/search/" + encodeURIComponent(word.word),
      publishedAt: "2024-01-01T00:00:00.000Z", points: 0, comments: 0, heatValue: 11_166_077 });
  });

  it("preserves the original top-25 positions when individual malformed rows are skipped", () => {
    const word_list = [null, { word: "\ud800" }, ...Array.from({ length: 35 }, (_, i) => ({ word: "词" + i }))];
    const items = parseRanking("douyin", JSON.stringify({ active_time: "unknown", word_list }));
    expect(items).toHaveLength(23);
    expect(items[0]).toMatchObject({ feedRank: 3, publishedAt: null });
    expect(items.at(-1)).toMatchObject({ title: "词22", feedRank: 25 });
  });

  it("preserves Zhihu's unquoted 64-bit question ID and uses the public web permalink", () => {
    const body = JSON.stringify(bodies.zhihu).replace('"id":"2109643924381726663"', '"id":2109643924381726663');
    expect(parseRanking("zhihu", body)[0]).toMatchObject({ id: "zhihu:2109643924381726663",
      url: "https://www.zhihu.com/question/2109643924381726663", heatValue: 11_630_000, comments: 731,
      points: 0, publishedAt: "2024-01-01T00:00:00.000Z", description: "摘要" });
  });

  it.each([
    ["2.5 万热度", 25_000], ["0.3 亿热度", 30_000_000], ["300 热度", 300], ["0 热度", 0],
    ["尚无数据", undefined], ["12 万浏览", undefined], ["-8 万热度", undefined], [null, undefined],
  ])("interprets Zhihu's native heat unit or leaves it unknown for %s", (detail_text, expected) => {
    expect(parseRanking("zhihu", JSON.stringify({ data: [{ ...question, detail_text }] }))[0].heatValue).toBe(expected);
  });

  it("falls back to the comment count when Zhihu omits answer_count and ignores externally supplied URLs", () => {
    const target = { id: 117, title: "问题", url: "javascript:alert(1)", comment_count: 13 };
    expect(parseRanking("zhihu", JSON.stringify({ data: [{ target }] }))[0]).toMatchObject({
      id: "zhihu:117", url: "https://www.zhihu.com/question/117", description: "", publishedAt: null, comments: 13,
    });
  });

  it("cleans multiline Bilibili descriptions and maps the category, likes and replies", () => {
    expect(parseRanking("bilibili", JSON.stringify(bodies.bilibili))[0]).toMatchObject({
      id: "bilibili:BV15Q1WzRENh", url: "https://www.bilibili.com/video/BV15Q1WzRENh", description: "第一行 第二行",
      points: 102_000, comments: 666, tags: ["科技"], publishedAt: "2024-01-01T00:00:00.000Z",
    });
  });

  it("treats a Bilibili dash placeholder and absent counters as missing", () => {
    const list = [{ bvid: video.bvid, title: "视频", desc: " -\n" }];
    expect(parseRanking("bilibili", JSON.stringify({ data: { list } }))[0]).toMatchObject({
      description: "", points: 0, comments: 0, publishedAt: null, tags: [],
    });
  });

  it("maps Juejin's content/counters and treats ctime zero as unknown", () => {
    const [item] = parseRanking("juejin", JSON.stringify(bodies.juejin));
    expect(item).toMatchObject({ id: "juejin:7712359514976731177", url: "https://juejin.cn/post/7712359514976731177",
      description: "摘要", points: 40, comments: 27, publishedAt: null });
  });

  it("keeps an unquoted Juejin ID lossless and uses a real publication time when provided", () => {
    const body = '{"data":[{"content":{"content_id":7712359514976731177,"title":"示例","ctime":"1704067200"}}]}';
    expect(parseRanking("juejin", body)[0]).toMatchObject({ url: "https://juejin.cn/post/7712359514976731177",
      publishedAt: "2024-01-01T00:00:00.000Z" });
  });

  it.each([
    ["douyin", { word_list: [null, {}, { word: 12 }] }],
    ["zhihu", { data: [null, { target: { id: "javascript:alert(1)", title: "x" } }, { target: { id: 123 } }] }],
    ["bilibili", { data: { list: [null, { bvid: "//external.org", title: "x" }, { bvid: video.bvid }] } }],
    ["juejin", { data: [null, { content: { content_id: "data:text/html,x", title: "x" } }, { content: { content_id: 12 } }] }],
  ] as const)("drops corrupted %s titles/identifiers instead of emitting unsafe links", (source, body) => {
    expect(parseRanking(source, JSON.stringify(body))).toEqual([]);
  });

  it.each([
    ["douyin", { word_list: [] }], ["zhihu", { data: [] }], ["bilibili", { data: { list: [] } }], ["juejin", { data: [] }],
  ] as const)("handles a valid empty %s listing", (source, body) => {
    expect(parseRanking(source, JSON.stringify(body))).toEqual([]);
    expect(() => parseRanking(source, "{}")).toThrow("Unexpected API response");
  });

  it("reports an API-level Bilibili rejection on HTTP 200 while the other rankings stay healthy", async () => {
    const { sourceHealth } = await fetchAllSources(async input => {
      const source = rankingSources.find(id => String(input) === sources[id].endpoints[0]);
      if (!source) return new Response(null, { status: 503 });
      return Response.json(source === "bilibili" ? { code: -352, message: "-352" } : bodies[source]);
    });
    expect(sourceHealth).toContainEqual(expect.objectContaining({ source: "bilibili", status: "error", itemCount: 0,
      error: "Platform error (-352)" }));
    expect(sourceHealth.filter(h => h.status === "ok").map(h => h.source).sort()).toEqual(["douyin", "juejin", "zhihu"]);
  });
});
