import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { sources } from "@/config/sources";
import { sourcesForPreset } from "@/lib/client/source-presets";
import { Navigation } from "./navigation";

const all = sourcesForPreset("all");

it.each([
  [16, all],
  [8, sourcesForPreset("cn")],
  [1, ["zhihu"]],
  [0, []],
] as const)("exposes the enabled source count on the mobile menu at %i", (count, enabled) => {
  const html = renderToStaticMarkup(createElement(Navigation, {
    view: "digest", enabled: [...enabled], savedCount: 0, data: null, busy: false, cache: "", local: false, syncError: "",
    autoRefresh: false, onAutoRefresh: vi.fn(), onPreset: vi.fn(), onHelp: vi.fn(), onToggle: vi.fn(),
    onView: vi.fn(), onRefresh: vi.fn(),
  }));
  const menu = html.match(/<button\b[^>]*class="icon-control mobile-menu-toggle"[^>]*>.*?<\/button>/u)?.[0];
  expect(menu).toBeDefined();
  expect(menu).toContain('aria-haspopup="dialog"');
  expect(menu).toContain('aria-expanded="false"');
  expect(html).toContain(`信源监测 <span>${count}/16</span>`);
  for (const id of all) {
    expect(html).toContain(`aria-label="${sources[id].name} 信源"`);
  }
  if (count < all.length) {
    expect(menu).toContain(`aria-label="打开导航菜单，当前已选 ${count}/${all.length} 个信源"`);
    expect(menu).toContain(`<span class="mobile-source-count" aria-hidden="true">${count}/${all.length}</span>`);
  } else {
    expect(menu).toContain('aria-label="打开导航"');
    expect(menu).not.toContain("mobile-source-count");
  }
});
