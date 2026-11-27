import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { defaultRankingSort } from "@/lib/client/filters";
import { highlightTerms } from "@/lib/client/highlight";
import type { SavedStatuses } from "@/lib/client/library";
import { summarizeTopic } from "@/lib/engine/summary";
import { Feed, Ranking } from "./feed";

it("shows the saved topic's status in both lists and leaves a matching unsaved title unmarked", () => {
  const savedStatuses: SavedStatuses = new Map([["saved", "drafting"]]);
  const topic = summarizeTopic("saved", [{
    id: "post", title: "SQLite indexes", source: "devto", region: "overseas", publishedAt: null,
    url: "https://example.org/post", points: 0, comments: 0, description: "", tags: [],
  }], 0);

  for (const id of ["saved", "unsaved"]) {
    const common = { topics: [{ ...topic, id }], deltas: new Map(), savedStatuses, cursor: null,
      highlights: highlightTerms("", "", null, []), onOpen: vi.fn() };
    const feed = renderToStaticMarkup(createElement(Feed, {
      ...common, onSave: vi.fn(),
    }));
    const ranking = renderToStaticMarkup(createElement(Ranking, {
      ...common, sort: defaultRankingSort, onSort: vi.fn(),
    }));
    const saved = id === "saved";
    expect(feed).toContain(`aria-pressed="${saved}"`);
    expect(feed).toContain(saved ? "起稿中</button>" : "收藏</button>");
    expect(ranking.includes('class="writing-status-badge"')).toBe(saved);
    expect(ranking.includes(">起稿中</span>")).toBe(saved);
  }
});

it.each(["claude agent", "Ｃｌａｕｄｅ　ａｇｅｎｔ"])("marks title and summary terms under the list query %s", query => {
  const topic = summarizeTopic("found", [{
    id: "post", source: "devto", region: "overseas", publishedAt: null, url: "https://example.org/post",
    title: "Claude & agent", description: "让 ＡＧＥＮＴ 调用 Ｃｌａｕｄｅ。", tags: [], points: 0, comments: 0,
  }], 0);
  const common = { topics: [topic], deltas: new Map(), savedStatuses: new Map(), cursor: null,
    highlights: highlightTerms(query, "", null, []), onOpen: vi.fn() };
  const marks = (html: string) => Array.from(html.matchAll(/<mark class="radar-highlight">([^<]*)<\/mark>/g), match => match[1]);
  const feed = renderToStaticMarkup(createElement(Feed, { ...common, onSave: vi.fn() }));
  const ranking = renderToStaticMarkup(createElement(Ranking, { ...common, sort: defaultRankingSort, onSort: vi.fn() }));

  expect(marks(feed)).toEqual(["Claude", "agent", "ＡＧＥＮＴ", "Ｃｌａｕｄｅ"]);
  expect(marks(ranking)).toEqual(["Claude", "agent"]);
});

it.each(["feed", "ranking"])("makes the next page's %s title available for focus when the drawer closes", view => {
  const topic = summarizeTopic("example", [{
    id: "post", source: "devto", region: "overseas", publishedAt: null, title: "SQLite indexes",
    url: "https://example.org/post", description: "", points: 0, comments: 0, tags: [],
  }], 0);
  const topics = Array.from({ length: 25 }, (_, index) => ({ ...topic, id: String(index + 1), title: `Topic ${index + 1}` }));
  const common = { topics, cursor: { id: "25" }, suspendCursorFocus: true,
    deltas: new Map(), savedStatuses: new Map(), highlights: highlightTerms("", "", null, []), onOpen: vi.fn() };
  const html = renderToStaticMarkup(view === "feed"
    ? createElement(Feed, { ...common, onSave: vi.fn() })
    : createElement(Ranking, { ...common, sort: defaultRankingSort, onSort: vi.fn() }));
  expect(html).toContain('data-topic-id="25" data-cursor="true"');
  expect(html.match(/<button[^>]*aria-current="true"[^>]*>Topic 25<\/button>/g)).toHaveLength(1);
});
