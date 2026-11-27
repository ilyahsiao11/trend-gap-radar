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
    const common = { topics: [{ ...topic, id }], deltas: new Map(), savedStatuses, cursor: null, onOpen: vi.fn() };
    const feed = renderToStaticMarkup(createElement(Feed, {
      ...common, highlights: highlightTerms("", "", null, []), onSave: vi.fn(),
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
