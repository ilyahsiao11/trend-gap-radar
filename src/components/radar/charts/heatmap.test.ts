import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import type { TopicCluster } from "@/lib/types";
import { Heatmap } from "./heatmap";

it("describes heatmap values and readings without a native row or cell tooltip", () => {
  const topic = {
    category: "ai", heatIndex: 75,
    primaryItem: { source: "hackernews", region: "overseas" },
    relatedItems: [{ source: "v2ex", region: "cn" }],
  } as TopicCluster;
  const html = renderToStaticMarkup(createElement(Heatmap, { topics: [topic], selected: "ai", onSelect: vi.fn() }));
  expect(html).toContain('aria-label="跨平台信息差热力图"');
  expect(html).toContain('aria-label="筛选领域：人工智能"');
  expect(html).toContain('aria-description="海外讨论 1 条"');
  expect(html).toContain('aria-description="中文讨论 1 条"');
  expect(html).toContain("两个地区的热度占比持平");
  expect(html).not.toMatch(/\stitle="|<title/);
});
