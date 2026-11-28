import { describe, expect, it } from "vitest";
import { sources } from "../../config/sources";
import { fetchAllSources } from "./index";
import { parseRanking } from "./rankings";

const rankingSources = ["douyin", "zhihu", "bilibili", "juejin", "baidu"] as const;
const video = { bvid: "BV15Q1WzRENh", title: "视频", desc: "第一行\n\n\n第二行", tname: "科技",
  stat: { like: 102_000, reply: 666 }, pubdate: 1704067200 };
const article = { content: { content_id: "7712359514976731177", title: "编程实战", brief: "摘要", ctime: 0 },
  content_counter: { like: 40, comment_count: 27 } };
const question = { target: { id: "2109643924381726663", title: "问题", url: "https://api.zhihu.com/questions/2109643924381726663",
  excerpt: "<p>摘要</p>", created: 1704067200, answer_count: 731, comment_count: 0 }, detail_text: "1163 万热度" };
const word = { word: "AI & 搜索 / #1?", hot_value: 11_166_077 };
const board = (entries: unknown[]) => ({ success: true, data: { cards: [{ content: [{ content: entries }] }] } });
const bodies = {
  douyin: { status_code: 0, active_time: "2024-01-01 08:00:00", word_list: [word] },
  zhihu: { data: [question] },
  bilibili: { code: 0, data: { list: [video] } },
  juejin: { err_no: 0, data: [article] },
  baidu: board([{ word: "热搜话题", index: 1, isTop: false }]),
};

describe("Chinese platform rankings", () => {
  it("starts all public board requests immediately with independent signals", async () => {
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
    expect(new Set(seen.values()).size).toBe(rankingSources.length);
    release();
    const { items, sourceHealth } = await result;
    expect(items).toHaveLength(rankingSources.length);
    for (const source of rankingSources) {
      expect(sourceHealth).toContainEqual(expect.objectContaining({ source, itemCount: 1, status: "ok" }));
      expect(items).toContainEqual(expect.objectContaining({ source, region: "cn", feedRank: 1, url: expect.stringMatching(/^https:\/\//) }));
    }
  });

  it("reads the Baidu realtime section, omits pinned entries before capping the top 30 and preserves board ranks", () => {
    const entries = Array.from({ length: 35 }, (_, i) => ({
      word: `话题${i + 1}`, index: i + 1, hotTag: "3", url: `https://m.baidu.com/s?word=topic${i + 1}`,
    }));
    const body = board([{ isTop: true, word: "固定条目" }, ...entries]);
    body.data.cards.push({ content: [{ content: [{ word: "其他榜单" }] }] });
    const items = parseRanking("baidu", JSON.stringify(body));
    expect(items.map(item => item.title)).toEqual(entries.slice(0, 30).map(entry => entry.word));
    expect(items.at(-1)?.feedRank).toBe(30);
    expect(items[0]).toMatchObject({ id: "baidu:话题1", feedRank: 1, url: entries[0].url, publishedAt: null,
      region: "cn", points: 0, comments: 0 });
    expect(items[0]).not.toHaveProperty("heatValue");
  });

  it.each([undefined, "", "javascript:alert(1)", "data:text/html,news", "ftp://example.org", "relative/path"])(
    "falls back to an encoded Baidu search when the upstream URL is %s", url => {
      const word = "AI & 搜索 / #1?";
      expect(parseRanking("baidu", JSON.stringify(board([{ word, url }])))[0].url)
        .toBe("https://www.baidu.com/s?wd=" + encodeURIComponent(word));
    },
  );

  it("fills the first 30 distinct valid Baidu topics and retains the earliest occurrence's position", () => {
    const later = Array.from({ length: 30 }, (_, i) => ({ word: `热搜${i + 2}`, index: i + 5 }));
    const entries = [{ word: "置顶", isTop: true }, { word: "热搜1", index: 1 }, { word: " " },
      { word: "热搜1", index: 3 }, null, ...later];
    const items = parseRanking("baidu", JSON.stringify(board(entries)));
    expect(items).toHaveLength(30);
    expect(items.map(item => item.feedRank)).toEqual([1, ...later.slice(0, 29).map(entry => entry.index)]);
    expect(items.at(-1)?.title).toBe("热搜30");
  });

  it("skips empty or malformed Baidu words and retains a valid publisher-supplied HTTP link", () => {
    const entries = [null, { word: 5 }, { word: "\ud800" }, { word: " " }, { word: "新闻", index: 8, url: "http://www.baidu.com/s?wd=news" }];
    const items = parseRanking("baidu", JSON.stringify(board(entries)));
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ id: "baidu:新闻", feedRank: 8, url: entries.at(-1)?.url });
  });

  it("distinguishes empty Baidu boards from error envelopes and malformed sections", () => {
    for (const data of [board([]), board([{ word: "固定条目", isTop: true }]), { data: { cards: [] } }]) {
      expect(parseRanking("baidu", JSON.stringify(data))).toEqual([]);
    }
    expect(() => parseRanking("baidu", '{"success":false}')).toThrow("Baidu board unavailable");
    expect(() => parseRanking("baidu", '{"data":{"cards":[{"content":[{}]}]}}')).toThrow("Unexpected API response");
  });

  it("keeps native Douyin popularity separate from votes and encodes the search term as one path segment", () => {
    const [item] = parseRanking("douyin", JSON.stringify(bodies.douyin));
    expect(item).toMatchObject({ title: word.word, url: "https://www.douyin.com/search/" + encodeURIComponent(word.word),
      publishedAt: "2024-01-01T00:00:00.000Z", points: 0, comments: 0, heatValue: 11_166_077 });
  });

  it("preserves the original top-30 positions when individual malformed rows are skipped", () => {
    const word_list = [null, { word: "\ud800" }, ...Array.from({ length: 35 }, (_, i) => ({ word: "词" + i }))];
    const items = parseRanking("douyin", JSON.stringify({ active_time: "unknown", word_list }));
    expect(items).toHaveLength(28);
    expect(items[0]).toMatchObject({ feedRank: 3, publishedAt: null });
    expect(items.at(-1)).toMatchObject({ title: "词27", feedRank: 30 });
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

  it.each([
    ["zhihu", 30, { data: Array(40).fill(question) }],
    ["bilibili", 35, { data: { list: Array(40).fill(video) } }],
    ["juejin", 30, { data: Array(40).fill(article) }],
  ] as const)("applies the expanded %s cap of %d rows", (source, limit, body) => {
    const items = parseRanking(source, JSON.stringify(body));
    expect(items).toHaveLength(limit);
    expect(items.at(-1)?.feedRank).toBe(limit);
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
    expect(sourceHealth.filter(h => h.status === "ok").map(h => h.source).sort()).toEqual(["baidu", "douyin", "juejin", "zhihu"]);
  });
});
