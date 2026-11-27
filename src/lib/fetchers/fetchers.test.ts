import { describe, expect, it, vi } from "vitest";
import { fetchAllSources } from "./index";

const atomFeed = (id: string) => `<feed><entry><id>${id}</id><title>Feed entry</title><link href="/posts/${id}"/></entry></feed>`;

describe("multi-source fetch", () => {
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
    expect(sourceHealth).toHaveLength(6);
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
  });

  it("tries old Reddit per community after a failed or empty www feed", async () => {
    const paths: string[] = [];
    const fetcher = async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      if (!url.host.endsWith(".reddit.com")) return new Response(null, { status: 503 });
      paths.push(url.host + url.pathname);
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
      expect(paths.filter(path => path.includes(`/r/${name}/`))).toEqual([
        `www.reddit.com/r/${name}/hot.json`, `www.reddit.com/r/${name}/hot.rss`,
        `old.reddit.com/r/${name}/.rss`,
      ]);
    }
    expect(sourceHealth).toContainEqual(expect.objectContaining({
      source: "reddit", status: "degraded", itemCount: 5, error: expect.stringContaining("old.reddit.com RSS fallback"),
    }));
  });

  it("shares the original five-second deadline across all three Reddit attempts", async () => {
    const nativeTimeout = AbortSignal.timeout.bind(AbortSignal);
    const timeout = vi.spyOn(AbortSignal, "timeout").mockImplementation(ms => nativeTimeout(ms === 5000 ? 120 : 8));
    const finalSignals: AbortSignal[] = [];
    try {
      const result = await fetchAllSources(async (input, init) => {
        const url = new URL(String(input));
        if (!url.host.endsWith(".reddit.com")) return new Response(null, { status: 503 });
        const signal = init!.signal!;
        if (url.host === "old.reddit.com") finalSignals.push(signal);
        return new Promise<Response>((_, reject) => {
          signal.throwIfAborted();
          signal.addEventListener("abort", () => reject(signal.reason), { once: true });
        });
      });
      expect(finalSignals).toHaveLength(5);
      expect(new Set(finalSignals).size).toBe(1);
      expect(finalSignals[0].aborted).toBe(true);
      expect(timeout.mock.calls.filter(([ms]) => ms === 5000)).toHaveLength(6);
      expect(result.sourceHealth).toContainEqual(expect.objectContaining({
        source: "reddit", status: "error", error: expect.stringContaining("old.reddit.com RSS: Request timed out"),
      }));
    } finally {
      timeout.mockRestore();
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

  it("isolates a stalled source using a dedicated five-second signal", async () => {
    const original = AbortSignal.timeout.bind(AbortSignal);
    const timeout = vi.spyOn(AbortSignal, "timeout").mockImplementation(() => original(15));
    try {
      const result = await fetchAllSources(async (url, init) => {
        if (String(url).includes("sspai.com")) {
          const signal = init!.signal!;
          await new Promise<void>((_, reject) => {
            signal.throwIfAborted();
            signal.addEventListener("abort", () => reject(signal.reason), { once: true });
          });
        }
        if (String(url).includes("producthunt.com")) return new Response(atomFeed("ph"));
        return new Response(null, { status: 503 });
      });
      expect(timeout.mock.calls.filter(([ms]) => ms === 5000)).toHaveLength(6);
      expect(result.sourceHealth).toContainEqual(expect.objectContaining({ source: "sspai", status: "error", error: "Request timed out" }));
      expect(result.sourceHealth).toContainEqual(expect.objectContaining({ source: "producthunt", status: "ok", itemCount: 1 }));
    } finally {
      timeout.mockRestore();
    }
  });
});
