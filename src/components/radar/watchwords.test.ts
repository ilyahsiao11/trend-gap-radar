import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import type { WatchFilter } from "@/lib/client/watchwords";
import { WatchwordPanel } from "./watchwords";

const word = "C++ & AI";

function renderPanel(selection: WatchFilter, words: string[] = [word]) {
  return renderToStaticMarkup(createElement(WatchwordPanel, {
    radar: {
      selection, words, sessionOnly: false, setSelection: vi.fn(),
      add: vi.fn(), remove: vi.fn(), applyRestore: vi.fn(),
    },
    matches: new Map([[word, new Set(["topic"])]]), keywords: [], onSelect: vi.fn(),
  }));
}

it("offers an all-topics RSS subscription for the selected watchword with punctuation preserved", () => {
  const html = renderPanel({ word });
  expect(html).toContain('aria-label="复制此词 RSS"');
  expect(html).toContain('value="/api/rss?mode=all&amp;q=C%2B%2B+%26+AI"');
});

it.each([null, "any"] as const)("omits the word-specific RSS action for selection %s", selection => {
  expect(renderPanel(selection)).not.toContain("复制此词 RSS");
});

it("offers one-click recommendations in the empty state", () => {
  const html = renderPanel(null, []);
  expect(html).toContain('aria-label="推荐关注词"');
  expect(html.match(/aria-label="添加关注词 /g)).toHaveLength(4);
  expect(html).not.toContain("仅看命中关注词");
});

it("replaces suggestions with the saved word's match count and the watch-only filter", () => {
  const html = renderPanel(null);
  expect(html).not.toContain('aria-label="推荐关注词"');
  expect(html).toContain('aria-label="C++ &amp; AI，命中 1 个话题"');
  expect(html).toContain("仅看命中关注词");
});
