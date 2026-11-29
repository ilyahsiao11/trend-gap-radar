import { afterEach, expect, it, vi } from "vitest";
import { GET } from "./route";
import { getRadar } from "@/lib/radar";

vi.mock("@/lib/radar", () => ({ getRadar: Object.assign(vi.fn(), { peek: vi.fn() }) }));
afterEach(() => { vi.restoreAllMocks(); vi.resetAllMocks(); });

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
  expect(getRadar).toHaveBeenCalledWith(forced, expect.any(Function));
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
