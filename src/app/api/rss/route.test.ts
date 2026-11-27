import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CACHE_TTL_MS } from "@/lib/cache";
import { parseFeed } from "@/lib/fetchers/rss";
import type { SourceItem } from "@/lib/types";

const { fetchSources, archive } = vi.hoisted(() => ({ fetchSources: vi.fn(), archive: vi.fn() }));
vi.mock("@/lib/fetchers", () => ({ fetchAllSources: fetchSources }));
vi.mock("@/lib/archive", () => ({ createDigestArchive: () => archive }));

const now = Date.parse("2026-11-27T12:00:00Z");
const origin = "https://preview.example.com";
const guide: SourceItem = {
  id: "hn:guide", source: "hackernews", region: "overseas", title: "A guide to indexing SQLite documents",
  url: "https://example.com/sqlite", description: "", publishedAt: "2026-11-27T10:00:00Z",
  tags: [], points: 120, comments: 40,
};
const news: SourceItem = {
  ...guide, id: "hn:clock", title: "Museum opens its ceramic clock collection", url: "https://example.org/museum",
};
const healthy = { items: [guide, news], sourceHealth: [{ source: "hackernews", status: "ok", itemCount: 2, latencyMs: 10 }] };
const outage = { items: [], sourceHealth: [{ source: "hackernews", status: "error", itemCount: 0, latencyMs: 4 }] };

