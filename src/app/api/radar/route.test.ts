import { afterEach, expect, it, vi } from "vitest";
import { GET } from "./route";
import { getRadar } from "@/lib/radar";

vi.mock("@/lib/radar", () => ({ getRadar: vi.fn() }));
afterEach(() => { vi.restoreAllMocks(); });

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
  expect(getRadar).toHaveBeenCalledWith(forced);
  expect(response.headers.get("cache-control")).toBe(policy);
  expect(response.headers.get("x-radar-cache")).toBe("miss");
  expect(await response.json()).toEqual({ dataMode: mode });
});
