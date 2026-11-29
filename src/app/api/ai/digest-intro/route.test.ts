import { beforeEach, describe, expect, it, vi } from "vitest";
import { aiDigest } from "@/lib/ai-digest";
import { RateLimitError } from "@/lib/rate-limit";
import { GET, POST } from "./route";

vi.mock("@/lib/ai-digest", () => ({ aiDigest: { read: vi.fn(), generate: vi.fn() } }));

const endpoint = "https://radar.example/api/ai/digest-intro";
const date = "2026-11-30";
const cached = { intro: "今日已有可阅读的主编导语。", provider: "cache" } as const;

function json(body: unknown, extraHeaders: Record<string, string> = {}) {
  return new Request(endpoint, {
    method: "POST", headers: { "Content-Type": "application/json", ...extraHeaders }, body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(aiDigest.read).mockResolvedValue(cached);
  vi.mocked(aiDigest.generate).mockResolvedValue(cached);
});

describe("AI digest introduction requests", () => {
  it("keeps GET cache-only, regardless of query flags", async () => {
    const response = await GET(new Request(endpoint + `?date=${date}&force=true`));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual(cached);
    expect(aiDigest.read).toHaveBeenCalledExactlyOnceWith(date);
    expect(aiDigest.generate).not.toHaveBeenCalled();
  });

  it.each([undefined, false, true])("accepts explicit boolean force %s and defaults to cached generation", async force => {
    const request = json({ date, force });
    const response = await POST(request);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(cached);
    expect(aiDigest.generate).toHaveBeenCalledExactlyOnceWith(date, force ?? false, request);
  });

  it("exposes 429 and Retry-After for new or forced generation, while GET stays cache-only", async () => {
    for (const force of [false, true]) {
      vi.mocked(aiDigest.generate).mockRejectedValueOnce(new RateLimitError(52));
      const response = await POST(json({ date, force }));
      expect(response.status).toBe(429);
      expect(response.headers.get("retry-after")).toBe("52");
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(await response.json()).toEqual({ error: "请求过于频繁，请 52 秒后再试。", retryAfterSeconds: 52 });
    }
    const cachedResponse = await GET(new Request(endpoint + `?date=${date}`));
    expect(cachedResponse.status).toBe(200);
    expect(await cachedResponse.json()).toEqual(cached);
    expect(aiDigest.generate).toHaveBeenCalledTimes(2);
  });

  it.each([
    { date, force: "true" }, { date, force: 1 }, { date, force: null }, { date, force: {} },
    { date, force: true, extra: "unexpected" }, { date: "2026-02-30", force: true },
  ])("rejects invalid generation fields %j", async body => {
    expect((await POST(json(body))).status).toBe(400);
    expect(aiDigest.generate).not.toHaveBeenCalled();
  });

  it("rejects cross-site force requests before any generation", async () => {
    expect((await POST(json({ date, force: true }, { "sec-fetch-site": "cross-site" }))).status).toBe(403);
    expect(aiDigest.generate).not.toHaveBeenCalled();
  });
});
