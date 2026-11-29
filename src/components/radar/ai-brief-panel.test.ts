import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { AiBrief } from "@/lib/ai-content";
import { aiBriefStyleLabels, aiBriefStyles } from "@/lib/ai-brief-style";
import { addAiBriefToNote, aiBriefMarkdown, aiBriefQuery, aiBriefStyleKey, readAiBriefStyle, writeAiBriefStyle } from "@/lib/client/ai-writing";
import type { ArchivedTopic } from "@/lib/client/model";
import { AiBriefCard, AiBriefPanel } from "./ai-brief-panel";
import { createAiBriefStore, createAiWritingStore, readAiBrief, readAiDigestIntro } from "./use-ai-writing";

const topic: ArchivedTopic = {
  archived: true, id: "example", title: "索引使用指南", url: "https://example.org/index", date: "2026-11-28",
  sourceIds: ["juejin"], velocityScore: 63, heatIndex: 65, gapType: "tutorial", gapReason: "用实例比较两个查询计划。", gapScore: 75,
};
const brief: AiBrief = {
  titles: ["先看查询计划，再加索引", "索引改变了哪些查询？", "加索引之前先跑这个实验"],
  angle: "用同一批数据对比索引前后的查询计划，补查写入成本。",
  outline: ["准备可公开复现的数据", "记录基准查询计划", "添加候选索引并重测", "追踪写入成本和回退方式"],
  factChecks: ["核对数据库版本", "复测冷缓存表现"],
};
const intro = "中文社区集中讨论索引实测，海外社区则关注数据库部署时的写入成本。";

