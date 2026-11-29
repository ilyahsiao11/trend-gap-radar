import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import { pickInfoGapHighlights } from "@/lib/engine/info-gap";
import { summarizeTopic } from "@/lib/engine/summary";
import type { SourceItem } from "@/lib/types";
import { InfoGapDetailHint, InfoGapHighlights } from "./info-gap-highlights";

const lookup = vi.hoisted(() => vi.fn());
vi.mock("@/lib/client/translations", async importOriginal => ({
  ...await importOriginal<typeof import("@/lib/client/translations")>(),
  useCachedTranslationLookup: () => lookup,
}));

const story: SourceItem = {
  id: "kernel", source: "hackernews", region: "overseas", title: "Kernel tuning for busy databases",
  url: "https://example.org/kernel", description: "", publishedAt: null, points: 70, comments: 20, tags: [],
};
const cnStory: SourceItem = {
  ...story, id: "cn-kernel", source: "v2ex", region: "cn", title: "数据库高并发调优实践",
};
const overseas = { ...summarizeTopic("overseas", [story], 0), velocityScore: 80, heatIndex: 63, gapScore: 67 };
const domestic = { ...summarizeTopic("domestic", [cnStory], 0), velocityScore: 75 };

function renderHighlights() {
  return renderToStaticMarkup(createElement(InfoGapHighlights, {
    highlights: pickInfoGapHighlights([overseas, domestic]), onOpen: vi.fn(),
  }));
}

beforeEach(() => { lookup.mockReset(); });

it("renders compact openable highlights with the direction, source, scores and cached bilingual title", () => {
  lookup.mockReturnValueOnce({ titleZh: "高并发数据库的内核调优" });
  const html = renderHighlights();
  expect(html).toContain("跨区信息差亮点");
  expect(html).toContain('aria-expanded="true"');
  expect(html).toContain('aria-label="收起跨区信息差亮点"');
  expect(html).toContain('data-topic-id="overseas"');
  expect(html).toContain('aria-haspopup="dialog" data-reader-trigger="true"');
  expect(html).toContain("海外已爆 · 国内空白");
  expect(html).toContain("国内已爆 · 海外少见");
  expect(html).toContain("Hacker News");
  expect(html).toContain("热度 63");
  expect(html).toContain("缺口 67");
  expect(html).toContain('class="bilingual-translation" lang="zh-CN">高并发数据库的内核调优');
  expect(html).toContain('class="bilingual-original" lang="en">Kernel tuning for busy databases');
});

it("shows a headline by itself while its translation is missing and omits empty highlights", () => {
  expect(renderHighlights()).not.toContain("bilingual-translation");
  expect(renderToStaticMarkup(createElement(InfoGapHighlights, { highlights: [], onOpen: vi.fn() }))).toBe("");
});

it.each([
  ["海外已爆 · 国内空白", overseas, "抢先解读与本土化实测"],
  ["国内已爆 · 海外少见", domestic, "为海外读者整理一手案例"],
  ["海内外共振", summarizeTopic("both", [story, cnStory], 0), "对照两地的关注点"],
] as const)("explains the coverage and writing angle for %s", (label, topic, suggestion) => {
  const html = renderToStaticMarkup(createElement(InfoGapDetailHint, { topic }));
  expect(html).toContain(label);
  expect(html).toContain(suggestion);
  expect(html).toContain("依据当前可见信源的收录情况");
});

it("omits the drawer hint for low-signal topics", () => {
  expect(renderToStaticMarkup(createElement(InfoGapDetailHint, { topic: { ...overseas, lowSignal: true } }))).toBe("");
});
