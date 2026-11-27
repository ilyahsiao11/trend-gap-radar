import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { GapDistribution } from "./charts/distribution";
import { Sparkline } from "./feed";

it("renders the full sparkline description and each point's SVG tooltip", () => {
  const html = renderToStaticMarkup(createElement(Sparkline, { values: [37, 64] }));
  expect(html).toContain("<title>24 小时估算流速 · 24 小时前 · 37 分，当前 · 64 分</title>");
  expect(html).toContain("<title>24 小时前 · 37 分（估算流速）</title>");
  expect(html).toContain("<title>当前 · 64 分（估算流速）</title>");
});

it("renders the label, count and percentage in each distribution segment's SVG tooltip", () => {
  const html = renderToStaticMarkup(createElement(GapDistribution, {
    types: ["tutorial", "tutorial", "pain_point"], selected: null, onSelect: () => {},
  }));
  expect(html).toContain("<title>求教程 · 2 条 · 66.7%</title>");
  expect(html).toContain("<title>痛点吐槽 · 1 条 · 33.3%</title>");
});
