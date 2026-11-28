import { afterEach, describe, expect, it, vi } from "vitest";
import { subreddits } from "../../config/sources";
import { fetchAllSources } from "./index";
import { getRedditAccessToken, getRedditCredentials, invalidateRedditAccessToken, redditOAuthUserAgent } from "./reddit-oauth";

const credentials = { clientId: "mock-app", clientSecret: "mock-secret" };

const token = (value = "mock-token", ttl = 3600) =>
  Response.json({ access_token: value, token_type: "bearer", expires_in: ttl });

function pendingResponse() {
  let resolve!: (response: Response) => void;
  const promise = new Promise<Response>(complete => { resolve = complete; });
  return { promise, resolve };
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("Reddit application OAuth", () => {
  it("enables only when the server has both credentials", () => {
    vi.stubEnv("REDDIT_CLIENT_ID", " mock-app ");
    vi.stubEnv("REDDIT_CLIENT_SECRET", undefined);
    expect(getRedditCredentials()).toBeUndefined();
    vi.stubEnv("REDDIT_CLIENT_SECRET", "mock-secret");
    expect(getRedditCredentials()).toEqual(credentials);
    vi.stubEnv("REDDIT_CLIENT_ID", " ");
    expect(getRedditCredentials()).toBeUndefined();
  });

  it("uses a descriptive configured user agent and rejects header injection", () => {
    vi.stubEnv("REDDIT_USER_AGENT", " web:trend-gap-radar:v1.0 (by /u/demo) ");
    expect(redditOAuthUserAgent()).toBe("web:trend-gap-radar:v1.0 (by /u/demo)");
    vi.stubEnv("REDDIT_USER_AGENT", "web:trend-gap-radar\r\nInjected: yes");
    expect(redditOAuthUserAgent()).toBe("web:trend-gap-radar:v1.0 (public feed reader)");
  });

  it("sends the official form POST once for concurrent callers and caches its bearer token", async () => {
    const exchange = pendingResponse();
    const fetcher = vi.fn<typeof fetch>().mockReturnValue(exchange.promise);
    const signal = new AbortController().signal;
    const first = getRedditAccessToken(fetcher, credentials, signal);
    const second = getRedditAccessToken(fetcher, { ...credentials }, signal);
    expect(fetcher).toHaveBeenCalledTimes(1);
    const [url, options] = fetcher.mock.calls[0];
    expect(url).toBe("https://www.reddit.com/api/v1/access_token");
    expect(options).toMatchObject({
      method: "POST", cache: "no-store", redirect: "error", signal,
      headers: { Authorization: `Basic ${Buffer.from("mock-app:mock-secret").toString("base64")}` },
    });
    expect(String(options?.body)).toBe("grant_type=client_credentials");
    exchange.resolve(token());
    expect(await Promise.all([first, second])).toEqual(["mock-token", "mock-token"]);
    expect(await getRedditAccessToken(fetcher, credentials, signal)).toBe("mock-token");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("refreshes a token before expiry and ignores rejection of a superseded token", async () => {
    const now = vi.spyOn(Date, "now").mockReturnValue(100_000);
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(token("first", 100)).mockResolvedValueOnce(token("second", 100));
    const signal = new AbortController().signal;
    expect(await getRedditAccessToken(fetcher, credentials, signal)).toBe("first");
    now.mockReturnValue(189_999);
    expect(await getRedditAccessToken(fetcher, credentials, signal)).toBe("first");
    now.mockReturnValue(190_000);
    expect(await getRedditAccessToken(fetcher, credentials, signal)).toBe("second");
    invalidateRedditAccessToken(fetcher, "first");
    expect(await getRedditAccessToken(fetcher, credentials, signal)).toBe("second");
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("replaces the cache when credentials change or the current token is refused", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(token("first"))
      .mockResolvedValueOnce(token("changed"))
      .mockResolvedValueOnce(token("renewed"));
    const signal = new AbortController().signal;
    const rotatedCredentials = { ...credentials, clientSecret: "rotated" };
    expect(await getRedditAccessToken(fetcher, credentials, signal)).toBe("first");
    expect(await getRedditAccessToken(fetcher, rotatedCredentials, signal)).toBe("changed");
    invalidateRedditAccessToken(fetcher, "changed");
    expect(await getRedditAccessToken(fetcher, rotatedCredentials, signal)).toBe("renewed");
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it("lets a joined caller stop waiting without cancelling another caller's exchange", async () => {
    const exchange = pendingResponse();
    const fetcher = vi.fn<typeof fetch>().mockReturnValue(exchange.promise);
    const controller = new AbortController();
    const first = getRedditAccessToken(fetcher, credentials, new AbortController().signal);
    const second = getRedditAccessToken(fetcher, credentials, controller.signal);
    controller.abort();
    await expect(second).rejects.toMatchObject({ name: "AbortError" });
    exchange.resolve(token());
    await expect(first).resolves.toBe("mock-token");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("does not perform a token request after an already aborted deadline", async () => {
    const controller = new AbortController();
    controller.abort();
    const fetcher = vi.fn<typeof fetch>();
    await expect(getRedditAccessToken(fetcher, credentials, controller.signal)).rejects.toMatchObject({ name: "AbortError" });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it.each([
    { access_token: "sensitive", token_type: "bearer" },
    { access_token: "sensitive", token_type: "bearer", expires_in: 0 },
    { access_token: "sensitive", token_type: "basic", expires_in: 3600 },
    { access_token: "sensitive\r\nHeader: value", token_type: "bearer", expires_in: 3600 },
  ])("rejects malformed token payload %# and retries the next time", async payload => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json(payload)).mockResolvedValueOnce(token());
    const signal = new AbortController().signal;
    await expect(getRedditAccessToken(fetcher, credentials, signal)).rejects.toThrow("Invalid Reddit OAuth token response");
    expect(await getRedditAccessToken(fetcher, credentials, signal)).toBe("mock-token");
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("excludes sensitive text supplied by the upstream or HTTP client from errors", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response("mock-secret", { status: 403 }))
      .mockRejectedValueOnce(new Error("mock-secret"))
      .mockResolvedValueOnce(new Response("unparseable mock-secret"));
    const signal = new AbortController().signal;
    await expect(getRedditAccessToken(fetcher, credentials, signal)).rejects.toThrow(/^Reddit OAuth token HTTP 403$/);
    await expect(getRedditAccessToken(fetcher, credentials, signal)).rejects.toThrow(/^Reddit OAuth token request failed$/);
    await expect(getRedditAccessToken(fetcher, credentials, signal)).rejects.toThrow(/^Invalid Reddit OAuth token response$/);
  });
});

describe("Reddit OAuth source integration", () => {
  function configure() {
    vi.stubEnv("REDDIT_CLIENT_ID", credentials.clientId);
    vi.stubEnv("REDDIT_CLIENT_SECRET", credentials.clientSecret);
    vi.stubEnv("REDDIT_USER_AGENT", "web:trend-gap-radar:v1.0 (by /u/demo)");
  }

  function listing(name: string) {
    return Response.json({ data: { children: [{ data: {
      id: name, title: `A post about ${name}`, permalink: `/r/${name}/comments/abc123/owned_post/`,
      selftext: "A public post.", score: 37, num_comments: 12, created_utc: 1_740_000_001,
      link_flair_text: "Research",
    } }] } });
  }

  it("prefers all five authenticated hot listings and maps Reddit source items", async () => {
    configure();
    const timeout = vi.spyOn(AbortSignal, "timeout");
    const fetcher = vi.fn<typeof fetch>(async input => {
      const url = new URL(String(input));
      if (url.pathname === "/api/v1/access_token") return token();
      if (url.hostname === "oauth.reddit.com") return listing(url.pathname.split("/")[2]);
      return new Response("", { status: 503 });
    });
    const { items, sourceHealth } = await fetchAllSources(fetcher);
    expect(sourceHealth.find(({ source }) => source === "reddit")).toMatchObject({ status: "ok", itemCount: subreddits.length });
    expect(items).toHaveLength(subreddits.length);
    expect(items[0]).toMatchObject({
      source: "reddit", id: "reddit:t3_SideProject", title: "A post about SideProject",
      url: "https://www.reddit.com/r/SideProject/comments/abc123/owned_post/",
      description: "A public post.", points: 37, comments: 12, tags: ["SideProject", "Research"],
    });
    expect(timeout).toHaveBeenCalledWith(4500);
    const listingCalls = fetcher.mock.calls.filter(([url]) => String(url).startsWith("https://oauth.reddit.com"));
    expect(listingCalls.map(([url]) => String(url))).toEqual(subreddits.map(name => `https://oauth.reddit.com/r/${name}/hot?limit=25&raw_json=1`));
    for (const [, options] of listingCalls) {
      const headers = new Headers(options?.headers);
      expect(headers.get("Authorization")).toBe("Bearer mock-token");
      expect(headers.get("User-Agent")).toBe("web:trend-gap-radar:v1.0 (by /u/demo)");
      expect(options?.signal).toBeInstanceOf(AbortSignal);
    }
    expect(fetcher.mock.calls.filter(([url]) => String(url).startsWith("https://www.reddit.com") && !String(url).includes("/api/v1/access_token"))).toHaveLength(0);
    await fetchAllSources(fetcher);
    expect(fetcher.mock.calls.filter(([url]) => String(url).endsWith("/api/v1/access_token"))).toHaveLength(1);
  });

  it("preserves the anonymous timeout and listing format with only one credential", async () => {
    configure();
    vi.stubEnv("REDDIT_CLIENT_SECRET", undefined);
    const timeout = vi.spyOn(AbortSignal, "timeout");
    const fetcher = vi.fn<typeof fetch>(async input => {
      const url = new URL(String(input));
      if (url.hostname === "www.reddit.com" && url.pathname.endsWith("/hot.json")) return listing(url.pathname.split("/")[2]);
      return new Response("", { status: 503 });
    });
    const { sourceHealth } = await fetchAllSources(fetcher);
    expect(sourceHealth.find(({ source }) => source === "reddit")?.itemCount).toBe(subreddits.length);
    expect(timeout).toHaveBeenCalledWith(2200);
    expect(timeout).not.toHaveBeenCalledWith(4500);
    expect(fetcher.mock.calls.some(([url]) => /\/api\/v1\/access_token|oauth\.reddit\.com/u.test(String(url)))).toBe(false);
  });

  it("invalidates a rejected bearer while preserving successful community items and anonymous fallback", async () => {
    configure();
    const rejectedName = subreddits[1];
    let exchangeCount = 0;
    const fetcher = vi.fn<typeof fetch>(async (input, options) => {
      const url = new URL(String(input));
      const name = url.pathname.split("/")[2];
      if (url.pathname === "/api/v1/access_token") return token(`mock-token-${++exchangeCount}`);
      if (url.hostname === "oauth.reddit.com") {
        const firstToken = new Headers(options?.headers).get("Authorization") === "Bearer mock-token-1";
        return name === rejectedName && firstToken ? new Response("mock-token-1", { status: 401 }) : listing(name);
      }
      if (url.hostname === "www.reddit.com" && url.pathname.endsWith("/hot.json")) return listing(name);
      return new Response("", { status: 503 });
    });
    const first = await fetchAllSources(fetcher);
    const health = first.sourceHealth.find(({ source }) => source === "reddit");
    expect(health).toMatchObject({ status: "degraded", itemCount: subreddits.length });
    expect(health?.error).not.toContain("mock-token");
    expect(exchangeCount).toBe(1);
    const anonymousCalls = fetcher.mock.calls.filter(([url]) => String(url).startsWith("https://www.reddit.com/r/"));
    expect(anonymousCalls).toHaveLength(1);
    expect(String(anonymousCalls[0][0])).toContain(`/r/${rejectedName}/`);
    expect(new Headers(anonymousCalls[0][1]?.headers).get("Authorization")).toBeNull();
    const next = await fetchAllSources(fetcher);
    expect(next.sourceHealth.find(({ source }) => source === "reddit")).toMatchObject({ status: "ok", itemCount: subreddits.length });
    expect(exchangeCount).toBe(2);
  });
});
