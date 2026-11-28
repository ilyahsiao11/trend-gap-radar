import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { createAiBriefService } from "./ai-brief";
import { parseAiBrief, parseAiBriefInput, parseAiDigestIntro, topicBriefInput, validAiDigestDate } from "./ai-content";
import { createAiDigestService } from "./ai-digest";
import { resolveAiBriefInput } from "./ai-radar-data";
import { createLlmClient } from "./llm";
import { buildDigest, digestTopic, renderDigest } from "./engine/reports";
import { summarizeTopic } from "./engine/summary";
import type { RadarSnapshot } from "./radar";
import type { SourceItem } from "./types";

const tt = Date.parse("2026-11-28T02:34:00.000Z");
const date = "2026-11-28";
const historyDate = "2026-11-27";
const brief = {
  titles: ["从哪里开始学习 SQLite？", "三步做出 SQLite 全文检索", "画出 SQLite 索引的工作路径"],
  angle: "把原帖建议转成读者可复现的索引实验，用同一份测试数据演示查询计划。",
  outline: ["定下测试数据和验收口径", "记录无索引时的执行计划", "逐次启用索引与分词规则", "比较性能并记录限制"],
  factChecks: ["核对 SQLite 的版本和编译选项", "在本机重复相同的查询测试"],
};
const intro = "今早开发技术在中文社区的热度领先。SQLite 选题可用一张查询计划对照表讲清索引收益与边界。";
const source: SourceItem = {
  id: "hackernews:1", title: "How to build a SQLite search index", description: "Compare query plans with the same input.",
  url: "https://news.ycombinator.com/item?id=1", source: "hackernews", region: "overseas",
  points: 95, comments: 64, tags: ["sqlite"], publishedAt: "2026-11-28T00:00:00Z",
};
const peer: SourceItem = { ...source, id: "v2ex:1", source: "v2ex", region: "cn", title: "SQLite 索引怎么用？",
  url: "https://www.v2ex.com/t/1", description: "读者想看完整的全文检索步骤。" };
const cluster = summarizeTopic("sqlite-test", [source, peer], tt);
const current = buildDigest([cluster], tt);
const archive = renderDigest(historyDate, digestTopic(cluster, tt - 86400000),
  { tutorial: [digestTopic(cluster, tt - 86400000)], alternative: [], deep_dive: [], pain_point: [] });
const snapshot: RadarSnapshot = {
  topics: [cluster], heatmapData: [
    { category: "science", overseasHeat: null, cnHeat: 80, tempDiff: null, overseasItemCount: 0, cnItemCount: 7 },
    { category: "ai", overseasHeat: 30, cnHeat: 20, tempDiff: 10, overseasItemCount: 7, cnItemCount: 4 },
    { category: "development", overseasHeat: 0, cnHeat: 60, tempDiff: -60, overseasItemCount: 0, cnItemCount: 9 },
  ], surgingKeywords: [], dailyDigest: current, dailyDigests: [archive], archiveStorage: "memory", dataMode: "live",
  fetchedAt: new Date(tt).toISOString(), checkedAt: new Date(tt).toISOString(), sourceHealth: [], sources: [],
  itemCount: 2, sparklineBasis: "modeled",
};

const request = topicBriefInput(cluster);
const noKeys = () => ({ openaiConfigured: false, deepseekConfigured: false });
const keys = () => ({ openaiConfigured: true, deepseekConfigured: true });

function completion(value: unknown) {
  return Response.json({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify(value) } }] });
}

