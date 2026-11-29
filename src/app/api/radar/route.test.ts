import { afterEach, expect, it, vi } from "vitest";
import { GET } from "./route";
import { getRadar } from "@/lib/radar";
import { assertRateLimit, RateLimitError, resetRateLimits } from "@/lib/rate-limit";

vi.mock("@/lib/radar", () => ({ getRadar: Object.assign(vi.fn(), { peek: vi.fn() }) }));
afterEach(() => { vi.restoreAllMocks(); vi.resetAllMocks(); vi.unstubAllEnvs(); resetRateLimits(); });

it.each([
  ["", false, "live", "public, max-age=0, s-maxage=900, must-revalidate"],
  ["?refresh=1", true, "live", "no-store"],
  ["?refresh=0", false, "stale", "no-store"],
] as const)("returns an explicit cache policy for %s %s %s", async (query, forced, mode, policy) => {
  vi.spyOn(Date, "now").mockReturnValue(1000);
  vi.mocked(getRadar, { partial: true, deep: true }).mockResolvedValue({
    value: { dataMode: mode }, status: "miss", expiresAt: 901000,
  });
  const response = await GET(new Request("http://localhost/api/radar" + query));
  expect(getRadar).toHaveBeenCalledWith(forced, expect.any(Function), { client: "local", beforeRequest: expect.any(Function) });
  expect(response.headers.get("cache-control")).toBe(policy);
  expect(response.headers.get("x-radar-cache")).toBe("miss");
  expect(await response.json()).toEqual({ dataMode: mode });
});

it("keeps an unfinished semantic refinement out of shared caches", async () => {
  vi.mocked(getRadar, { partial: true, deep: true }).mockResolvedValue({
    value: { dataMode: "live", semanticPending: true }, status: "miss", expiresAt: Date.now() + 900000,
  });
  const response = await GET(new Request("http://localhost/api/radar"));
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(await response.json()).toMatchObject({ semanticPending: true });
});

it("associates the optional background quota with the requesting IP and still serves the rule snapshot", async () => {
  vi.stubEnv("TRENDGAP_RATE_LIMIT_SEMANTIC", "1");
  const request = new Request("http://localhost/api/radar?refresh=1", { headers: { "X-Forwarded-For": "203.0.113.7" } });
  assertRateLimit("semantic-cluster", request);
  vi.mocked(getRadar, { partial: true, deep: true }).mockResolvedValue({
    value: { dataMode: "live", semanticPending: true }, status: "miss", expiresAt: Date.now() + 900000,
  });
  const response = await GET(request);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ dataMode: "live", semanticPending: true });
  const [, , limit] = vi.mocked(getRadar).mock.calls[0];
  expect(limit?.client).toBe("203.0.113.7");
  expect(() => limit?.beforeRequest()).toThrow(RateLimitError);
});

it.each([
  ["snapshot-time", true, 202],
  ["snapshot-time", undefined, 200],
  ["another-snapshot-time", undefined, 204],
] as const)("polls a cached snapshot without fetching sources (%s, pending %s)", async (id, pending, status) => {
  const value = { fetchedAt: "snapshot-time", semanticPending: pending };
  vi.mocked(getRadar.peek, { partial: true, deep: true }).mockReturnValue({ value, expiresAt: Date.now() + 900000 });
  const response = await GET(new Request("http://localhost/api/radar?semantic=" + id));
  expect(response.status).toBe(status);
  expect(response.headers.get("cache-control")).toBe("no-store");
  if (status === 200) expect(await response.json()).toEqual({ fetchedAt: id });
  expect(getRadar).not.toHaveBeenCalled();
});
