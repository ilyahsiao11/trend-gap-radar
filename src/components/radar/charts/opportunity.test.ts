import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { OpportunityChart, OpportunityPlot } from "./opportunity";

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