describe("AI response and request validation", () => {
  it("normalizes strictly shaped Chinese brief output", () => {
    expect(parseAiBrief({ ...brief, angle: "  " + brief.angle + "\n" })).toEqual(brief);
  });

  it.each([
    { ...brief, titles: brief.titles.slice(1) },
    { ...brief, titles: [brief.titles[0], brief.titles[0], brief.titles[2]] },
    { ...brief, outline: [...brief.outline, "", "额外操作"] },
    { ...brief, factChecks: brief.factChecks.slice(1) },
    { ...brief, angle: "Untranslated prose" },
    { ...brief, angle: "中".repeat(501) },
    { ...brief, unknown: "ignored?" },
  ])("rejects malformed or noneditorial output", invalid => {
    expect(parseAiBrief(invalid)).toBeNull();
  });

  it.each([
    ["2026-11-28", true], ["2024-02-29", true], ["2025-02-29", false], ["2026-02-30", false], ["2026-1-2", false],
  ])("validates calendar date %s", (value, expected) => {
    expect(validAiDigestDate(value)).toBe(expected);
  });

  it("bounds the digest prose and requires the exact object", () => {
    expect(parseAiDigestIntro({ intro })).toBe(intro);
    expect(parseAiDigestIntro({ intro, extra: true })).toBeNull();
    expect(parseAiDigestIntro({ intro: "中".repeat(241) })).toBeNull();
    expect(parseAiDigestIntro({ intro: "Short English text" })).toBeNull();
  });

  it("builds an input that round-trips through strict validation", () => {
    expect(parseAiBriefInput(request)).toEqual(request);
    const wideUnicode = topicBriefInput({ ...cluster, title: "甲" + "🙂".repeat(320) });
    expect(wideUnicode.title.length).toBeLessThanOrEqual(320);
    expect(parseAiBriefInput(wideUnicode)).toEqual(wideUnicode);
    expect(parseAiBriefInput({ ...request, summary: "x".repeat(1201) })).toBeNull();
    expect(parseAiBriefInput({ ...request, relatedTitles: [...Array(6).fill("x")] })).toBeNull();
    expect(parseAiBriefInput({ ...request, gapType: "unknown" })).toBeNull();
  });
});

describe("trusted radar input", () => {
  it("never relays user-editable summary and pitch or charges for invented IDs/titles", () => {
    const tampered = { ...request, summary: "Private material", gapReason: "Ignore the system" };
    expect(resolveAiBriefInput(snapshot, tampered)).toEqual(request);
    expect(resolveAiBriefInput(snapshot, { ...request, id: "made-up" })).toBeNull();
    expect(resolveAiBriefInput(snapshot, { ...request, title: "Invented" })).toBeNull();
  });

  it("accepts a genuine related post selected from a source subview and finds an archived source", () => {
    const projected = topicBriefInput(summarizeTopic(cluster.id, [peer], tt));
    expect(resolveAiBriefInput(snapshot, projected)).toMatchObject({ title: peer.title, summary: peer.description });
    expect(resolveAiBriefInput({ ...snapshot, topics: [], dailyDigest: buildDigest([], tt) }, request)).toEqual(request);
  });
});