beforeEach(() => {
  vi.resetModules();
  vi.stubGlobal("trendGapRadar", undefined);
  vi.stubEnv("SITE_URL", undefined);
  vi.useFakeTimers();
  vi.setSystemTime(now);
  fetchSources.mockReset().mockResolvedValue(healthy);
  archive.mockReset().mockImplementation(async day => ({ dailyDigest: day, dailyDigests: [day], archiveStorage: "memory" }));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it("shares one cold load across independently evaluated radar and RSS route bundles", async () => {
  let finish!: (value: typeof healthy) => void;
  fetchSources.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  const { GET: getRadar } = await import("../radar/route");
  const pendingRadar = getRadar(new Request(origin + "/api/radar"));

  vi.resetModules();
  const { GET, dynamic, maxDuration } = await import("./route");
  const pendingFeed = GET(new Request(origin + "/api/rss?mode=all"));
  finish(healthy);
  const [radar, feed] = await Promise.all([pendingRadar, pendingFeed]);
  expect(dynamic).toBe("force-dynamic");
  expect(maxDuration).toBe(15);
  expect(radar.headers.get("x-radar-cache")).toBe("miss");
  expect(feed.status).toBe(200);
  expect(feed.headers.get("x-radar-cache")).toBe("shared");
  expect(feed.headers.get("content-type")).toBe("application/rss+xml; charset=utf-8");
  expect(feed.headers.get("cache-control")).toContain("s-maxage=900,");
  const xml = await feed.text();
  expect(xml).toContain(origin);
  expect(parseFeed(xml, origin).map(entry => entry.url).sort()).toEqual([guide.url, news.url].sort());

  vi.setSystemTime(now + 1000);
  const warm = await GET(new Request(origin + "/api/rss?refresh=1"));
  expect(warm.headers.get("x-radar-cache")).toBe("hit");
  expect(warm.headers.get("cache-control")).toContain("s-maxage=899,");
  expect(parseFeed(await warm.text(), origin).map(entry => entry.url)).toEqual([guide.url]);
  expect(fetchSources).toHaveBeenCalledTimes(1);
  expect(archive).toHaveBeenCalledTimes(1);
});

it("honors the configured canonical site and defaults unknown modes to gaps", async () => {
  const canonical = "https://radar.example.net";
  vi.stubEnv("SITE_URL", canonical);
  const { GET } = await import("./route");
  const read = async (mode: string) => (await GET(new Request(origin + "/api/rss?mode=" + mode))).text();
  const xml = await read("unknown");
  expect(xml).toBe(await read("gaps"));
  expect(xml).toContain(canonical);
  expect(xml).not.toContain(origin);
  expect(parseFeed(xml, canonical).map(entry => entry.url)).toEqual([guide.url]);
});

it("serves different targeted subscriptions from a single in-flight fetch and its warm result", async () => {
  const { GET } = await import("./route");
  let finish!: (value: typeof healthy) => void;
  fetchSources.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  const read = (query: string) => GET(new Request(origin + "/api/rss?" + query));
  const tutorial = read("q=SQLITE+documents&region=overseas&gap=tutorial");
  const museum = read("mode=all&q=CERAMIC");
  finish(healthy);
  const [first, second] = await Promise.all([tutorial, museum]);
  expect(first.headers.get("x-radar-cache")).toBe("miss");
  expect(second.headers.get("x-radar-cache")).toBe("shared");
  expect(parseFeed(await first.text(), origin).map(entry => entry.url)).toEqual([guide.url]);
  expect(parseFeed(await second.text(), origin).map(entry => entry.url)).toEqual([news.url]);

  const empty = await read("mode=all&q=ceramic&region=cn");
  expect(empty.headers.get("x-radar-cache")).toBe("hit");
  expect(parseFeed(await empty.text(), origin)).toEqual([]);
  expect(fetchSources).toHaveBeenCalledTimes(1);
  expect(archive).toHaveBeenCalledTimes(1);
});

it("ignores unsupported gap and region values and retains the requested keyword", async () => {
  const { GET } = await import("./route");
  const read = (query: string) => GET(new Request(origin + "/api/rss?" + query));
  const response = await read("mode=all&gap=unknown&region=any&q=clock");
  expect(response.status).toBe(200);
  const xml = await response.text();
  expect(parseFeed(xml, origin).map(entry => entry.url)).toEqual([news.url]);
  expect(xml).toBe(await (await read("mode=all&q=clock")).text());
});

it("serves single, combined and invalid platform selections from one cached snapshot", async () => {
  const douyin: SourceItem = { ...news, id: "dy:clock", source: "douyin", region: "cn",
    url: "https://www.douyin.com/search/clock", feedRank: 1 };
  const zhihu: SourceItem = { ...guide, id: "zh:guide", source: "zhihu", region: "cn",
    url: "https://www.zhihu.com/question/42", feedRank: 1 };
  fetchSources.mockResolvedValueOnce({ items: [douyin, zhihu], sourceHealth: [douyin, zhihu].map(item =>
    ({ source: item.source, status: "ok", itemCount: 1, latencyMs: 10 })) });
  const { GET } = await import("./route");
  const read = (query: string) => GET(new Request(origin + "/api/rss?" + query));
  const requests = ["mode=all&source=douyin", "source=zhihu", "mode=all&source=douyin,zhihu"];
  const responses = await Promise.all(requests.map(read));
  expect(responses.map(r => r.status)).toEqual([200, 200, 200]);
  expect(responses.map(r => r.headers.get("x-radar-cache"))).toEqual(["miss", "shared", "shared"]);
  const urls = async (r: Response) => parseFeed(await r.text(), origin).map(entry => entry.url).sort();
  expect(await urls(responses[0])).toEqual([douyin.url]);
  expect(await urls(responses[1])).toEqual([zhihu.url]);
  expect(await urls(responses[2])).toEqual([douyin.url, zhihu.url].sort());
  const invalid = await read("mode=all&source=unknown,constructor");
  expect(invalid.status).toBe(200);
  expect(invalid.headers.get("x-radar-cache")).toBe("hit");
  expect(await invalid.text()).toBe(await (await read("mode=all")).text());
  expect(fetchSources).toHaveBeenCalledTimes(1);
});

it("uses the request origin when the configured canonical URL has an unsupported scheme", async () => {
  vi.stubEnv("SITE_URL", "ftp://example.org");
  const { GET } = await import("./route");
  const xml = await (await GET(new Request(origin + "/api/rss"))).text();
  expect(xml).toContain(`<link>${origin}/</link>`);
  expect(xml).not.toContain("ftp:");
});

it("returns a readable stale feed during an outage without asking downstream caches to store it", async () => {
  const { GET } = await import("./route");
  const request = new Request(origin + "/api/rss");
  const live = await (await GET(request)).text();
  fetchSources.mockResolvedValueOnce(outage);
  vi.setSystemTime(now + CACHE_TTL_MS);
  const stale = await GET(request);
  expect(stale.headers.get("cache-control")).toBe("no-store");
  expect(parseFeed(await stale.text(), origin)).toEqual(parseFeed(live, origin));
  expect(fetchSources).toHaveBeenCalledTimes(2);
});

it("returns a valid empty channel when the first fetch is offline", async () => {
  fetchSources.mockResolvedValueOnce(outage);
  const { GET } = await import("./route");
  const feed = await GET(new Request(origin + "/api/rss"));
  expect(feed.status).toBe(200);
  expect(feed.headers.get("cache-control")).toBe("no-store");
  expect(parseFeed(await feed.text(), origin)).toEqual([]);
});
