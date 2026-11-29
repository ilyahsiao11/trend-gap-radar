import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { aiGenerationLimit } from "../ai-route";
import { createLlmClient } from "../llm";
import { resetRateLimits } from "../rate-limit";
import type { SourceId } from "../types";
import { extractKeywords } from "./keywords";
import { createSemanticClusterer, semanticCandidates, semanticClusterTtlMs, semanticFingerprint } from "./semantic-cluster";
import { summarizeTopic } from "./summary";
import { clusterTopics } from "./topics";
import { calculateVelocity } from "./velocity";

const now = Date.parse("2026-11-30T01:00:00Z");
const configured = () => ({ openaiConfigured: true, deepseekConfigured: true });
type Completion = NonNullable<NonNullable<Parameters<typeof createSemanticClusterer>[0]>["complete"]>;

function topic(id: string, source: SourceId, title: string, velocityScore = 65) {
  const primaryItem = {
    id, source, title, region: source === "v2ex" || source === "zhihu" ? "cn" as const : "overseas" as const,
    url: `https://example.org/${id}`, description: "", points: 22, comments: 26, tags: [],
    publishedAt: new Date(now - 60 * 60 * 1000).toISOString(),
  };
  return { ...summarizeTopic(id, [primaryItem], now), velocityScore };
}

const english = topic("claude-en", "hackernews", "Claude Code memory leak in long sessions", 95);
const chinese = topic("claude-cn", "v2ex", "用 Claude 写代码上下文一长内存暴涨");
const otherHN = topic("not-related", "hackernews", "Understanding JS form validation");
const otherCN = topic("other-cn", "zhihu", "为什么局域网大量丢包？");
const validMerge = {
  topicIds: [chinese.id, english.id], entity: "Claude Code 长会话内存泄漏", reason: "两帖均报告长会话中不释放内存，导致占用持续上升。",
};

function model(response: unknown) {
  return vi.fn<Completion>().mockImplementation(async (_messages, decode) => {
    const value = decode(response);
    return value !== null ? { value, provider: "openai" as const } : null;
  });
}

afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); resetRateLimits(); });

describe("semantic candidate selection", () => {
  const overseas = Array.from({ length: 70 }, (_, index) => topic(`over-${index}`, "hackernews", `Topic ${index}`, 100 - index));
  const cn = Array.from({ length: 70 }, (_, index) => topic(`cn-${index}`, "v2ex", `讨论 ${index}`, Math.max(1, 50 - index)));

  it("reserves 30 eligible topics for each region despite a much hotter overseas feed", () => {
    const sameSource = summarizeTopic("same-source", [english.primaryItem, otherHN.primaryItem], now);
    const multiSource = summarizeTopic("multi-source", [english.primaryItem, chinese.primaryItem], now);
    const noisy = { ...topic("noise", "v2ex", "转发抽奖", 100), lowSignal: true as const };
    const candidates = semanticCandidates([...overseas, ...cn, sameSource, multiSource, noisy].reverse());
    expect(candidates).toHaveLength(60);
    expect(candidates[0]).toBe(overseas[0]);
    expect(candidates.filter(candidate => candidate.primaryItem.region === "overseas")).toEqual(overseas.slice(0, 30));
    expect(candidates.filter(candidate => candidate.primaryItem.region === "cn")).toEqual(cn.slice(0, 30));
    expect(candidates).not.toContain(sameSource);
    expect(candidates).not.toContain(multiSource);
    expect(candidates).not.toContain(noisy);
  });

  it.each([[70, 0, 60, 0], [70, 17, 43, 17], [11, 70, 11, 49], [0, 70, 0, 60], [25, 10, 25, 10]])(
    "fills the window from %i overseas and %i Chinese topics with %i and %i selections respectively",
    (overseasCount, cnCount, expectedOverseas, expectedCn) => {
      const pool = [...overseas.slice(0, overseasCount), ...cn.slice(0, cnCount)];
      const candidates = semanticCandidates([...pool, ...pool.slice(0, 4)]);
      expect(candidates).toHaveLength(expectedOverseas + expectedCn);
      expect(candidates.filter(candidate => candidate.primaryItem.region === "overseas")).toEqual(overseas.slice(0, expectedOverseas));
      expect(candidates.filter(candidate => candidate.primaryItem.region === "cn")).toEqual(cn.slice(0, expectedCn));
    },
  );

  it("uses a stronger content gap to break a tie in momentum", () => {
    const first = { ...english, id: "a", gapScore: 42 };
    const later = { ...english, id: "z", gapScore: 83 };
    expect(semanticCandidates([first, later])).toEqual([later, first]);
  });

  it("hashes the sorted candidate IDs and titles independently of input order and score", () => {
    const hash = semanticFingerprint([english, chinese]);
    expect(semanticFingerprint([chinese, { ...english, velocityScore: 17 }])).toBe(hash);
    expect(semanticFingerprint([{ ...english, id: "new" }, chinese])).not.toBe(hash);
    expect(semanticFingerprint([{ ...english, title: "Changed title" }, chinese])).not.toBe(hash);
  });

  it("reserves the semantic window for threads left unmatched by deterministic headline deduplication", () => {
    const copies = [
      topic("wrapped", "hackernews", "Show HN: WaveForge releases incremental backups for large PostgreSQL clusters!"),
      topic("clean", "arstechnica", "WaveForge releases incremental backups for large PostgreSQL clusters, with restore verification"),
    ];
    const clustered = clusterTopics([copies[0].primaryItem, copies[1].primaryItem, otherCN.primaryItem], now);
    expect(clustered).toHaveLength(2);
    expect(semanticCandidates(clustered).map(candidate => candidate.title)).toEqual([otherCN.title]);
  });
});

