import { describe, expect, it, vi } from "vitest";
import { sources } from "../../config/sources";
import { projectTopics } from "../client/filters";
import { clusterTopics } from "../engine/topics";
import { fetchAllSources } from "./index";

const atomFeed = (id: string) => `<feed><entry><id>${id}</id><title>Feed entry</title><link href="/posts/${id}"/></entry></feed>`;
const v2exPost = (id: number, replies: number) => ({
  id, url: `/t/${id}`, title: `Topic ${id}`, replies, node: { title: "程序员" },
});

describe("expanded overseas sources", () => {
  const story = (n: number) => ({
    short_id: "s" + n, title: "Systems discussion " + n, comments_url: "/s/s" + n, score: n, comment_count: 3,
  });

  it("merges both Lobsters pages in rank order under one deadline and deduplicates by story ID", async () => {
    const signals: AbortSignal[] = [];
    const { items, sourceHealth } = await fetchAllSources(async (input, init) => {
      const url = String(input);
      if (!sources.lobsters.endpoints.some(endpoint => endpoint === url)) return new Response(null, { status: 503 });
      signals.push(init!.signal!);
      return Response.json(Array.from({ length: 25 }, (_, index) => story(index + (url.endsWith("hottest.json") ? 1 : 25))));
    });
    expect(new Set(signals).size).toBe(1);
    expect(signals).toHaveLength(2);
    expect(items.map(post => post.id)).toEqual(Array.from({ length: 35 }, (_, index) => "lobsters:s" + (index + 1)));
    expect(sourceHealth).toContainEqual(expect.objectContaining({ source: "lobsters", status: "ok", itemCount: 35 }));
  });

  it("keeps the first Lobsters page when its second page fails", async () => {
    const { items, sourceHealth } = await fetchAllSources(async input => String(input) === sources.lobsters.endpoints[0]
      ? Response.json([story(1)]) : new Response(null, { status: 503 }));
    expect(items.map(post => post.id)).toEqual(["lobsters:s1"]);
    expect(sourceHealth).toContainEqual(expect.objectContaining({ source: "lobsters", status: "degraded", error: "Page 2: HTTP 503" }));
  });

  it.each(["arstechnica", "techcrunch"] as const)("reads %s RSS up to the configured limit", async source => {
    const entries = Array.from({ length: 34 }, (_, i) =>
      `<item><title>Article ${i}</title><link>https://example.org/${i}</link><description>&lt;p&gt;Short summary&lt;/p&gt;</description></item>`);
    const rss = `<rss version="2.0"><channel>${entries.join("")}</channel></rss>`;
    const { items, sourceHealth } = await fetchAllSources(async input => String(input) === sources[source].endpoints[0]
      ? new Response(rss) : new Response(null, { status: 503 }));
    expect(items).toHaveLength(30);
    expect(items.at(-1)).toMatchObject({ source, region: "overseas", feedRank: 30, title: "Article 29", points: 0, comments: 0 });
    expect(items[0].description).toBe("Short summary");
    expect(sourceHealth).toContainEqual(expect.objectContaining({ source, status: "ok", itemCount: 30 }));
  });
});

describe("IT Home RSS", () => {
  it("takes 30 usable articles in feed order and keeps the original positions, timestamps and cleaned descriptions", async () => {
    const articles = Array.from({ length: 35 }, (_, i) => `<item>
      <title>科技资讯 ${i + 1}</title><link>https://www.ithome.com/1/033/${i}.htm</link>
      <description>&lt;p&gt;消息 &amp;amp; &lt;strong&gt;分析&lt;/strong&gt;&lt;/p&gt;</description>
      <pubDate>Fri, 27 Nov 2026 15:04:07 GMT</pubDate></item>`);
    const rss = `<rss version="2.0"><channel>
      <item><title>无效文章</title><link>javascript:alert(1)</link></item>${articles.join("")}</channel></rss>`;
    const { items, sourceHealth } = await fetchAllSources(async input => String(input) === sources.ithome.endpoints[0]
      ? new Response(rss) : new Response(null, { status: 503 }));
    expect(items).toHaveLength(30);
    expect(sourceHealth).toContainEqual(expect.objectContaining({ source: "ithome", status: "ok", itemCount: 30 }));
    expect(items[0]).toMatchObject({ source: "ithome", region: "cn", feedRank: 2, title: "科技资讯 1",
      description: "消息 & 分析", url: "https://www.ithome.com/1/033/0.htm",
      publishedAt: "2026-11-27T15:04:07.000Z", points: 0, comments: 0 });
    expect(items.at(-1)).toMatchObject({ title: "科技资讯 30", feedRank: 31 });
  });

  it.each([
    ["<rss><channel></channel></rss>", "degraded"],
    ["<rss><channel><item><title>无链接</title><link>data:text/html,x</link></item></channel></rss>", "degraded"],
    ["<html>unavailable</html>", "error"],
  ])("reports the correct health for an unusable IT Home feed %s", async (rss, status) => {
    const { sourceHealth } = await fetchAllSources(async url => String(url) === sources.ithome.endpoints[0]
      ? new Response(rss) : new Response(null, { status: 503 }));
    expect(sourceHealth).toContainEqual(expect.objectContaining({ source: "ithome", itemCount: 0, status }));
  });
});

