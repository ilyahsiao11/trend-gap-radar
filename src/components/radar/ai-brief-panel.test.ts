import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { AiBrief } from "@/lib/ai-content";
import { addAiBriefToNote, aiBriefMarkdown } from "@/lib/client/ai-writing";
import type { ArchivedTopic } from "@/lib/client/model";
import { AiBriefCard, AiBriefPanel } from "./ai-brief-panel";
import { readAiBrief, readAiDigestIntro } from "./use-ai-writing";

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
