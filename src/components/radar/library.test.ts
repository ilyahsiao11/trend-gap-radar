import { createElement } from "react";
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

function renderLibrary(allEntries: LibraryEntry[], entries = allEntries) {
  return renderToStaticMarkup(createElement(Library, {
    entries, allEntries, watchwords: ["SQLite"], searchRef: { current: null },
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
    expect(html).not.toContain("重置筛选");
  });

  it("offers a filter reset when saved topics exist outside the active sources", () => {
    const html = renderLibrary([saved], []);
    expect(html).toContain("没有符合筛选的收藏");
    expect(html).toContain("重置筛选</button>");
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
