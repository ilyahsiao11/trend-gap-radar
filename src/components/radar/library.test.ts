import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { LibraryEntry } from "@/lib/client/library";
import { Library } from "./library";

const saved: LibraryEntry = {
  topic: {
    archived: true, id: "sqlite", title: "SQLite indexes", date: "2026-11-27",
    url: "https://example.org/sqlite", sourceIds: ["devto"], heatIndex: 72,
    velocityScore: 65, gapType: "tutorial", gapScore: 60, gapReason: "演示索引的使用方法。",
  },
  savedAt: "2026-11-27T06:00:00Z", note: "", status: "planned",
};

function renderLibrary(allEntries: LibraryEntry[], entries = allEntries, filters: Partial<Pick<ComponentProps<typeof Library>, "query" | "gap">> = {}) {
  return renderToStaticMarkup(createElement(Library, {
    entries, allEntries, watchwords: ["SQLite"], searchRef: { current: null },
    query: "", gap: null, ...filters, onQuery: vi.fn(), onGap: vi.fn(),
    onBrowseGolden: vi.fn(), onOpen: vi.fn(), onSave: vi.fn(), onNote: vi.fn(), onStatus: vi.fn(),
    onReset: vi.fn(), onClearPublished: vi.fn(), onRestore: vi.fn(),
  }));
}

describe("library empty actions", () => {
  it("offers golden topics and JSON import as keyboard-accessible buttons in an empty library", () => {
    const html = renderLibrary([]);
    expect(html).toMatch(/<button type="button"[^>]*>去精选页看黄金选题<\/button>/);
    expect(html).toMatch(/<button type="button"[^>]*>导入 JSON 备份<\/button>/);
    expect(html.match(/<input type="file"[^>]+>/g)).toHaveLength(1);
    expect(html).toContain('accept=".json,application/json"');
    expect(html).not.toContain("显示全部选题");
    expect(html).not.toContain("选题库进度概览");
  });

  it("offers a filter reset when saved topics exist outside the active sources", () => {
    const html = renderLibrary([saved], []);
    expect(html).toContain("没有符合筛选的收藏");
    expect(html).toContain("显示全部选题</button>");
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*title="复制当前列表中的 0 条收藏"/);
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*title="导出当前列表中的 0 条收藏"/);
    expect(html).not.toContain("去精选页看黄金选题");
    expect(html).not.toContain("导入 JSON 备份</button>");
  });

  it("replaces the invitation with the saved topic and keeps the toolbar import available", () => {
    const html = renderLibrary([saved]);
    expect(html).toContain("SQLite indexes</button>");
    expect(html).not.toContain('class="idea-empty"');
    expect(html).toContain('aria-label="导入"');
  });
});

describe("library progress and ordering", () => {
  const revised: LibraryEntry = {
    ...saved, topic: { ...saved.topic, id: "cache", title: "Cache report" },
    savedAt: "2026-11-21T09:00:00Z", updatedAt: "2026-11-28T07:12:30Z",
    note: "研究读写模式", status: "drafting",
  };

  it("restores the visible search and gap controls and filters saved ideas by both", () => {
    const alternative = { ...saved, topic: { ...saved.topic, id: "other", gapType: "alternative" as const } };
    const entries = [saved, revised, alternative];
    const html = renderLibrary(entries, entries, { query: "SQLite", gap: "tutorial" });
    expect(html).toContain('value="SQLite"');
    expect(html).toContain('<option value="tutorial" selected="">');
    expect(html.match(/class="idea-record"/g)).toHaveLength(1);
    expect(html).toMatch(/<mark\b[^>]*>SQLite<\/mark>/);
    expect(html).toContain('title="复制当前列表中的 1 条收藏"');
    expect(html).toContain('title="导出当前列表中的 1 条收藏"');
    expect(html).toContain('title="备份全部收藏和关注词"');
  });

  it("keeps the whole collection in the overview when a source filter hides a draft", () => {
    const html = renderLibrary([saved, revised], [saved]);
    expect(html).not.toContain("Cache report");
    for (const [label, count] of [["总收藏", 2], ["待写", 1], ["起稿中", 1], ["已发布", 0], ["含备注", 1]]) {
      expect(html).toContain(`aria-pressed="false">${label} <b>${count}</b></button>`);
    }
    expect(html).toContain('<div class="idea-progress" aria-hidden="true">');
    expect(html).toContain('<span data-stage="published" style="flex-grow:0">');
  });

  it("exposes all five overview filters as buttons and selects the full collection initially", () => {
    const html = renderLibrary([saved, revised]);
    const controls = html.match(/class="idea-counts"[^>]*>(.*?)<\/div>/)?.[1];
    expect(controls).toBeDefined();
    expect(controls!.match(/<button type="button"/g)).toHaveLength(5);
    expect(controls!.match(/aria-pressed="true"/g)).toHaveLength(1);
    expect(controls).toContain('aria-pressed="true">总收藏 <b>2</b></button>');
  });

  it("renders recent edits first and exposes all three ordering choices beside search", () => {
    const html = renderLibrary([saved, revised]);
    const titles = Array.from(html.matchAll(/class="idea-open">([^<]+)<\/button>/g), match => match[1]);
    expect(titles).toEqual(["Cache report", "SQLite indexes"]);
    const selector = html.match(/<select aria-label="选题库排序">([\s\S]*?)<\/select>/)?.[1];
    expect(selector).toContain('<option value="updated" selected="">最近更新</option>');
    expect(selector).toContain('<option value="gap">按缺口分</option>');
    expect(selector).toContain('<option value="velocity">按流速</option>');
  });
});

describe("saved topic card metadata", () => {
  it("displays the velocity and gap scores of the visible topic beside its gap type", () => {
    const visible = { ...saved, topic: { ...saved.topic, velocityScore: 86, gapScore: 77 } };
    const html = renderLibrary([saved], [visible]);
    expect(html).toMatch(/class="feed-score"[^>]*aria-label="流速 86 分"[^>]*>[\s\S]*?<\/svg>86<\/span>/);
    expect(html).toContain('<span class="idea-gap-score">缺口 77</span>');
    expect(html).toContain("求教程</span>");
  });

  it("keeps a zero velocity visible and omits the gap metric for an ordinary topic", () => {
    const ordinary = { ...saved, topic: { ...saved.topic, velocityScore: 0, gapScore: 0, gapType: null } };
    const html = renderLibrary([ordinary]);
    expect(html).toContain('aria-label="流速 0 分"');
    expect(html).not.toContain('class="idea-gap-score"');
    expect(html).not.toContain('class="feed-gap-badge"');
  });

  it("offers a separate, named copy action for each saved item", () => {
    const other = { ...saved, topic: { ...saved.topic, id: "cache", title: "Cache report" } };
    const html = renderLibrary([saved, other]);
    expect(html.match(/class="topic-copy"/g)).toHaveLength(2);
    for (const title of [saved.topic.title, other.topic.title]) {
      expect(html).toContain(`aria-label="复制选题：${title}"`);
    }
    expect(html).toContain('title="复制当前列表中的 2 条收藏"');
  });
});
