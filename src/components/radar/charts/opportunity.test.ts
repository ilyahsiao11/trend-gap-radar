import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { OpportunityChart } from "./opportunity";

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
