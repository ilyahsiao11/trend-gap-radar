import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as getBrief, POST as postBrief } from "./brief/route";
import { GET as getIntro, POST as postIntro } from "./digest-intro/route";

const brief = {
  id: "4a8b8dcf3012cffa",
  title: "如何为 SQLite 索引做基准？",
  summary: "比较有无索引的查询耗时。",
  sourceNames: ["Hacker News"],
  gapType: "tutorial",
  gapReason: "给读者一组能复现的查询测量步骤。",
  relatedTitles: [],
};
const dated = { date: "2026-11-28" };
const base = "https://radar.example/api/ai/";

function post(route: string, body: string, headers: Record<string, string> = {}) {
  return new Request(base + route, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body,
  });
}

beforeEach(() => {
  vi.stubEnv("OPENAI_API_KEY", undefined);
  vi.stubEnv("DEEPSEEK_API_KEY", undefined);
});
afterEach(() => { vi.unstubAllEnvs(); });

describe("on-demand AI generation routes", () => {
  it("checks cache only on GET and returns harmless empty responses when keys are absent", async () => {
    const fetcher = vi.spyOn(globalThis, "fetch");
    try {
      const briefGet = await getBrief(new Request(base + "brief?id=" + brief.id));
      const introGet = await getIntro(new Request(base + "digest-intro?date=" + dated.date));
      const briefPost = await postBrief(post("brief", JSON.stringify(brief)));
      const introPost = await postIntro(post("digest-intro", JSON.stringify(dated)));
      for (const reply of [briefGet, briefPost]) {
        expect(reply.status).toBe(200);
        expect(reply.headers.get("cache-control")).toBe("no-store");
        expect(await reply.json()).toEqual({ brief: null, provider: "none" });
      }
      for (const reply of [introGet, introPost]) {
        expect(reply.status).toBe(200);
        expect(reply.headers.get("cache-control")).toBe("no-store");
        expect(await reply.json()).toEqual({ intro: null, provider: "none" });
      }
      expect(fetcher).not.toHaveBeenCalled();
    } finally {
      fetcher.mockRestore();
    }
  });

  it.each([null, [], { id: brief.id }, { ...brief, title: " " },
    { ...brief, sourceNames: [] }, { ...brief, sourceNames: [8] },
    { ...brief, unknown: "field" }, { ...brief, id: "<img>" }, { ...brief, gapType: true },
    { ...brief, relatedTitles: ["x".repeat(321)] },
  ])("rejects invalid brief payload %j", async payload => {
    expect((await postBrief(post("brief", JSON.stringify(payload)))).status).toBe(400);
  });

  it.each([null, { date: "2026-11-31" }, { ...dated, sourceNames: ["Hacker News"] }, { date: 1 }])(
    "rejects invalid digest date payload %j", async payload => {
      expect((await postIntro(post("digest-intro", JSON.stringify(payload)))).status).toBe(400);
    },
  );

  it("validates GET query parameters and stream/request limits", async () => {
    expect((await getBrief(new Request(base + "brief?id=%3Cimg%3E"))).status).toBe(400);
    expect((await getIntro(new Request(base + "digest-intro?date=2026-02-29"))).status).toBe(400);
    expect((await postIntro(post("digest-intro", JSON.stringify(dated), { "content-type": "text/plain" }))).status).toBe(415);
    expect((await postBrief(post("brief", JSON.stringify(brief), { "sec-fetch-site": "cross-site" }))).status).toBe(403);
    expect((await postBrief(post("brief", JSON.stringify({ ...brief, summary: "中".repeat(7000) })))).status).toBe(413);
    expect((await postIntro(post("digest-intro", JSON.stringify(dated), { "content-length": "60000" }))).status).toBe(413);
    expect((await postBrief(post("brief", "{malformed"))).status).toBe(400);
  });

  it("accepts all permitted fields at their full UTF-8 limits", async () => {
    const payload = {
      ...brief, title: "中".repeat(320), summary: "中".repeat(1200), gapReason: "中".repeat(1200),
      sourceNames: Array(16).fill("中".repeat(80)), relatedTitles: Array(5).fill("中".repeat(320)),
    };
    expect((await postBrief(post("brief", JSON.stringify(payload)))).status).toBe(200);
  });
});