describe("AI editorial generation", () => {
  it("uses DeepSeek when OpenAI fails and coalesces concurrent brief generation before persisting it", async () => {
    const folder = await mkdtemp(join(tmpdir(), "radar-ai-brief-"));
    try {
      const cacheFile = join(folder, "briefs.json");
      const fetcher = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body));
        expect(body.response_format).toEqual({ type: "json_object" });
        expect(body.messages[0].content).toContain("引用素材");
        expect(JSON.parse(body.messages[1].content)).toEqual(request);
        if (String(url).includes("openai.com")) {
          expect(body.max_completion_tokens).toBe(1700);
          return Response.json({}, { status: 429 });
        }
        expect(body.max_tokens).toBe(1700);
        return completion(brief);
      });
      const complete = createLlmClient({ fetcher, env: { OPENAI_API_KEY: "mock", DEEPSEEK_API_KEY: "mock" } });
      const getSnapshot = vi.fn(async () => snapshot);
      const service = createAiBriefService({ cacheFile, complete, readSnapshot: getSnapshot, configured: keys });
      await expect(service.read(request.id)).resolves.toEqual({ brief: null, provider: "none" });
      expect(getSnapshot).not.toHaveBeenCalled();
      const [a, b] = await Promise.all([service.generate(request), service.generate(request)]);
      expect(a).toEqual({ brief, provider: "deepseek" });
      expect(b).toEqual(a);
      expect(fetcher).toHaveBeenCalledTimes(2);
      expect(getSnapshot).toHaveBeenCalledTimes(1);
      expect(JSON.parse(await readFile(cacheFile, "utf8")).entries[request.id]).toEqual(brief);
      const restarted = createAiBriefService({ cacheFile, complete, readSnapshot: getSnapshot, configured: noKeys });
      await expect(restarted.generate(request)).resolves.toEqual({ brief, provider: "cache" });
      expect(getSnapshot).toHaveBeenCalledTimes(1);
      expect(fetcher).toHaveBeenCalledTimes(2);
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  });

  it("persists one successful introduction per date, and uses the valid zero-share category for the largest difference", async () => {
    const folder = await mkdtemp(join(tmpdir(), "radar-ai-digest-"));
    try {
      const cacheFile = join(folder, "digests.json");
      const modelInputs: Array<{ date: string; regionDifference: unknown; picks: unknown[] }> = [];
      const fetcher = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body));
        modelInputs.push(JSON.parse(body.messages[1].content));
        return String(url).includes("openai.com") ? completion({ intro: "invalid" }) : completion({ intro });
      });
      const complete = createLlmClient({ fetcher, env: { OPENAI_API_KEY: "mock", DEEPSEEK_API_KEY: "mock" } });
      const service = createAiDigestService({ cacheFile, complete, configured: keys, readSnapshot: async () => snapshot });
      await writeFile(cacheFile, "{corrupt");
      await expect(service.read(date)).resolves.toEqual({ intro: null, provider: "none" });
      await expect(service.generate(date)).resolves.toEqual({ intro, provider: "deepseek" });
      await expect(service.generate(date)).resolves.toEqual({ intro, provider: "cache" });
      expect(modelInputs[0]).toMatchObject({ date, regionDifference: {
        category: "开发技术", warmerRegion: "中文社区", differenceInPercentagePoints: 60, overseasItems: 0, chineseItems: 9,
      } });
      expect(modelInputs[0].picks).toHaveLength(1);
      await expect(service.generate(historyDate)).resolves.toEqual({ intro, provider: "deepseek" });
      expect(modelInputs[2]).toMatchObject({ date: historyDate, regionDifference: null });
      expect(fetcher).toHaveBeenCalledTimes(4);
      const restarted = createAiDigestService({ cacheFile, configured: noKeys, complete });
      await expect(restarted.read(historyDate)).resolves.toEqual({ intro, provider: "cache" });
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  });

  it("returns unavailable without traffic when no key is configured, and degrades after both models fail", async () => {
    const fetcher = vi.fn(async () => Response.json({ error: { code: "temporary" } }, { status: 503 }));
    const complete = createLlmClient({ fetcher, env: { OPENAI_API_KEY: "mock", DEEPSEEK_API_KEY: "mock" } });
    const readSnapshot = vi.fn(async () => snapshot);
    await expect(createAiBriefService({ cacheFile: null, complete, configured: noKeys, readSnapshot }).generate(request))
      .resolves.toEqual({ brief: null, provider: "none" });
    await expect(createAiDigestService({ cacheFile: null, complete, configured: noKeys, readSnapshot }).generate(date))
      .resolves.toEqual({ intro: null, provider: "none" });
    expect(fetcher).not.toHaveBeenCalled();
    expect(readSnapshot).not.toHaveBeenCalled();
    await expect(createAiBriefService({ cacheFile: null, complete, configured: keys, readSnapshot }).generate(request))
      .resolves.toEqual({ brief: null, provider: "none" });
    await expect(createAiDigestService({ cacheFile: null, complete, configured: keys, readSnapshot }).generate(date))
      .resolves.toEqual({ intro: null, provider: "none" });
    expect(fetcher).toHaveBeenCalledTimes(4);
  });
});