describe("on-demand writing controls", () => {
  it("shows the request button and keeps the existing outline before a user asks for an AI result", () => {
    const html = renderToStaticMarkup(createElement(AiBriefPanel, { topic, note: "", onNote: vi.fn() },
      createElement("ol", {}, createElement("li", {}, "先列出测试指标"))));
    expect(html).toContain("AI 深度拆解");
    expect(html).toContain('role="group" aria-label="发布平台风格"');
    expect(html).toContain('aria-pressed="true">公众号深度</button>');
    for (const style of aiBriefStyles.slice(1)) expect(html).toContain(`aria-pressed="false">${aiBriefStyleLabels[style]}</button>`);
    expect(html).toContain('aria-label="生成「公众号深度」拆解"');
    expect(html).toContain("先列出测试指标");
    expect(html).not.toContain("事实核查清单");
  });

  it.each([["openai", "OpenAI"], ["deepseek", "DeepSeek"], ["cache", "缓存"]] as const)(
    "labels a %s brief with its source and writing actions", (provider, label) => {
      const html = renderToStaticMarkup(createElement(AiBriefCard, { brief, provider, topic, note: "", onNote: vi.fn() }));
      for (const text of [...brief.titles, brief.angle, ...brief.outline, ...brief.factChecks]) expect(html).toContain(text);
      expect(html).toContain(`>${label}</span>`);
      expect(html).toContain("复制 Markdown");
      expect(html).toContain("追加到灵感备注");
    });

  it("uses one Markdown payload for copying and appending, keeps prior notes and prevents duplicate insertion", () => {
    const onNote = vi.fn();
    const markdown = aiBriefMarkdown(brief);
    const note = "先确定实验数据的公开许可证。\n";
    expect(addAiBriefToNote(topic, note, markdown, onNote)).toBe(true);
    const combined = note + "\n" + markdown;
    expect(onNote).toHaveBeenCalledExactlyOnceWith(topic, combined);
    expect(addAiBriefToNote(topic, combined, markdown, onNote)).toBe(false);
    expect(onNote).toHaveBeenCalledTimes(1);
    const html = renderToStaticMarkup(createElement(AiBriefCard, { brief, provider: "cache", topic, note: combined, onNote }));
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>.*?已写入备注<\/button>/su);
  });

  it("offers local archiving alongside the original actions and identifies an existing style for update", () => {
    const props = { brief, provider: "cache" as const, style: "video" as const, topic, note: "原有备注",
      onNote: vi.fn(), onSaveBrief: vi.fn() };
    const otherStyle = { wechat: { brief, savedAt: "2026-11-29T00:00:00.000Z" } };
    const first = renderToStaticMarkup(createElement(AiBriefCard, { ...props, savedBriefs: otherStyle }));
    expect(first).toContain('class="ai-writing-button ai-brief-save"');
    expect(first).toContain("存入选题库");
    expect(first).toContain("复制 Markdown");
    expect(first).toContain("追加到灵感备注");
    const saved = { ...otherStyle, video: otherStyle.wechat };
    const updated = renderToStaticMarkup(createElement(AiBriefCard, { ...props, savedBriefs: saved }));
    expect(updated).toContain("更新选题库拆解");
    expect(props.onSaveBrief).not.toHaveBeenCalled();
    expect(props.onNote).not.toHaveBeenCalled();
  });

  it.each(aiBriefStyles)("labels %s in the card and Markdown used for copying and appending", style => {
    const heading = `AI 深度拆解（${aiBriefStyleLabels[style]}）`;
    const markdown = aiBriefMarkdown(brief, style);
    expect(markdown.startsWith(`## ${heading}\n`)).toBe(true);
    const onNote = vi.fn();
    const note = "保留现有备注";
    expect(addAiBriefToNote(topic, note, markdown, onNote, style)).toBe(true);
    expect(onNote).toHaveBeenCalledExactlyOnceWith(topic, `${note}\n\n${markdown}`);
    const html = renderToStaticMarkup(createElement(AiBriefCard, { brief, style, provider: "cache", topic, note, onNote }));
    expect(html).toContain(`<h4>${heading}</h4>`);
  });

  it("recognizes the same inherited WeChat note while allowing distinct platform versions to be added", () => {
    const onNote = vi.fn();
    const wechat = aiBriefMarkdown(brief);
    const xiaohongshu = aiBriefMarkdown(brief, "xiaohongshu");
    const legacy = wechat.replace("AI 深度拆解（公众号深度）", "AI 深度拆解");
    expect(addAiBriefToNote(topic, legacy, wechat, onNote, "wechat")).toBe(false);
    expect(addAiBriefToNote(topic, legacy, xiaohongshu, onNote, "xiaohongshu")).toBe(true);
    expect(onNote).toHaveBeenCalledExactlyOnceWith(topic, `${legacy}\n\n${xiaohongshu}`);
  });

  it("renders markup as plain text and escapes it in exported Markdown", () => {
    const payload = { ...brief, angle: "<script>核对可复现条件</script>", factChecks: ["核对 [引用](javascript:example)", "校对版本"] };
    const html = renderToStaticMarkup(createElement(AiBriefCard, { brief: payload, provider: "cache", topic, note: "", onNote: vi.fn() }));
    expect(html).toContain("&lt;script&gt;核对可复现条件&lt;/script&gt;");
    expect(html).not.toContain("<script>");
    expect(aiBriefMarkdown(payload)).toContain("\\<script\\>核对可复现条件\\</script\\>");
    expect(aiBriefMarkdown(payload)).toContain("核对 \\[引用\\](javascript:example)");
  });

  it("reads only validated model or cache payloads and maps an unavailable result to no AI content", () => {
    expect(readAiBrief({ brief, provider: "deepseek" })).toEqual({ value: brief, provider: "deepseek" });
    expect(readAiDigestIntro({ intro, provider: "cache" })).toEqual({ value: intro, provider: "cache" });
    expect(readAiBrief({ brief: null, provider: "none" })).toBeNull();
    expect(readAiBrief({ brief: { ...brief, outline: [] }, provider: "openai" })).toBeNull();
    expect(readAiDigestIntro({ intro: "错误", provider: "openai" })).toBeNull();
    expect(readAiDigestIntro({ intro, provider: "other" })).toBeNull();
  });
});

