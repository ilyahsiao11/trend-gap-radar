import { beforeEach, describe, expect, it, vi } from "vitest";
import { aiBrief } from "@/lib/ai-brief";
import { aiBriefStyles } from "@/lib/ai-brief-style";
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

describe("platform-specific AI brief requests", () => {
  it.each(aiBriefStyles)("reads or generates %s without changing the response shape", async style => {
    const query = new URLSearchParams({ id: input.id, style });
    const response = await GET(new Request(endpoint + "?" + query));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual(unavailable);
    expect(aiBrief.read).toHaveBeenCalledExactlyOnceWith(input.id, style);
    expect(aiBrief.generate).not.toHaveBeenCalled();

    const generated = await POST(json({ ...input, style }));
    expect(generated.status).toBe(200);
    expect(await generated.json()).toEqual(unavailable);
    expect(aiBrief.generate).toHaveBeenCalledExactlyOnceWith(input, style);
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

    const generated = await POST(json({ ...input, style }));
    expect(generated.status).toBe(200);
    expect(aiBrief.generate).toHaveBeenCalledExactlyOnceWith(input, "wechat");
  });

  it("still rejects unsafe IDs, malformed source data and cross-site generation", async () => {
    expect((await GET(new Request(endpoint + "?id=bad%20id&style=video"))).status).toBe(400);
    expect((await POST(json({ ...input, sourceNames: [], style: "invalid" }))).status).toBe(400);
    expect((await POST(json({ ...input, extra: "unexpected", style: "video" }))).status).toBe(400);
    expect((await POST(json({ ...input, style: "video" }, { "sec-fetch-site": "cross-site" }))).status).toBe(403);
    expect(aiBrief.read).not.toHaveBeenCalled();
    expect(aiBrief.generate).not.toHaveBeenCalled();
  });
});
