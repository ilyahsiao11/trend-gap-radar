import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import type { OpportunityPoint } from "@/lib/client/opportunity";
import { cachedTopicLookup } from "@/lib/client/translations";
import { OpportunityChart, OpportunityPlot, OpportunityTooltip } from "./opportunity";

it.each([
  { goldenCount: 3, goldenSelected: false },
  { goldenCount: 2, goldenSelected: true },
  { goldenCount: 0, goldenSelected: true },
])("mirrors the feed's golden count $goldenCount and selected state $goldenSelected", controls => {
  const html = renderToStaticMarkup(createElement(OpportunityChart, {
    topics: [], selectedId: null, onOpen: vi.fn(), onToggleGolden: vi.fn(), ...controls,
  }));
  const button = html.match(/<button[^>]*class="opportunity-golden"[^>]*>[^<]*<\/button>/)?.[0];
  expect(button).toContain(`aria-pressed="${controls.goldenSelected}"`);
  expect(button).toContain(`>${controls.goldenCount} 个黄金选题</button>`);
  expect(button).not.toContain("disabled");
});

it("uses an accessible scatter group without the title prop that produces a native bubble", () => {
  const { props } = OpportunityPlot({ width: 540, points: [] });
  expect(props).toMatchObject({ role: "group", "aria-label": "流速与缺口密度散点图" });
  expect(props).not.toHaveProperty("title");
});

it("removes the empty SVG title that Recharts inserts even without a title prop", () => {
  const emptyTitle = { remove: vi.fn() };
  const svg = {
    querySelector: vi.fn((selector: string) => selector === ":scope > title:empty" ? emptyTitle : null),
  };
  const { props } = OpportunityPlot({ width: 540, points: [] });
  props.ref(svg);
  expect(svg.querySelector).toHaveBeenCalledWith(":scope > title:empty");
  expect(emptyTitle.remove).toHaveBeenCalledOnce();
  expect(() => props.ref(null)).not.toThrow();
});

const title = "How neural networks learn patterns";
const titleZh = "神经网络如何学习模式";
const point: OpportunityPoint = {
  x: 67, y: 75, golden: true,
  topic: {
    id: "story", title, sourceIds: ["hackernews"], velocityScore: 67, gapScore: 75,
    primaryItem: { id: "hn:1", source: "hackernews", title, region: "overseas", url: "https://news.ycombinator.com/item?id=1",
      publishedAt: null, description: "", points: 30, comments: 8, tags: [] },
    relatedItems: [], category: "ai", gapType: "deep_dive", heatIndex: 60,
    gapReason: "", keywords: [], trendStatus: "steady", sparkline: [],
  },
};

function renderTooltip(lookupTranslation = cachedTopicLookup(new Map([[title, titleZh]]), true)) {
  return renderToStaticMarkup(createElement(OpportunityTooltip, {
    id: "chart-tooltip", point, titleZh: lookupTranslation(point.topic)?.titleZh, position: { left: 26, top: 48 },
  }));
}

it("shows the cached Chinese title and the lighter English original in the floating card", () => {
  const html = renderTooltip();
  expect(html).toContain('role="tooltip"');
  expect(html).toContain(`class="bilingual-translation" lang="zh-CN">${titleZh}</span>`);
  expect(html).toContain(`class="bilingual-original" lang="en">${title}</span>`);
  expect(html.indexOf(titleZh)).toBeLessThan(html.indexOf(title));
  expect(html).toContain("流速 67 · 缺口分 75 · 深度科普");
  expect(html).toContain("Hacker News");
  expect(html).not.toContain("title=");
});

it.each([
  ["bilingual display is off", cachedTopicLookup(new Map([[title, titleZh]]), false)],
  ["no title is cached", cachedTopicLookup(new Map([["Another topic", titleZh]]), true)],
] as const)("shows one original title when %s", (_reason, lookupTranslation) => {
  const html = renderTooltip(lookupTranslation);
  expect(html).toContain(`<strong>${title}</strong>`);
  expect(html).not.toContain(titleZh);
  expect(html).not.toContain("bilingual-");
});