describe("V2EX hot and latest listings", () => {
  it("starts both with one signal, preserves hot order and fills 30 unique IDs by replies", async () => {
    let resolveHot!: (response: Response) => void;
    const signals = new Map<string, AbortSignal>();
    const result = fetchAllSources(async (input, init) => {
      const url = new URL(String(input));
      if (url.host !== "www.v2ex.com") return new Response(null, { status: 503 });
      signals.set(url.pathname, init!.signal!);
      if (url.pathname.endsWith("/hot.json")) {
        return new Promise<Response>(resolve => { resolveHot = resolve; });
      }
      return Response.json([
        { ...v2exPost(3, 99), id: "3", url: "/t/3#reply99", title: "Latest duplicate" },
        v2exPost(100, 34),
        ...Array.from({ length: 35 }, (_, i) => v2exPost(i + 10, i)),
      ]);
    });
    expect([...signals.keys()]).toEqual(["/api/topics/hot.json", "/api/topics/latest.json"]);
    expect(new Set(signals.values()).size).toBe(1);
    resolveHot(Response.json([v2exPost(3, 4), v2exPost(2, 17), v2exPost(3, 5)]));
    const { items, sourceHealth } = await result;
    expect(items.map(topic => topic.id)).toEqual(["v2ex:3", "v2ex:2", "v2ex:100",
      ...Array.from({ length: 27 }, (_, i) => "v2ex:" + (44 - i))]);
    expect(items[0]).toMatchObject({ title: "Topic 3", comments: 4, region: "cn" });
    expect(sourceHealth).toContainEqual(expect.objectContaining({ source: "v2ex", itemCount: 30, status: "ok" }));
  });

  it.each(["hot", "latest"])("preserves the other listing when %s is unavailable", async missing => {
    const { items, sourceHealth } = await fetchAllSources(async input => {
      const url = new URL(String(input));
      if (url.host !== "www.v2ex.com") return new Response(null, { status: 503 });
      if (!url.pathname.endsWith("/" + missing + ".json")) return Response.json([v2exPost(8, 2)]);
      return missing === "hot" ? new Response(null, { status: 429 }) : Response.json([]);
    });
    expect(items.map(topic => topic.id)).toEqual(["v2ex:8"]);
    expect(sourceHealth).toContainEqual(expect.objectContaining({
      source: "v2ex", itemCount: 1, status: "degraded",
      error: missing === "hot" ? "hot.json: HTTP 429" : "latest.json: Empty listing",
    }));
  });
});

