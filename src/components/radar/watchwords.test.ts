import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { highlightTerms } from "@/lib/client/highlight";
import { cachedTopicLookup } from "@/lib/client/translations";
import { filterWatchedTopics, watchwordMatches, type WatchFilter } from "@/lib/client/watchwords";
import { summarizeTopic } from "@/lib/engine/summary";
import { BilingualText } from "./bilingual-text";
import { HighlightedText } from "./feed";
import { WatchwordCleanup, WatchwordPanel, type WordPanelTab } from "./watchwords";

const word = "C++ & AI";

function renderPanel(selection: WatchFilter, words: string[] = [word], matches = new Map([[word, new Set(["topic"])]]),
  tabs?: { activeTab: WordPanelTab; muteWords: string[] }) {
  return renderToStaticMarkup(createElement(WatchwordPanel, {
    radar: {
      selection, words, sessionOnly: false, setSelection: vi.fn(),
      add: vi.fn(), remove: vi.fn(), applyRestore: vi.fn(), clear: vi.fn(),
    },
    matches, keywords: [], onSelect: vi.fn(), onNotice: vi.fn(),
    ...(tabs && { activeTab: tabs.activeTab, onTabChange: vi.fn(),
      mute: { words: tabs.muteWords, sessionOnly: false, add: vi.fn(), remove: vi.fn(), clear: vi.fn() } }),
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

it("uses one panel with accessible tabs and only renders the current tab's controls", () => {
  const watch = renderPanel({ word }, [word], undefined, { activeTab: "watch", muteWords: ["绯闻"] });
  expect(watch).toContain('role="tablist" aria-label="词表管理"');
  expect(watch).toContain('id="word-tab-watch" aria-controls="watchword-panel-view" aria-selected="true"');
  expect(watch).toContain('id="word-tab-mute" aria-controls="muteword-panel" aria-selected="false"');
  expect(watch).toContain('aria-label="复制此词 RSS"');
  expect(watch).not.toContain('aria-label="新屏蔽词"');
  const mute = renderPanel({ word }, [word], undefined, { activeTab: "mute", muteWords: ["绯闻"] });
  expect(mute).toContain('id="word-tab-mute" aria-controls="muteword-panel" aria-selected="true"');
  expect(mute).toContain('aria-label="新屏蔽词"');
  expect(mute).toContain('aria-label="删除屏蔽词 绯闻"');
  expect(mute).not.toMatch(/复制此词 RSS|仅看命中关注词/u);
});

it.each([0, 2, 3, 12])("offers explicit two-step mute-word cleanup with %i words", count => {
  const html = renderPanel(null, [word], undefined,
    { activeTab: "mute", muteWords: Array.from({ length: count }, (_, index) => "mute " + index) });
  expect(html.includes('aria-label="清空屏蔽词"')).toBe(count >= 3);
  expect(html).not.toContain("确认清空");
});

it.each([true, false])("shows the live translated watchword count and matching highlights when bilingual mode is %s", enabled => {
  const title = "Recent advances in data storage";
  const description = "Comparing practical options for long-term storage.";
  const topic = summarizeTopic("disk", [{
    id: "disk", source: "hackernews", region: "overseas", title, description, tags: [],
    url: "https://example.org/disk", publishedAt: null, points: 5, comments: 1,
  }], 0);
  const watched = "机械硬盘";
  const words = [watched];
  const selection = { word: watched };
  const lookup = cachedTopicLookup(new Map([[description, "比较机械硬盘的长期存储方案。"]]), enabled);
  const matches = watchwordMatches([topic], words, lookup);
  expect(renderPanel(selection, words, matches)).toContain(`aria-label="${watched}，命中 ${enabled ? 1 : 0} 个话题"`);
  expect(filterWatchedTopics([topic], selection, matches)).toEqual(enabled ? [topic] : []);
  expect(filterWatchedTopics([topic], "any", matches)).toEqual(enabled ? [topic] : []);

  const terms = highlightTerms("", "", selection, words);
  const html = renderToStaticMarkup(createElement(BilingualText, {
    original: description, translation: lookup(topic)?.summaryZh,
    highlight: text => createElement(HighlightedText, { text, terms }),
  }));
  expect(html.includes('<mark class="radar-highlight">机械硬盘</mark>')).toBe(enabled);
  expect(html).toContain(description);
});

it.each([0, 1, 2, 3, 12])("offers inline cleanup only for three or more watchwords (%i saved)", count => {
  const html = renderPanel(null, Array.from({ length: count }, (_, index) => "word" + index));
  expect(html.includes('aria-label="清空关注词"')).toBe(count >= 3);
  expect(html).not.toContain("确认清空");
});

function cleanupControls() {
  const words = ["Codex", "NAS", "独立开发"];
  let pending: readonly string[] | null = null;
  const onConfirm = vi.fn();
  const render = (current = words) => WatchwordCleanup({
    words: current, pending, onPending: next => { pending = next; }, onConfirm,
  })!;
  return { words, render, onConfirm };
}

it("requests confirmation without deleting and allows cancellation in place", () => {
  const { render, onConfirm } = cleanupControls();
  render().props.children[0].props.onClick();
  expect(renderToStaticMarkup(render())).toContain("确认清空");
  expect(onConfirm).not.toHaveBeenCalled();
  render().props.children[0].props.onClick();
  expect(renderToStaticMarkup(render())).not.toContain("确认清空");
  expect(onConfirm).not.toHaveBeenCalled();
});

it("clears exactly the displayed words after explicit confirmation", () => {
  const { render, words, onConfirm } = cleanupControls();
  render().props.children[0].props.onClick();
  render().props.children[1].props.onClick();
  expect(onConfirm).toHaveBeenCalledExactlyOnceWith(words);
  expect(renderToStaticMarkup(render())).not.toContain("确认清空");
});

it("disarms a pending confirmation when another tab updates the displayed words", () => {
  const { render, words, onConfirm } = cleanupControls();
  render().props.children[0].props.onClick();
  expect(renderToStaticMarkup(render([...words, "Rust"]))).not.toContain("确认清空");
  expect(onConfirm).not.toHaveBeenCalled();
});
