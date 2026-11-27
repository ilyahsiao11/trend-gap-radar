import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { parseUrlState } from "@/lib/client/url-state";
import { copyFilterLink, FilterSummary } from "./filter-summary";

const site = "https://radar.example";
const current = new URL("/radar?ref=a&tab=featured&q=old&ref=b#review", site);
const shareState = parseUrlState(new URL("/?tab=ranking&filter=cn&keyword=codex&q=C%2B%2B", site));
const expected = site + "/radar?ref=a&tab=ranking&ref=b&filter=cn&keyword=codex&q=C%2B%2B#review";

afterEach(() => vi.unstubAllGlobals());

describe("copying the active filter link", () => {
  it("copies an absolute URL from the current filters while preserving other parameters and the anchor", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    const result = await copyFilterLink(current, shareState);
    expect(result.copied).toBe(true);
    expect(writeText).toHaveBeenCalledExactlyOnceWith(expected);
    expect(current.searchParams.get("q")).toBe("old");
  });

  it("keeps the exact share URL available for manual copying when clipboard permission is denied", async () => {
    vi.stubGlobal("navigator", { clipboard: { writeText: vi.fn().mockRejectedValue(new Error("Permission denied")) } });
    expect(await copyFilterLink(current, shareState)).toEqual({ state: shareState, copied: false, url: expected });
  });

  it("copies the current named platform in place of a stale source list", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    const state = parseUrlState(new URL("/?source=zhihu&tab=ranking", site));
    await copyFilterLink(new URL("/?sources=devto,reddit#review", site), state);
    expect(writeText).toHaveBeenCalledExactlyOnceWith(site + "/?tab=ranking&source=zhihu#review");
  });

  it.each(["golden", "resonance"])("copies the active %s ranking instead of the previous feed address", async filter => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    const state = parseUrlState(new URL("/?tab=ranking&filter=" + filter, site));
    await copyFilterLink(new URL("/?filter=new#review", site), state);
    expect(writeText).toHaveBeenCalledExactlyOnceWith(site + "/?tab=ranking&filter=" + filter + "#review");
  });

  it("copies enough information to reopen a multi-source view with different local preferences", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    const state = parseUrlState(new URL("/?sources=v2ex,douyin", site));
    await copyFilterLink(new URL("/", site), state);
    const copied = new URL(writeText.mock.calls[0][0]);
    expect(parseUrlState(copied).enabledSources).toEqual(["v2ex", "douyin"]);
  });
});

describe("filter summary actions", () => {
  function searchSummary(q: string, words: string[], view: "feed" | "ranking" = "feed") {
    return renderToStaticMarkup(createElement(FilterSummary, {
      labels: ["中文社区"], chips: [], total: 0, shareState: { ...shareState, view, q },
      watch: { words, add: vi.fn() }, onClear: vi.fn(),
    }));
  }

  it.each(["feed", "ranking"] as const)("offers to watch a new search before copy and clear in %s", view => {
    const html = searchSummary("　大额存单　", ["尊界"], view);
    expect(html).toMatch(/class="filter-watchword"[^>]*>[\s\S]*?设为关注词[\s\S]*?复制链接[\s\S]*?清除筛选/u);
  });

  it.each([
    { q: "", words: [] }, { q: "　\t ", words: [] },
    { q: " ＣｏＤｅＸ ", words: ["codex"] }, { q: "agent sdk", words: ["ＡＧＥＮＴ　ＳＤＫ"] },
    { q: "another", words: Array.from({ length: 12 }, (_, i) => String(i)) },
  ])("hides the watch action for unavailable queries or a full watchlist: $q", ({ q, words }) => {
    const html = searchSummary(q, words);
    expect(html).not.toContain("filter-watchword");
    expect(html).toContain("复制链接");
  });

  it.each([
    { labels: ["黄金选题"], chipLabels: [] },
    { labels: ["搜索「Claude」"], chipLabels: [] },
    { labels: [], chipLabels: ["关注词「C++」"] },
    { labels: [], chipLabels: ["求教程", "#codex"] },
  ])("places copy immediately before clear for $labels $chipLabels", ({ labels, chipLabels }) => {
    const chips = chipLabels.map(label => ({ label, clear: vi.fn() }));
    const html = renderToStaticMarkup(createElement(FilterSummary, { labels, chips, total: 0, shareState, onClear: vi.fn() }));
    expect(html).toContain('class="filter-summary-count" aria-live="polite">0 条');
    expect(html).toMatch(/class="filter-copy-link"[^>]*>[\s\S]*?复制链接<\/span><\/button><button[^>]*>[\s\S]*?清除筛选<\/button>/u);
    expect(html).not.toContain("复制失败");
  });

  it("leaves the summary and share action out when no filters are active", () => {
    expect(renderToStaticMarkup(createElement(FilterSummary, {
      labels: [], chips: [], total: 155, shareState: parseUrlState(new URL(site)), onClear: vi.fn(),
    }))).toBe("");
  });
});