describe("semantic cluster refinement", () => {
  it("charges before the first provider only and excludes fingerprint cache hits and rejected batches from quota", async () => {
    vi.stubEnv("TRENDGAP_RATE_LIMIT_SEMANTIC", "1");
    const first = new Request("https://radar.example/api/radar", { headers: { "X-Real-IP": "203.0.113.1" } });
    const second = new Request("https://radar.example/api/radar", { headers: { "X-Real-IP": "203.0.113.2" } });
    const generate = () => Response.json({ choices: [{ message: { content: JSON.stringify({ merges: [validMerge] }) } }] });
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json({}, { status: 503 }))
      .mockImplementation(async () => generate());
    const complete = createLlmClient({ fetcher, env: { OPENAI_API_KEY: "mock", DEEPSEEK_API_KEY: "mock" } });
    const refine = createSemanticClusterer({ cacheFile: null, complete, configured });
    const originals = [english, chinese];
    const merged = await refine(originals, now, aiGenerationLimit("semantic-cluster", first));
    expect(merged).toHaveLength(1);
    expect(fetcher).toHaveBeenCalledTimes(2);
    await expect(refine(originals, now, aiGenerationLimit("semantic-cluster", first))).resolves.toEqual(merged);
    const newBatch = [...originals, otherCN];
    await expect(refine(newBatch, now, aiGenerationLimit("semantic-cluster", first))).resolves.toBe(newBatch);
    expect(fetcher).toHaveBeenCalledTimes(2);
    await expect(refine(newBatch, now, aiGenerationLimit("semantic-cluster", second))).resolves.toHaveLength(2);
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it("omits low-signal topics from the paid window and rejects suggestions that mention their IDs", async () => {
    const noisy = { ...otherCN, velocityScore: 100, lowSignal: true as const };
    const complete = model({ merges: [{ ...validMerge, topicIds: [english.id, noisy.id] }] });
    const refine = createSemanticClusterer({ cacheFile: null, configured, complete });
    const singleSource = [english, noisy];
    await expect(refine(singleSource, now)).resolves.toBe(singleSource);
    expect(complete).not.toHaveBeenCalled();
    const crossRegion = [english, chinese, noisy];
    await expect(refine(crossRegion, now)).resolves.toBe(crossRegion);
    expect(JSON.parse(complete.mock.calls[0][0][1].content).topics.map((topic: { id: string }) => topic.id)).toEqual([english.id, chinese.id]);
  });

  it("merges the Chinese and English reports and recalculates engagement from both source items", async () => {
    const complete = model({ merges: [validMerge] });
    const refine = createSemanticClusterer({ cacheFile: null, configured, complete });
    const [merged, remaining] = await refine([chinese, otherHN, english], now);
    expect(merged).toMatchObject({
      id: english.id, title: english.title, primaryItem: english.primaryItem, relatedItems: [chinese.primaryItem],
      sourceIds: ["hackernews", "v2ex"],
      resonance: { kind: "semantic", entity: validMerge.entity, semanticReason: validMerge.reason, sourceGroups: [["hackernews"], ["v2ex"]] },
      ...calculateVelocity([english.primaryItem, chinese.primaryItem], now),
    });
    expect(merged.velocityScore).not.toBe(english.velocityScore);
    expect(remaining).toBe(otherHN);
    expect(JSON.parse(complete.mock.calls[0][0][1].content).topics).toEqual([
      { id: english.id, title: english.title, source: "hackernews", region: "overseas", summary: "" },
      expect.objectContaining({ id: chinese.id, source: "v2ex", region: "cn" }),
      expect.objectContaining({ id: otherHN.id }),
    ]);
  });

  it("joins two independent rule clusters about the same change with no shared extracted headline words", async () => {
    const first = topic("store-fee-en", "hackernews", "South Korean App Store developers face lower commissions");
    const second = topic("store-fee-cn", "zhihu", "韩国手机应用商店下调开发者抽成比例");
    const secondKeywords = extractKeywords(second.title);
    expect(extractKeywords(first.title).filter(word => secondKeywords.includes(word))).toEqual([]);
    const originals = clusterTopics([first.primaryItem, second.primaryItem], now);
    expect(originals).toHaveLength(2);
    const complete = model({ merges: [{ topicIds: originals.map(candidate => candidate.id), entity: "韩国 App Store 下调抽成",
      reason: "两地消息均指韩国开发者将在苹果应用商店支付更低比例的佣金。" }] });
    const refine = createSemanticClusterer({ cacheFile: null, configured, complete });
    await expect(refine(originals, now)).resolves.toEqual([expect.objectContaining({ resonance: expect.objectContaining({ kind: "semantic" }) })]);
  });

  it.each([
    ["generic AI", { ...validMerge, entity: " ＡＩ " }],
    ["broad publisher", { ...validMerge, entity: "苹果" }],
    ["other generic labels", { ...validMerge, entity: "AI / 综合科技新闻" }],
    ["empty entity", { ...validMerge, entity: " " }],
    ["punctuation only", { ...validMerge, entity: "#..." }],
    ["missing reason", { ...validMerge, reason: null }],
    ["single source", { ...validMerge, topicIds: [english.id, otherHN.id] }],
    ["single ID", { ...validMerge, topicIds: [english.id] }],
    ["too many", { ...validMerge, topicIds: [english.id, chinese.id, otherHN.id, otherCN.id, "more"] }],
    ["duplicate ID", { ...validMerge, topicIds: [english.id, chinese.id, english.id] }],
    ["unknown ID", { ...validMerge, topicIds: [english.id, chinese.id, "invented"] }],
    ["non-string ID", { ...validMerge, topicIds: [english.id, 12] }],
  ])("ignores %s suggestions without replacing rule clusters", async (_description, merge) => {
    const topics = [english, chinese, otherHN, otherCN];
    const complete = model({ merges: [merge] });
    const refine = createSemanticClusterer({ cacheFile: null, configured, complete });
    await expect(refine(topics, now)).resolves.toBe(topics);
    expect(complete).toHaveBeenCalledTimes(1);
  });

  it("keeps one valid group and prevents a shared topic from bridging another group", async () => {
    const complete = model({ merges: [undefined, validMerge, { ...validMerge, topicIds: [chinese.id, otherHN.id] }] });
    const refine = createSemanticClusterer({ cacheFile: null, configured, complete });
    const result = await refine([english, chinese, otherHN], now);
    expect(result.find(topic => topic.id === english.id)?.relatedItems).toEqual([chinese.primaryItem]);
    expect(result).toContain(otherHN);
    expect(result).toHaveLength(2);
  });

  it("rejects conflicting named products in the same family even with a plausible but broad reason", async () => {
    const launch = topic("launch", "hackernews", "Google launches Pixel 9 in new markets");
    const tribute = topic("tribute", "v2ex", "谷歌 Pixel 10 国内发布价多少");
    const topics = [launch, tribute];
    const complete = model({ merges: [{ topicIds: topics.map(topic => topic.id), entity: "谷歌手机新机上市", reason: "两帖讨论同一款新机。" }] });
    const refine = createSemanticClusterer({ cacheFile: null, configured, complete });
    await expect(refine(topics, now)).resolves.toBe(topics);
  });

  it.each([
    ["GPT-4 adds cached inference batches and supports MCP", "GPT-5 adds cached inference batches and supports MCP"],
    ["Claude 3.5 adjusts cache pricing", "Claude 4 adjusts cache pricing"],
    ["Apple 在美国上调年度订阅价格", "Apple 在美国下调年度订阅价格"],
  ])("rejects conflicting headlines even if the model proposes a merge: %s", async (title, otherTitle) => {
    const originals = [topic("a", "hackernews", title), topic("b", "v2ex", otherTitle)];
    const complete = model({ merges: [{ topicIds: ["a", "b"], entity: "订阅与缓存调整", reason: "讨论同一项调整。" }] });
    const refine = createSemanticClusterer({ cacheFile: null, configured, complete });
    await expect(refine(originals, now)).resolves.toBe(originals);
  });

  it("ignores a real snapshot topic ID which was outside the submitted candidate set", async () => {
    const former = summarizeTopic("existing-rule-merge", [otherHN.primaryItem, otherCN.primaryItem], now);
    const topics = [english, chinese, former];
    const complete = model({ merges: [{ ...validMerge, topicIds: [english.id, former.id] }] });
    const refine = createSemanticClusterer({ cacheFile: null, configured, complete });
    await expect(refine(topics, now)).resolves.toBe(topics);
  });

  it("does not call the model without credentials or without two unresolved sources", async () => {
    const complete = model({ merges: [validMerge] });
    const emptyKeys = createSemanticClusterer({ cacheFile: null, configured: () => ({ openaiConfigured: false, deepseekConfigured: false }), complete });
    const topics = [english, chinese];
    await expect(emptyKeys(topics, now)).resolves.toBe(topics);
    const onlyOneSource = [english, otherHN];
    const refine = createSemanticClusterer({ cacheFile: null, configured, complete });
    await expect(refine(onlyOneSource, now)).resolves.toBe(onlyOneSource);
    expect(complete).not.toHaveBeenCalled();
  });

  it("automatically falls back to DeepSeek when the OpenAI response is unusable", async () => {
    const json = (value: unknown) => Response.json({ choices: [{ message: { content: JSON.stringify(value) } }] });
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(json({ unrelated: true }))
      .mockResolvedValueOnce(json({ merges: [validMerge] }));
    const complete = createLlmClient({ fetcher, env: { OPENAI_API_KEY: "test-openai", DEEPSEEK_API_KEY: "test-deepseek" } });
    const refine = createSemanticClusterer({ cacheFile: null, configured, complete });
    await expect(refine([english, chinese], now)).resolves.toMatchObject([{ resonance: { entity: validMerge.entity } }]);
    expect(fetcher.mock.calls.map(([url]) => new URL(String(url)).hostname)).toEqual(["api.openai.com", "api.deepseek.com"]);
  });

  it("abandons a hung completion at the shared 10 second deadline and caches the fallback", async () => {
    vi.useFakeTimers();
    let signal: AbortSignal | undefined;
    const complete = vi.fn<Completion>().mockImplementation((_messages, _parse, options) => {
      signal = options?.signal;
      return new Promise(() => {});
    });
    const refine = createSemanticClusterer({ cacheFile: null, configured, complete });
    const topics = [english, chinese];
    const first = refine(topics, now);
    await vi.advanceTimersByTimeAsync(9999);
    expect(signal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(signal?.aborted).toBe(true);
    await expect(first).resolves.toBe(topics);
    await expect(refine(topics, now)).resolves.toBe(topics);
    expect(complete).toHaveBeenCalledOnce();
  });

  it("shares concurrent and persisted decisions and calls the model again after 15 minutes", async () => {
    const directory = await mkdtemp(join(tmpdir(), "trendgap-semantic-test-"));
    const cacheFile = join(directory, "semantic-clusters.json");
    try {
      let time = now;
      const complete = model({ merges: [validMerge] });
      const options = { complete, configured, cacheFile, clock: () => time };
      const refine = createSemanticClusterer(options);
      const outputs = await Promise.all([refine([english, chinese], time), refine([chinese, english], time)]);
      expect(outputs[0]).toEqual(outputs[1]);
      expect(complete).toHaveBeenCalledTimes(1);
      expect(await readFile(cacheFile, "utf8")).toContain(validMerge.entity);

      time += semanticClusterTtlMs - 1;
      const restart = createSemanticClusterer(options);
      await expect(restart([english, chinese], time)).resolves.toHaveLength(1);
      expect(complete).toHaveBeenCalledTimes(1);
      time++;
      await expect(restart([english, chinese], time)).resolves.toHaveLength(1);
      expect(complete).toHaveBeenCalledTimes(2);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});
