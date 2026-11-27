import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import type { WatchFilter } from "@/lib/client/watchwords";
import { WatchwordPanel } from "./watchwords";

const word = "C++ & AI";

function renderPanel(selection: WatchFilter) {
  return renderToStaticMarkup(createElement(WatchwordPanel, {
    radar: {
      selection, words: [word], sessionOnly: false, setSelection: vi.fn(),
      add: vi.fn(), remove: vi.fn(), applyRestore: vi.fn(),
    },
    matches: new Map(), onSelect: vi.fn(),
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
