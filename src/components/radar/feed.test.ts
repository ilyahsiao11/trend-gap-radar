import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { defaultRankingSort } from "@/lib/client/filters";
import { highlightTerms } from "@/lib/client/highlight";
import type { SavedStatuses } from "@/lib/client/library";
import { summarizeTopic } from "@/lib/engine/summary";
import type { SourceItem, TopicCluster } from "@/lib/types";
import { Feed, Ranking, RightRail } from "./feed";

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

it("labels entity resonance on ranking rows independently of gap type or platform count", () => {
  const post: SourceItem = {
    id: "codex", title: "Codex", source: "devto", region: "overseas", publishedAt: null,
    url: "https://example.org/codex", description: "", tags: [], points: 0, comments: 0,
  };
  const crossPost = summarizeTopic("cross-post", [post, { ...post, id: "mirror", source: "v2ex", region: "cn" }], 0);
  const shared: TopicCluster = { ...crossPost, id: "shared", gapType: null,
    resonance: { entity: "Codex & MCP", sourceGroups: [["devto"], ["v2ex"]] } };
  function render(topic: TopicCluster) {
    return renderToStaticMarkup(createElement(Ranking, {
      topics: [topic], cursor: null, sort: defaultRankingSort, onSort: vi.fn(), onOpen: vi.fn(),
      highlights: highlightTerms("", "", null, []), deltas: new Map(), savedStatuses: new Map(),
    }));
  }
  const badge = 'title="跨平台共振 · Codex &amp; MCP">共振</span>';
  expect(render(shared)).toContain(badge);
  const tutorial = render({ ...shared, gapType: "tutorial" });
  expect(tutorial).toContain(badge);
  expect(tutorial).toContain("求教程");
  expect(crossPost.sourceIds).toHaveLength(2);
  expect(render(crossPost)).not.toContain("共振");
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

it("renders Top 5 in the supplied drawer order, showing only applicable platform and writing labels", () => {
  const post: SourceItem = {
    id: "dev", source: "devto", region: "overseas", publishedAt: null, title: "SQLite indexes",
    url: "https://example.org/dev", description: "", points: 0, comments: 0, tags: [],
  };
  const topic = summarizeTopic("solo", [post], 0);
  const shared: TopicCluster = { ...topic, id: "shared", sourceIds: ["devto", "v2ex"] };
  const topTopics = [shared, { ...topic, id: "draft" }, { ...topic, id: "published" }, topic];
  const savedStatuses: SavedStatuses = new Map([["shared", "planned"], ["draft", "drafting"], ["published", "published"]]);
  const markup = renderToStaticMarkup(createElement(RightRail, {
    topTopics, savedStatuses, keywords: [], keyword: "", onOpen: vi.fn(), onRank: vi.fn(), onKeyword: vi.fn(), children: null,
  }));
  const buttons = [...markup.matchAll(/<button[^>]*data-rail-topic-id="([^"]+)"[^>]*>[\s\S]*?<\/button>/g)];
  expect(buttons.map(button => button[1])).toEqual(topTopics.map(item => item.id));
  expect(buttons.every(button => button[0].includes('aria-haspopup="dialog"'))).toBe(true);
  expect(buttons[0][0]).toContain('title="Dev.to、V2EX">2 平台');
  expect(buttons[0][0]).toContain('已收入选题库 · 待写');
  expect(buttons[1][0]).toContain('已收入选题库 · 起稿中');
  expect(buttons[2][0]).toContain('已收入选题库 · 已发布');
  expect(buttons.slice(1).every(button => !button[0].includes(" 平台"))).toBe(true);
  expect(buttons[3][0]).not.toContain('feed-top-meta');
});
