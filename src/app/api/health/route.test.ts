import { afterEach, expect, it, vi } from "vitest";
import { sources } from "@/config/sources";
import { CACHE_TTL_MS } from "@/lib/cache";
import { GET } from "./route";

const { fetchSources, archive } = vi.hoisted(() => ({ fetchSources: vi.fn(), archive: vi.fn() }));
vi.mock("@/lib/fetchers", () => ({ fetchAllSources: fetchSources }));
vi.mock("@/lib/archive", () => ({ createDigestArchive: () => archive }));
afterEach(() => { vi.useRealTimers(); });

it("reports a cold, warm, and expired instance without fetching sources or touching the archive", async () => {
  const now = Date.parse("2026-11-27T12:00:00Z");
  vi.useFakeTimers();
  vi.setSystemTime(now);

  const cold = GET();
  expect(cold.status).toBe(200);
  expect(cold.headers.get("cache-control")).toBe("no-store");
  expect(await cold.json()).toEqual({
    status: "ok", configuredSources: Object.keys(sources).length, cache: { warm: false, fetchedAt: null },
  });
  expect(fetchSources).not.toHaveBeenCalled();
  expect(archive).not.toHaveBeenCalled();

  const { getRadar } = await import("@/lib/radar");
  fetchSources.mockResolvedValue({ items: [], sourceHealth: [] });
  archive.mockImplementation(async day => ({ dailyDigest: day, dailyDigests: [], archiveStorage: "memory" }));
  const { value } = await getRadar();
  expect((await GET().json()).cache).toEqual({ warm: true, fetchedAt: value.fetchedAt });
  vi.setSystemTime(now + CACHE_TTL_MS);
  expect((await GET().json()).cache).toEqual({ warm: false, fetchedAt: value.fetchedAt });
  expect(fetchSources).toHaveBeenCalledTimes(1);
  expect(archive).toHaveBeenCalledTimes(1);
});
