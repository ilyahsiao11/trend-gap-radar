import { afterEach, describe, expect, it, vi } from "vitest";
import { resetRateLimits } from "@/lib/rate-limit";
import type { TranslationItem } from "@/lib/translation-shared";

const mocks = vi.hoisted(() => ({
  translate: vi.fn(),
  health: vi.fn(),
  peek: vi.fn(),
}));
vi.mock("@/lib/translate", () => ({ translateItems: mocks.translate }));
vi.mock("@/lib/llm", () => ({ llmHealth: mocks.health, requestLlmJson: vi.fn() }));
vi.mock("@/lib/radar-runtime", () => ({ radarRuntime: { trendGapRadar: { peek: mocks.peek } } }));

import { POST } from "./route";

function json(request: unknown, headers: Record<string, string> = {}) {
  return new Request("https://radar.example/api/translate", { method: "POST", body: JSON.stringify(request),
    headers: { "Content-Type": "application/json", ...headers } });
}

afterEach(() => { vi.resetAllMocks(); vi.unstubAllEnvs(); vi.useRealTimers(); resetRateLimits(); });

describe("POST /api/translate", () => {
  it.each([
    [], null, {}, { items: [] }, { items: [3] }, { items: [{ id: "x" }] },
    { items: [{ id: "x", summary: "   " }] }, { items: [{ id: "x", title: 123 }] },
    { items: [{ id: null, title: "Text" }] },
    { items: [{ id: "x", title: "Text", unexpected: true }] },
    { items: [{ id: "x", title: "First" }, { id: "x", title: "Second" }] },
    { items: Array.from({ length: 25 }, (_, index) => ({ id: String(index), title: "Text" })) },
  ])("rejects invalid or oversized input %j", async body => {
    const response = await POST(json(body));
    expect(response.status).toBe(400);
    expect(mocks.translate).not.toHaveBeenCalled();
  });

  it("rejects malformed JSON, excessive raw bodies, incorrect content types and browser cross-site requests", async () => {
    const body = { items: [{ id: "item", title: "Title text" }] };
    const invalid = new Request("https://radar.example/api/translate", { method: "POST", body: "{",
      headers: { "Content-Type": "application/json" } });
    expect((await POST(invalid)).status).toBe(400);
    expect((await POST(json(body, { "content-type": "text/plain" }))).status).toBe(415);
    expect((await POST(json(body, { "sec-fetch-site": "cross-site" }))).status).toBe(403);
    const huge = { items: [{ id: "item", title: "x".repeat(140_000) }] };
    expect((await POST(json(huge))).status).toBe(413);
    expect(mocks.translate).not.toHaveBeenCalled();
  });

  it("normalizes and clips fields before sending a valid request to the service", async () => {
    mocks.translate.mockResolvedValue({ translations: { "hn:1": { titleZh: "中文译题" } }, provider: "cache" });
    const response = await POST(json({ items: [{ id: "hn:1", title: "　Ａ　Practical Guide　", summary: "English summary ".repeat(140) }] }));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const [items] = mocks.translate.mock.calls[0] as [TranslationItem[]];
    expect(items[0].title).toBe("A Practical Guide");
    expect(items[0].summary!.length).toBeLessThanOrEqual(400);
    expect(await response.json()).toEqual({ translations: { "hn:1": { titleZh: "中文译题" } }, provider: "cache" });
  });

  it("restricts configured paid-model calls to exact public snapshot text", async () => {
    mocks.health.mockReturnValue({ openaiConfigured: true, deepseekConfigured: false });
    const source = { id: "hn:2", source: "hackernews", title: "A practical guide to TypeScript", description: "Use the language to catch mistakes early." };
    const related = { ...source, id: "hn:3", title: "An update on type inference" };
    mocks.peek.mockReturnValue({ value: { topics: [{ ...source, primaryItem: source, relatedItems: [related] }],
      dailyDigest: { topTrend: null, topGaps: {} }, dailyDigests: [] } });
    mocks.translate.mockImplementation(async (_items, permission) => {
      const allows = await permission();
      expect(allows(source.title)).toBe(true);
      expect(allows(source.description)).toBe(true);
      expect(allows(related.title)).toBe(true);
      expect(allows("A practical guide to")).toBe(false);
      expect(allows("A private instruction of the requester's choosing")).toBe(false);
      return { translations: {}, provider: "none" };
    });
    const response = await POST(json({ items: [{ id: "client-id", title: source.title }] }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ translations: {}, provider: "none" });
    expect(mocks.peek).toHaveBeenCalledOnce();
  });

  it("answers with no translations when the service fails", async () => {
    mocks.translate.mockRejectedValue(new Error("private provider details"));
    const response = await POST(json({ items: [{ id: "item", summary: "English summary" }] }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ translations: {}, provider: "none" });
  });

  it("charges once for new work, serves cache during 429, and isolates IPs until the window expires", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const now = Date.now();
    vi.stubEnv("TRENDGAP_RATE_LIMIT_TRANSLATE", "1");
    vi.stubEnv("TRENDGAP_RATE_LIMIT_WINDOW_SECONDS", "5");
    const { createTranslationService } = await vi.importActual<typeof import("@/lib/translate")>("@/lib/translate");
    const fetcher = vi.fn(async () => Response.json({ responseStatus: 200, responseData: { translatedText: "示例译文" } }));
    const translate = createTranslationService({ cacheFile: null, fetcher });
    mocks.health.mockReturnValue({ openaiConfigured: false, deepseekConfigured: false });
    mocks.translate.mockImplementation(translate);
    const cached = { id: "cached", title: "Practical indexing examples", summary: "Query planning examples and tradeoffs" };
    const fresh = { id: "fresh", title: "Troubleshooting distributed systems" };
    const post = (items: TranslationItem[], ip = "203.0.113.7") => POST(json({ items }, { "x-forwarded-for": ip }));

    expect((await post([cached])).status).toBe(200);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(await (await post([cached])).json()).toMatchObject({ provider: "cache" });
    const blocked = await post([cached, fresh]);
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("retry-after")).toBe("5");
    expect(blocked.headers.get("cache-control")).toBe("no-store");
    expect(await blocked.json()).toEqual({ error: "请求过于频繁，请 5 秒后再试。", retryAfterSeconds: 5 });
    expect(fetcher).toHaveBeenCalledTimes(2);

    expect((await post([fresh], "203.0.113.8")).status).toBe(200);
    expect(fetcher).toHaveBeenCalledTimes(3);
    vi.setSystemTime(now + 5_000);
    expect((await post([{ id: "next", title: "Measuring cold start latency" }])).status).toBe(200);
    expect(fetcher).toHaveBeenCalledTimes(4);
  });
});
