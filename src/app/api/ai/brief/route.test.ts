import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { aiBrief } from "@/lib/ai-brief";
import { aiBriefStyles } from "@/lib/ai-brief-style";
import { assertRateLimit, RateLimitError, resetRateLimits } from "@/lib/rate-limit";
import { GET, POST } from "./route";

vi.mock("@/lib/ai-brief", () => ({ aiBrief: { read: vi.fn(), generate: vi.fn() } }));

const endpoint = "https://radar.example/api/ai/brief";
const input = {
  id: "hackernews:style-01", title: "How to build a SQLite search index", summary: "",
  sourceNames: ["Hacker News"], gapType: null, gapReason: "", relatedTitles: [],
};
const unavailable = { brief: null, provider: "none" } as const;

function json(body: unknown, extraHeaders: Record<string, string> = {}) {
  return new Request(endpoint, { method: "POST", headers: { "Content-Type": "application/json", ...extraHeaders }, body: JSON.stringify(body) });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(aiBrief.read).mockResolvedValue(unavailable);
  vi.mocked(aiBrief.generate).mockResolvedValue(unavailable);
});

afterEach(() => {
  resetRateLimits();
  vi.unstubAllEnvs();
});

describe("platform-specific AI brief requests", () => {
  it.each(aiBriefStyles)("reads or generates %s without changing the response shape", async style => {
    const query = new URLSearchParams({ id: input.id, style });
    const response = await GET(new Request(endpoint + "?" + query));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual(unavailable);
    expect(aiBrief.read).toHaveBeenCalledExactlyOnceWith(input.id, style);
    expect(aiBrief.generate).not.toHaveBeenCalled();

    const request = json({ ...input, style });
    const generated = await POST(request);
    expect(generated.status).toBe(200);
    expect(await generated.json()).toEqual(unavailable);
    expect(aiBrief.generate).toHaveBeenCalledExactlyOnceWith(input, style, request);
  });

  it.each([undefined, "unknown", "__proto__"])("uses the default style for missing or invalid input %s", async style => {
    const query = new URLSearchParams({ id: input.id });
    if (style !== undefined) query.set("style", style);
    const cached = { brief: { titles: ["旧稿"], angle: "旧稿切入角度", outline: [], factChecks: [] }, provider: "cache" as const };
    vi.mocked(aiBrief.read).mockResolvedValue(cached);

    const response = await GET(new Request(endpoint + "?" + query));
    expect(await response.json()).toEqual(cached);
    expect(aiBrief.read).toHaveBeenCalledExactlyOnceWith(input.id, "wechat");
    expect(aiBrief.generate).not.toHaveBeenCalled();

    const request = json({ ...input, style });
    const generated = await POST(request);
    expect(generated.status).toBe(200);
    expect(aiBrief.generate).toHaveBeenCalledExactlyOnceWith(input, "wechat", request);
  });

  it("returns cache-only results (including misses) after the caller exhausts its quota", async () => {
    vi.stubEnv("TRENDGAP_RATE_LIMIT_BRIEF", "1");
    const headers = { "X-Forwarded-For": "203.0.113.45" };
    assertRateLimit("brief", json({}, headers));
    const cached = { brief: { titles: ["旧稿"], angle: "旧稿切入角度", outline: [], factChecks: [] }, provider: "cache" as const };
    vi.mocked(aiBrief.read).mockResolvedValueOnce(cached);
    const hit = await POST(json({ id: input.id, style: "video", cacheOnly: true }, headers));
    const miss = await POST(json({ ...input, style: "jike", cacheOnly: true }, headers));
    expect(hit.status).toBe(200);
    expect(await hit.json()).toEqual(cached);
    expect(miss.status).toBe(200);
    expect(await miss.json()).toEqual(unavailable);
    expect(aiBrief.read).toHaveBeenNthCalledWith(1, input.id, "video");
    expect(aiBrief.read).toHaveBeenNthCalledWith(2, input.id, "jike");
    expect(aiBrief.generate).not.toHaveBeenCalled();
  });

  it("reads the four styles in one cache-only response after the caller exhausts its quota", async () => {
    vi.stubEnv("TRENDGAP_RATE_LIMIT_BRIEF", "1");
    const headers = { "X-Forwarded-For": "203.0.113.46" };
    assertRateLimit("brief", json({}, headers));
    const brief = { titles: ["旧稿"], angle: "旧稿切入角度", outline: [], factChecks: [] };
    vi.mocked(aiBrief.read).mockImplementation(async (_id, style) =>
      style === "wechat" || style === "video" ? { brief, provider: "cache" } : unavailable);
    const query = new URLSearchParams({ id: input.id, styles: "all" });
    const response = await GET(new Request(endpoint + "?" + query, { headers }));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ briefs: { wechat: brief, video: brief } });
    expect(vi.mocked(aiBrief.read).mock.calls).toEqual(aiBriefStyles.map(style => [input.id, style]));
    expect(aiBrief.generate).not.toHaveBeenCalled();
    expect((await GET(new Request(endpoint + "?id=bad%20id&styles=all"))).status).toBe(400);
    expect(aiBrief.read).toHaveBeenCalledTimes(4);
  });

  it("returns a localized 429 with an explicit Retry-After header", async () => {
    const request = json({ ...input, style: "wechat", cacheOnly: false }, { "X-Real-IP": "198.51.100.55" });
    vi.mocked(aiBrief.generate).mockRejectedValueOnce(new RateLimitError(73));
    const response = await POST(request);
    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("73");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ error: "请求过于频繁，请 73 秒后再试。", retryAfterSeconds: 73 });
    expect(aiBrief.generate).toHaveBeenCalledExactlyOnceWith(input, "wechat", request);
  });

  it("still rejects unsafe IDs, malformed source data and cross-site generation", async () => {
    expect((await GET(new Request(endpoint + "?id=bad%20id&style=video"))).status).toBe(400);
    expect((await POST(json({ ...input, sourceNames: [], style: "invalid" }))).status).toBe(400);
    expect((await POST(json({ ...input, extra: "unexpected", style: "video" }))).status).toBe(400);
    expect((await POST(json({ ...input, cacheOnly: "true" }))).status).toBe(400);
    expect((await POST(json({ id: input.id, cacheOnly: true, extra: "unexpected" }))).status).toBe(400);
    expect((await POST(json({ ...input, style: "video" }, { "sec-fetch-site": "cross-site" }))).status).toBe(403);
    expect(aiBrief.read).not.toHaveBeenCalled();
    expect(aiBrief.generate).not.toHaveBeenCalled();
  });
});
