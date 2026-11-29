import { afterEach, describe, expect, it, vi } from "vitest";
import { assertRateLimit, clientIp, createRateLimiter, RateLimitError, rateLimitResponse, resetRateLimits } from "./rate-limit";

const request = (headers: Record<string, string> = {}) => new Request("https://example.test/api/ai/brief", { headers });

afterEach(() => {
  resetRateLimits();
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("client IP windows", () => {
  it.each([
    [{ "x-forwarded-for": "unknown, 198.51.100.4, 203.0.113.9", "x-real-ip": "192.0.2.1" }, "198.51.100.4"],
    [{ "x-forwarded-for": "bad, 192.0.2.1:3000, 2001:0DB8:0:0::A" }, "2001:db8::a"],
    [{ "x-forwarded-for": "fe80::1%eth0", "x-real-ip": "198.51.100.3" }, "198.51.100.3"],
    [{ "x-forwarded-for": "::FFFF:192.0.2.8" }, "192.0.2.8"],
    [{ "x-real-ip": "2001:db8::8" }, "2001:db8::8"],
    [{ "x-real-ip": "internal" }, "local"],
    [{}, "local"],
  ] as const)("picks and normalizes the first valid configured address in %j", (headers, expected) => {
    expect(clientIp(request(headers))).toBe(expected);
  });

  it("expires each attempt at its own boundary and never charges denied requests", () => {
    let now = 0;
    const limiter = createRateLimiter({ now: () => now });
    const consume = () => limiter.consume("brief", "192.0.2.1", { limit: 2, windowMs: 10_000 });
    expect(consume()).toEqual({ allowed: true });
    now = 4000;
    expect(consume()).toEqual({ allowed: true });
    now = 8500;
    expect(consume()).toEqual({ allowed: false, retryAfterSeconds: 2 });
    now = 9999;
    expect(consume()).toEqual({ allowed: false, retryAfterSeconds: 1 });
    now = 10_000;
    expect(consume()).toEqual({ allowed: true });
    expect(consume()).toEqual({ allowed: false, retryAfterSeconds: 4 });
    now = 14_000;
    expect(consume()).toEqual({ allowed: true });
  });

  it("isolates identical addresses by scope and distinct addresses by IP", () => {
    const limiter = createRateLimiter({ now: () => 10 });
    const policy = { limit: 1, windowMs: 60_000 };
    expect(limiter.consume("brief", "ip-1", policy).allowed).toBe(true);
    expect(limiter.consume("brief", "ip-1", policy).allowed).toBe(false);
    expect(limiter.consume("digest-intro", "ip-1", policy).allowed).toBe(true);
    expect(limiter.consume("brief", "ip-2", policy).allowed).toBe(true);
  });

  it("preserves active buckets at capacity and lazily reclaims expired entries", () => {
    let now = 1000;
    const limiter = createRateLimiter({ now: () => now, maxEntries: 2, cleanupIntervalMs: 30_000 });
    const policy = { limit: 1, windowMs: 4000 };
    expect(limiter.consume("brief", "first", policy).allowed).toBe(true);
    now = 2500;
    expect(limiter.consume("translate", "second", policy).allowed).toBe(true);
    expect(limiter.consume("translate", "third", policy)).toEqual({ allowed: false, retryAfterSeconds: 3 });
    expect(limiter.consume("brief", "first", policy).allowed).toBe(false);
    expect(limiter.size).toBe(2);
    now = 5000;
    expect(limiter.consume("translate", "third", policy).allowed).toBe(true);
    expect(limiter.size).toBe(2);
    now = 40_000;
    expect(limiter.consume("brief", "first", policy).allowed).toBe(true);
    expect(limiter.size).toBe(1);
  });

  it("honors valid environment overrides and emits a standard 429 response", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(100_000));
    vi.stubEnv("TRENDGAP_RATE_LIMIT_BRIEF", "1");
    vi.stubEnv("TRENDGAP_RATE_LIMIT_WINDOW_SECONDS", "10");
    assertRateLimit("brief", request({ "x-forwarded-for": "192.0.2.10" }));
    let response: Response | null = null;
    try { assertRateLimit("brief", request({ "x-real-ip": "::ffff:c000:20a" })); }
    catch (error) { response = rateLimitResponse(error); }
    expect(response?.status).toBe(429);
    expect(response?.headers.get("Retry-After")).toBe("10");
    expect(response?.headers.get("Cache-Control")).toBe("no-store");
    expect(await response?.json()).toEqual({ error: "请求过于频繁，请 10 秒后再试。", retryAfterSeconds: 10 });
    expect(rateLimitResponse(new Error("other"))).toBeNull();
    vi.advanceTimersByTime(10_000);
    expect(() => assertRateLimit("brief", request({ "x-real-ip": "192.0.2.10" }))).not.toThrow();
    resetRateLimits();
    expect(() => assertRateLimit("brief", request({ "x-real-ip": "192.0.2.10" }))).not.toThrow();
  });

  it.each([["brief", "BRIEF", 12], ["digest-intro", "DIGEST", 6], ["translate", "TRANSLATE", 30]] as const)(
    "uses the bounded default for %s when configuration is invalid", (scope, variable, limit) => {
      vi.stubEnv(`TRENDGAP_RATE_LIMIT_${variable}`, "100000000000000000000");
      vi.stubEnv("TRENDGAP_RATE_LIMIT_WINDOW_SECONDS", "-5");
      const call = () => assertRateLimit(scope, request());
      for (let i = 0; i < limit; i++) expect(call).not.toThrow();
      expect(call).toThrow(RateLimitError);
    },
  );
});