describe("multi-source fetch", () => {
  it("preserves each RSS feed's own order through clustering and source filtering", async () => {
    const date = "2026-11-27T06:00:00Z";
    const now = Date.parse(date) + 6 * 3_600_000;
    const feature = "https://sspai.com/post/900";
    const { items } = await fetchAllSources(async input => {
      const { host } = new URL(String(input));
      if (host === "sspai.com") {
        return new Response(`<rss version="2.0"><channel>
          <item><title>手工印刷字体</title><link>${feature}</link><pubDate>${date}</pubDate></item>
          <item><title>野外录音笔记</title><link>https://sspai.com/post/100</link><pubDate>${date}</pubDate></item>
        </channel></rss>`);
      }
      if (host === "www.producthunt.com") {
        return new Response(`<feed>
          <entry><title>Pocket sundial</title><link href="/posts/sundial"/><published>${date}</published></entry>
          <entry><title>Pottery studio</title><link href="/posts/clay"/><published>${date}</published></entry>
        </feed>`);
      }
      if (host === "hn.algolia.com") {
        return Response.json({ hits: [{ objectID: "900", title: "Letterpress type",
          url: feature, created_at: date, points: 400, num_comments: 100 }] });
      }
      return new Response(null, { status: 503 });
    });

    // Reverse ingestion before clustering: the score must use the upstream rank.
    const topics = clusterTopics([...items].reverse(), now);
    expect(topics.find(topic => topic.primaryItem.url === feature)?.sourceIds)
      .toEqual(expect.arrayContaining(["hackernews", "sspai"]));
    for (const source of ["sspai", "producthunt"] as const) {
      const entries = items.filter(item => item.source === source);
      expect(entries.map(item => item.feedRank)).toEqual([1, 2]);
      expect(entries.every(item => item.points === 0 && item.comments === 0)).toBe(true);
      const visible = projectTopics(topics, [source], now);
      expect(visible.map(topic => topic.primaryItem.url)).toEqual(entries.map(item => item.url));
      expect(visible[0].velocityScore).toBeGreaterThan(visible[1].velocityScore);
      expect(visible[1].velocityScore).toBeGreaterThanOrEqual(28);
    }
  });

  it("runs both HN queries, de-duplicates IDs, and uses RSS per rate-limited subreddit", async () => {
    const fetcher = vi.fn<typeof fetch>(async (input) => {
      const url = new URL(String(input));
      if (url.host === "hn.algolia.com") {
        return Response.json({ hits: [{ objectID: "123", title: "Ask HN: Why?", points: 7 }] });
      }
      if (url.host === "www.reddit.com") {
        if (url.pathname.includes("artificial")) {
          return url.pathname.endsWith(".json")
            ? new Response(null, { status: 429 }) : new Response(atomFeed("t3_ai"));
        }
        const id = url.pathname.split("/")[2];
        return Response.json({ data: { children: [{ data: { name: id, title: "A post", permalink: `/r/${id}/story`, score: 3 } }] } });
      }
      if (url.host === "dev.to") return Response.json([{ id: 3, url: "/alice/intro", title: "Article", positive_reactions_count: 12 }]);
      if (url.host === "www.v2ex.com") return Response.json([{ id: 5, url: "/t/5", title: "标题", replies: 10, created: 1781352000 }]);
      if (url.host === "sspai.com") return new Response(null, { status: 503 });
      return new Response(atomFeed("product"));
    });
    const { items, sourceHealth } = await fetchAllSources(fetcher);
    expect(sourceHealth).toHaveLength(Object.keys(sources).length);
    expect(items.filter((i) => i.source === "hackernews")).toHaveLength(1);
    expect(items).toContainEqual(expect.objectContaining({ source: "devto", points: 12 }));
    expect(items).toContainEqual(expect.objectContaining({ source: "v2ex", comments: 10, region: "cn" }));
    expect(sourceHealth).toContainEqual(expect.objectContaining({ source: "reddit", status: "degraded", itemCount: 5, error: expect.stringContaining("RSS fallback") }));
    expect(sourceHealth).toContainEqual(expect.objectContaining({ source: "sspai", status: "error", itemCount: 0 }));
    const urls = fetcher.mock.calls.map(([url]) => String(url));
    expect(urls.filter((url) => url.includes("hn.algolia.com"))).toHaveLength(2);
    expect(urls.filter((url) => url.includes("hot.json"))).toHaveLength(6); // Five subreddits and V2EX.
    expect(urls.filter((url) => url.includes("hot.rss"))).toHaveLength(1);
    expect(urls.some(url => url.includes("old.reddit.com"))).toBe(false);
    expect(urls.some(url => url.includes("api.pullpush.io"))).toBe(false);
  });

  it("tries old Reddit per community after a failed or empty www feed", async () => {
    const paths: string[] = [];
    const fetcher = async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      paths.push(url.host + url.pathname + url.search);
      if (!url.host.endsWith(".reddit.com")) return new Response(null, { status: 503 });
      const name = url.pathname.split("/")[2];
      if (url.host === "www.reddit.com") {
        if (url.pathname.endsWith(".json")) return new Response(null, { status: 403 });
        return name === "artificial" ? new Response("<feed/>") : new Response(null, { status: 429 });
      }
      return new Response(atomFeed("t3_" + name));
    };
    const { items, sourceHealth } = await fetchAllSources(fetcher);
    for (const topic of items) {
      const [name] = topic.tags;
      expect(topic.interactionsUnavailable).toBe(true);
      expect(paths.filter(path => path.includes(`/r/${name}/`))).toEqual([
        `www.reddit.com/r/${name}/hot.json?limit=20&raw_json=1`, `www.reddit.com/r/${name}/hot.rss?limit=20`,
        `old.reddit.com/r/${name}/hot.rss?limit=20`,
      ]);
    }
    expect(paths.some(path => path.startsWith("api.pullpush.io"))).toBe(false);
    expect(sourceHealth).toContainEqual(expect.objectContaining({
      source: "reddit", status: "degraded", itemCount: 5, error: expect.stringContaining("old.reddit.com RSS fallback"),
    }));
  });

  it("uses PullPush only for a community that exhausted both feeds and maps its usable submissions", async () => {
    const attempts: URL[] = [];
    const submissions = [
      null, { id: "noheadline", permalink: "/r/artificial/comments/noheadline/post/" },
      {
        id: "a1", title: "Local models &amp; tools", permalink: "/r/artificial/comments/a1/models/",
        full_link: "https://reddit.com/other", url: "https://example.org/article",
        selftext: "**Results** on a laptop", created_utc: 1781352000,
        score: 41, num_comments: 9, link_flair_text: "Research",
      },
      {
        id: "a2", title: "A discussion", permalink: "javascript:void(0)",
        full_link: "https://www.reddit.com/r/artificial/comments/a2/discussion/", url: "https://example.org/unused",
      },
      { id: "a3", title: "Release notes", full_link: null, url: "https://example.org/release" },
    ];
    const { items, sourceHealth } = await fetchAllSources(async input => {
      const url = new URL(String(input));
      if (url.host === "api.pullpush.io") {
        attempts.push(url);
        return Response.json({ data: submissions });
      }
      if (!url.host.endsWith(".reddit.com")) return new Response(null, { status: 503 });
      const name = url.pathname.split("/")[2];
      if (name !== "artificial") {
        return Response.json({ data: { children: [{ data: { name, title: "Latest discussion", permalink: `/r/${name}/sample` } }] } });
      }
      attempts.push(url);
      const status = url.pathname.endsWith(".json") ? 403 : url.hostname === "www.reddit.com" ? 429 : 404;
      return new Response(null, { status });
    });
    expect(attempts.map(url => url.hostname + url.pathname)).toEqual([
      "www.reddit.com/r/artificial/hot.json", "www.reddit.com/r/artificial/hot.rss",
      "old.reddit.com/r/artificial/hot.rss", "api.pullpush.io/reddit/search/submission/",
    ]);
    expect(Object.fromEntries(attempts[3].searchParams)).toEqual({
      subreddit: "artificial", size: "10", sort: "desc", sort_type: "created_utc",
    });
    expect(sourceHealth).toContainEqual(expect.objectContaining({
      source: "reddit", status: "degraded", itemCount: 7, error: expect.stringContaining("PullPush fallback"),
    }));
    const mirrored = items.filter(post => post.tags.includes("artificial"));
    expect(mirrored).toHaveLength(3);
    expect(mirrored[0]).toEqual({
      source: "reddit", region: "overseas", id: "reddit:t3_a1", title: "Local models & tools",
      url: "https://www.reddit.com/r/artificial/comments/a1/models/", description: "Results on a laptop",
      publishedAt: "2026-06-13T12:00:00.000Z", points: 41, comments: 9, tags: ["artificial", "Research"],
    });
    expect(mirrored[1]).toMatchObject({ id: "reddit:t3_a2", url: "https://www.reddit.com/r/artificial/comments/a2/discussion/" });
    expect(mirrored[2]).toMatchObject({
      id: "reddit:t3_a3", url: "https://example.org/release", publishedAt: null,
      points: 0, comments: 0, description: "", tags: ["artificial"],
    });
  });

  it.each([
    ["invalid JSON", "<html>Unavailable</html>"],
    ["null root", "null"],
    ["non-array data", '{"data":{}}'],
    ["empty search", '{"data":[]}'],
    ["only invalid entries", JSON.stringify({ data: [
      null, 7, [], { id: {}, title: "Malformed ID", url: "https://example.org/post" },
      { id: "blank", title: "   ", url: "https://example.org/post" },
      { id: "badurl", title: "Invalid link", url: "javascript:void(0)" },
    ] })],
  ])("isolates a PullPush response with %s from working sources", async (_case, body) => {
    const { items, sourceHealth } = await fetchAllSources(async input => {
      const url = new URL(String(input));
      if (url.host === "api.pullpush.io") return new Response(body);
      if (url.host === "www.producthunt.com") return new Response(atomFeed("ph"));
      return new Response(null, { status: 503 });
    });
    expect(items.map(item => item.source)).toEqual(["producthunt"]);
    expect(sourceHealth).toContainEqual(expect.objectContaining({
      source: "reddit", status: "error", itemCount: 0, error: expect.stringContaining("PullPush:"),
    }));
    expect(sourceHealth).toContainEqual(expect.objectContaining({ source: "producthunt", status: "ok" }));
  });

  it.each([false, true])("aborts every stalled Reddit request at its stage or 2200ms overall (partial success: %s)", async partial => {
    vi.useFakeTimers();
    const timeout = vi.spyOn(AbortSignal, "timeout").mockImplementation(ms => {
      const controller = new AbortController();
      setTimeout(() => controller.abort(new DOMException("Timeout", "TimeoutError")), ms);
      return controller.signal;
    });
    const finalSignals: AbortSignal[] = [];
    const firstPartySignals: AbortSignal[] = [];
    const finished = vi.fn();
    try {
      const pending = fetchAllSources(async (input, init) => {
        const url = new URL(String(input));
        if (url.host === "www.producthunt.com") return new Response(atomFeed("ph"));
        if (!url.host.endsWith(".reddit.com") && url.host !== "api.pullpush.io") return new Response(null, { status: 503 });
        if (partial && url.pathname === "/r/artificial/hot.json") {
          return Response.json({ data: { children: [{ data: {
            id: "ready", title: "Ready immediately", permalink: "/r/artificial/comments/ready/",
          } }] } });
        }
        const signal = init!.signal!;
        if (url.host === "api.pullpush.io") finalSignals.push(signal);
        else firstPartySignals.push(signal);
        return new Promise<Response>((_, reject) => {
          signal.throwIfAborted();
          signal.addEventListener("abort", () => reject(signal.reason), { once: true });
        });
      }).then(result => { finished(); return result; });
      const blockedCommunities = partial ? 4 : 5;
      await vi.advanceTimersByTimeAsync(2199);
      expect(firstPartySignals).toHaveLength(3 * blockedCommunities);
      expect(firstPartySignals.every(signal => signal.aborted)).toBe(true);
      expect(finalSignals).toHaveLength(blockedCommunities);
      expect(new Set(finalSignals).size).toBe(1);
      expect(finalSignals[0].aborted).toBe(false);
      expect(finished).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(finished).toHaveBeenCalledOnce();
      const result = await pending;
      expect(finalSignals[0].aborted).toBe(true);
      expect(timeout.mock.calls.filter(([ms]) => ms === 2200)).toHaveLength(1);
      expect(timeout.mock.calls.filter(([ms]) => ms === 6500)).toHaveLength(Object.keys(sources).length - 1);
      expect(result.sourceHealth).toContainEqual(expect.objectContaining({
        source: "reddit", status: partial ? "degraded" : "error", itemCount: partial ? 1 : 0,
        error: expect.stringContaining("PullPush: Request timed out"),
      }));
      expect(result.items.filter(item => item.source === "reddit").map(item => item.id)).toEqual(partial ? ["reddit:t3_ready"] : []);
      expect(result.sourceHealth).toContainEqual(expect.objectContaining({ source: "producthunt", status: "ok", itemCount: 1 }));
    } finally {
      timeout.mockRestore();
      vi.useRealTimers();
    }
  });

  it("gives an early PullPush fallback the remaining budget and accepts a later response from another source", async () => {
    vi.useFakeTimers();
    const timeout = vi.spyOn(AbortSignal, "timeout").mockImplementation(ms => {
      const controller = new AbortController();
      setTimeout(() => controller.abort(new DOMException("Timeout", "TimeoutError")), ms);
      return controller.signal;
    });
    const mirrors: AbortSignal[] = [];
    try {
      const pending = fetchAllSources(async (input, init) => {
        const url = new URL(String(input));
        if (url.host === "api.pullpush.io") {
          mirrors.push(init!.signal!);
          await new Promise(resolve => setTimeout(resolve, 2000));
          init!.signal!.throwIfAborted();
          return Response.json({ data: [{ id: url.searchParams.get("subreddit"), title: "Mirror discussion", url: "https://example.org/post" }] });
        }
        if (url.host === "www.producthunt.com") {
          await new Promise(resolve => setTimeout(resolve, 3000));
          init!.signal!.throwIfAborted();
          return new Response(atomFeed("ph"));
        }
        return new Response(null, { status: 403 });
      });
      await vi.advanceTimersByTimeAsync(0);
      expect(mirrors).toHaveLength(5);
      await vi.advanceTimersByTimeAsync(3000);
      const { sourceHealth } = await pending;
      expect(sourceHealth).toContainEqual(expect.objectContaining({ source: "reddit", status: "degraded", itemCount: 5,
        latencyMs: 2000, error: expect.stringContaining("PullPush fallback") }));
      expect(sourceHealth).toContainEqual(expect.objectContaining({ source: "producthunt", status: "ok", latencyMs: 3000 }));
    } finally {
      timeout.mockRestore();
      vi.useRealTimers();
    }
  });

  it("handles a full outage without injecting sample items", async () => {
    const { items, sourceHealth } = await fetchAllSources(async () => { throw new Error("offline"); });
    expect(items).toEqual([]);
    expect(sourceHealth.every((health) => health.status === "error" && health.itemCount === 0)).toBe(true);
  });

  it("isolates oversized chunked feeds before parsing", async () => {
    const cancel = vi.fn();
    const chunk = new Uint8Array(1024 * 1024);
    const result = await fetchAllSources(async (url) => {
      if (String(url).includes("sspai.com")) {
        const body = new ReadableStream<Uint8Array>({
          pull(controller) { controller.enqueue(chunk); },
          cancel,
        });
        return new Response(body);
      }
      if (String(url).includes("producthunt.com")) return new Response(atomFeed("ph"));
      return new Response(null, { status: 503 });
    });
    expect(cancel).toHaveBeenCalled();
    expect(result.sourceHealth).toContainEqual(expect.objectContaining({ source: "sspai", status: "error", error: "Response exceeds 8 MiB" }));
    expect(result.sourceHealth).toContainEqual(expect.objectContaining({ source: "producthunt", status: "ok", itemCount: 1 }));
  });

  it("isolates a stalled source using a dedicated 6500ms signal", async () => {
    const original = AbortSignal.timeout.bind(AbortSignal);
    const timeout = vi.spyOn(AbortSignal, "timeout").mockImplementation(() => original(15));
    try {
      const result = await fetchAllSources(async (url, init) => {
        if ([sources.ithome, sources.baidu, sources.sspai].some(source => source.endpoints[0] === String(url))
          || String(url).endsWith("/topics/latest.json")) {
          const signal = init!.signal!;
          await new Promise<void>((_, reject) => {
            signal.throwIfAborted();
            signal.addEventListener("abort", () => reject(signal.reason), { once: true });
          });
        }
        if (String(url).endsWith("/topics/hot.json")) return Response.json([v2exPost(7, 12)]);
        if (String(url).includes("producthunt.com")) return new Response(atomFeed("ph"));
        return new Response(null, { status: 503 });
      });
      expect(timeout.mock.calls.filter(([ms]) => ms === 6500)).toHaveLength(Object.keys(sources).length - 1);
      for (const source of ["baidu", "ithome"]) {
        expect(result.sourceHealth).toContainEqual(expect.objectContaining({ source, status: "error", error: "Request timed out" }));
      }
      expect(result.sourceHealth).toContainEqual(expect.objectContaining({ source: "sspai", status: "error", error: "Request timed out" }));
      expect(result.sourceHealth).toContainEqual(expect.objectContaining({
        source: "v2ex", status: "degraded", itemCount: 1, error: "latest.json: Request timed out",
      }));
      expect(result.sourceHealth).toContainEqual(expect.objectContaining({ source: "producthunt", status: "ok", itemCount: 1 }));
    } finally {
      timeout.mockRestore();
    }
  });
});
