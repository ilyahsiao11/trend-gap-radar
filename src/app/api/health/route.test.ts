import { afterEach, expect, it, vi } from "vitest";
import { sources } from "@/config/sources";
import { CACHE_TTL_MS } from "@/lib/cache";
import { GET } from "./route";

const { fetchSources, archive } = vi.hoisted(() => ({ fetchSources: vi.fn(), archive: vi.fn() }));
vi.mock("@/lib/fetchers", () => ({ fetchAllSources: fetchSources }));
vi.mock("@/lib/archive", () => ({ createDigestArchive: () => archive }));
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

it("reports a cold, warm, and expired instance without fetching sources or touching the archive", async () => {
  const now = Date.parse("2026-11-27T12:00:00Z");
  vi.useFakeTimers();
  vi.setSystemTime(now);
  vi.stubEnv("OPENAI_API_KEY", undefined);
  vi.stubEnv("DEEPSEEK_API_KEY", undefined);

  const cold = GET();
  expect(cold.status).toBe(200);
  expect(cold.headers.get("cache-control")).toBe("no-store");
  expect(await cold.json()).toEqual({
    status: "ok", configuredSources: Object.keys(sources).length, cache: { warm: false, fetchedAt: null },
    ai: { openaiConfigured: false, deepseekConfigured: false },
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

it("only reports whether the model credentials are configured", async () => {
  vi.stubEnv("OPENAI_API_KEY", "test-private-openai");
  vi.stubEnv("DEEPSEEK_API_KEY", "test-private-deepseek");
  vi.stubEnv("OPENAI_BASE_URL", "https://private-gateway.example/v1");
  vi.stubEnv("DEEPSEEK_MODEL", "private-model");
  const body = await GET().text();
  expect(JSON.parse(body).ai).toEqual({ openaiConfigured: true, deepseekConfigured: true });
  expect(body).not.toContain("private");
});