describe("brief preferences and on-demand requests", () => {
  it("looks up a missing digest once across tab switches and refreshes only after an explicit action", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ intro: null, provider: "none" }))
      .mockResolvedValueOnce(Response.json({ intro, provider: "openai" }))
      .mockResolvedValueOnce(Response.json({ intro: intro + "这是第二版导语。", provider: "deepseek" }));
    const store = createAiWritingStore("/api/ai/digest-intro", readAiDigestIntro, fetcher, true);
    const date = "2026-11-29";
    const query = "date=" + date;
    await store.read(query);
    expect(store.read(query)).toBeUndefined();
    await store.generate(query, { date });
    expect(store.generate(query, { date })).toBeUndefined();
    const refresh = store.generate(query, { date, force: true }, true);
    expect(store.get(query)).toMatchObject({ phase: "ready", refreshing: true, result: { value: intro } });
    expect(store.generate(query, { date, force: true }, true)).toBeUndefined();
    await refresh;
    expect(store.get(query)).toEqual({ phase: "ready", result: { value: intro + "这是第二版导语。", provider: "deepseek" } });
    expect(store.read(query)).toBeUndefined();
    expect(fetcher.mock.calls.map(([, init]) => [init?.method, init?.body])).toEqual([
      ["GET", undefined], ["POST", JSON.stringify({ date })], ["POST", JSON.stringify({ date, force: true })],
    ]);
  });

  it("preserves the current draft if a manual regeneration fails", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ intro, provider: "cache" }))
      .mockResolvedValueOnce(Response.json({ intro: null, provider: "none" }));
    const store = createAiWritingStore("/api/ai/digest-intro", readAiDigestIntro, fetcher, true);
    await store.read("date=2026-11-29");
    await store.generate("date=2026-11-29", { date: "2026-11-29", force: true }, true);
    expect(store.get("date=2026-11-29")).toEqual({ phase: "ready", refreshFailed: true,
      result: { value: intro, provider: "cache" } });
  });

  it("keeps the previous editor intro and exposes the server's 429 message during a forced refresh", async () => {
    const message = "请求过于频繁，请 19 秒后再试。";
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ intro, provider: "cache" }))
      .mockResolvedValueOnce(Response.json({ error: message, retryAfterSeconds: 19 }, { status: 429, headers: { "Retry-After": "19" } }))
      .mockResolvedValueOnce(Response.json({ intro: intro + "补充实测。", provider: "deepseek" }));
    const store = createAiWritingStore("/api/ai/digest-intro", readAiDigestIntro, fetcher, true);
    const query = "date=2026-11-29";
    await store.read(query);
    await store.generate(query, { date: "2026-11-29", force: true }, true);
    expect(store.get(query)).toEqual({ phase: "ready", rateLimitMessage: message, result: { value: intro, provider: "cache" } });
    expect(store.read(query)).toBeUndefined();
    await store.generate(query, { date: "2026-11-29", force: true }, true);
    expect(store.get(query)).toEqual({ phase: "ready", result: { value: intro + "补充实测。", provider: "deepseek" } });
  });

  it("shows a brief-specific retry message instead of dropping another style's cached draft", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ brief, provider: "cache" }))
      .mockResolvedValueOnce(new Response(null, { status: 429, headers: { "Retry-After": "7" } }));
    const store = createAiWritingStore("/api/ai/brief", readAiBrief, fetcher);
    const cachedQuery = aiBriefQuery(topic.id, "wechat");
    const deniedQuery = aiBriefQuery(topic.id, "video");
    await store.read(cachedQuery);
    await store.generate(deniedQuery, { id: topic.id, style: "video" });
    expect(store.get(deniedQuery)).toEqual({ phase: "unavailable", rateLimitMessage: "请求过于频繁，请 7 秒后再试。" });
    expect(store.get(cachedQuery)).toEqual({ phase: "ready", result: { value: brief, provider: "cache" } });
  });

  it("remembers the last style, defaulting to WeChat for missing or inaccessible storage", () => {
    const entries = new Map<string, string>();
    const storage = { getItem: (key: string) => entries.get(key) ?? null,
      setItem: (key: string, value: string) => { entries.set(key, value); } };
    expect(readAiBriefStyle(storage)).toBe("wechat");
    for (const style of aiBriefStyles) {
      writeAiBriefStyle(style, storage);
      expect(entries.get(aiBriefStyleKey)).toBe(style);
      expect(readAiBriefStyle(storage)).toBe(style);
    }
    storage.setItem(aiBriefStyleKey, "unknown");
    expect(readAiBriefStyle(storage)).toBe("wechat");
    expect(readAiBriefStyle({ getItem() { throw new Error("denied"); } })).toBe("wechat");
  });

  it("reads all styles once and switches between hits, misses and generated drafts without a request", async () => {
    const fetcher = vi.fn<typeof fetch>((_url, init) => Promise.resolve(Response.json(init?.method === "POST"
      ? { brief, provider: "openai" } : { briefs: { wechat: brief, video: { ...brief, outline: [] } } })));
    const store = createAiBriefStore(fetcher);
    await Promise.all([store.readTopic(topic.id), store.readTopic(topic.id)]);
    expect(fetcher.mock.calls.map(([url, init]) => [url, init?.method])).toEqual([
      ["/api/ai/brief?id=example&styles=all", "GET"],
    ]);
    const cached = { phase: "ready", result: { value: brief, provider: "cache" } };
    expect(aiBriefStyles.map(style => store.get(aiBriefQuery(topic.id, style))))
      .toEqual([cached, { phase: "idle" }, { phase: "idle" }, { phase: "idle" }]);

    const query = aiBriefQuery(topic.id, "xiaohongshu");
    const generate = store.generate(query, { id: topic.id, style: "xiaohongshu" });
    expect(store.generate(query, { id: topic.id, style: "xiaohongshu" })).toBeUndefined();
    await generate;
    expect(store.get(query)).toEqual({ phase: "ready", result: { value: brief, provider: "openai" } });
    expect(store.get(aiBriefQuery(topic.id, "wechat"))).toEqual(cached);
    await store.readTopic(topic.id);
    expect(store.generate(query, { id: topic.id, style: "xiaohongshu" })).toBeUndefined();
    expect(fetcher.mock.calls.filter(([, init]) => init?.method === "POST")).toEqual([
      ["/api/ai/brief", expect.objectContaining({ body: '{"id":"example","style":"xiaohongshu"}' })],
    ]);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("leaves an explicit generation result intact when a slower batch read completes", async () => {
    let finish!: (response: Response) => void;
    const fetcher = vi.fn<typeof fetch>((_url, init) => init?.method === "GET"
      ? new Promise(resolve => { finish = resolve; })
      : Promise.resolve(Response.json({ brief, provider: "deepseek" })));
    const store = createAiBriefStore(fetcher);
    const query = aiBriefQuery(topic.id, "wechat");
    const checking = store.readTopic(topic.id);
    expect(store.get(query)).toEqual({ phase: "checking" });
    await store.generate(query, { id: topic.id, style: "wechat" });
    const older = { ...brief, angle: "已过时稿件" };
    finish(Response.json({ briefs: { wechat: older, video: older } }));
    await checking;
    expect(store.get(query)).toEqual({ phase: "ready", result: { value: brief, provider: "deepseek" } });
    expect(store.get(aiBriefQuery(topic.id, "video"))).toEqual({ phase: "ready", result: { value: older, provider: "cache" } });
  });

  it("keeps in-flight work for a topic and style isolated from another style's cached content", async () => {
    let finish!: (response: Response) => void;
    const fetcher = vi.fn<typeof fetch>((_url, init) => init?.method === "POST"
      ? new Promise(resolve => { finish = resolve; }) : Promise.resolve(Response.json({ brief: null, provider: "none" })));
    const store = createAiWritingStore("/api/ai/brief", readAiBrief, fetcher);
    const wechat = aiBriefQuery(topic.id, "wechat");
    const jike = aiBriefQuery(topic.id, "jike");
    const pending = store.generate(wechat, { id: topic.id, style: "wechat" });
    await store.read(jike);
    expect(store.get(wechat)).toEqual({ phase: "pending" });
    expect(store.get(jike)).toEqual({ phase: "idle" });
    finish(Response.json({ brief, provider: "deepseek" }));
    await pending;
    expect(store.get(wechat).phase).toBe("ready");
    expect(store.get(jike)).toEqual({ phase: "idle" });
    expect(store.get(aiBriefQuery("other-topic", "wechat"))).toEqual({ phase: "idle" });
  });

  it("reads an already generated style without sending a POST and applies the same lookup rules to digest dates", async () => {
    const fetcher = vi.fn<typeof fetch>((url) => Promise.resolve(Response.json(String(url).endsWith("2026-11-29")
      ? { intro, provider: "cache" } : { brief, provider: "cache" })));
    const briefStore = createAiWritingStore("/api/ai/brief", readAiBrief, fetcher);
    await briefStore.read(aiBriefQuery(topic.id, "video"));
    expect(briefStore.get(aiBriefQuery(topic.id, "video")).phase).toBe("ready");
    expect(briefStore.read(aiBriefQuery(topic.id, "video"))).toBeUndefined();
    const digestStore = createAiWritingStore("/api/ai/digest-intro", readAiDigestIntro, fetcher);
    await digestStore.read("date=2026-11-29");
    expect(digestStore.get("date=2026-11-29")).toEqual({ phase: "ready", result: { value: intro, provider: "cache" } });
    expect(digestStore.get("date=2026-11-30")).toEqual({ phase: "idle" });
    expect(fetcher.mock.calls.map(([,init]) => init?.method)).toEqual(["GET", "GET"]);
  });
});
