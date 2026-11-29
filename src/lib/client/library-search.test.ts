import { describe, expect, it } from "vitest";
import { changeEntry, libraryMarkdown, libraryOverview, sortLibrary, type LibraryEntry } from "./library";
import { filterLibrary, libraryEntriesFrom, libraryReadingSequence, librarySourceOptions, nextLibraryFilter, type LibraryFilter } from "./library-search";
import { detailNeighbors } from "./shortcuts";
import type { SourceId } from "../types";

const guide = {
  topic: {
    archived: true, id: "guide", title: "Ｃｌａｕｄｅ Code 入门", date: "2026-11-27",
    sourceIds: ["v2ex"], url: "https://example.org/guide", velocityScore: 72, heatIndex: 63,
    gapType: "tutorial", gapReason: "解释上下文窗口的限制", gapScore: 85,
  },
  status: "drafting", note: "补测 C++ 的 [api] 示例", savedAt: "2026-11-27T09:00:00Z",
} satisfies LibraryEntry;

const comparison = {
  ...guide,
  topic: { ...guide.topic, id: "comparison", gapType: "alternative", gapReason: "比较不同方案的成本" },
  status: "published", note: "核对预算",
} satisfies LibraryEntry;
const entries = [comparison, guide];

describe("the saved-topic reading sequence", () => {
  const fast = { ...guide, topic: { ...guide.topic, id: "fast", velocityScore: 90, gapScore: 61 } };
  const otherSource: LibraryEntry = { ...guide, topic: { ...guide.topic, id: "other", sourceIds: ["zhihu"] } };
  const collection: LibraryEntry[] = [fast, otherSource, comparison, guide];

  function openDrafts(sort: "velocity" | "gap") {
    const ranked = sortLibrary(libraryEntriesFrom(collection, "v2ex"), sort);
    return libraryReadingSequence(filterLibrary(ranked, "tutorial", "drafting", "Claude 示例"));
  }

  it.each([
    ["velocity", "fast", "guide"], ["gap", "guide", "fast"],
  ] as const)("follows the %s sort and the visible search, source, gap and status intersection", (sort, first, last) => {
    const sequence = openDrafts(sort);
    expect(sequence.map(topic => topic.id)).toEqual([first, last]);
    expect(detailNeighbors(sequence, first)).toMatchObject({ index: 0, total: 2, previous: null, next: { id: last } });
    expect(detailNeighbors(sequence, last)).toMatchObject({ previous: { id: first }, next: null });
  });

  it.each(["unbookmark", "publish"] as const)("keeps the opened current topic and its neighbor after %s", action => {
    const sequence = openDrafts("gap");
    const changed = changeEntry(guide, guide.topic, action === "publish" ? { status: "published" } : undefined);
    const remaining = changed ? [changed, fast] : [fast];
    const visible = filterLibrary(remaining, "tutorial", "drafting", "Claude");
    expect(libraryReadingSequence(visible)).toEqual([fast.topic]);
    expect(detailNeighbors(sequence, guide.topic.id)).toEqual({ index: 0, total: 2, previous: null, next: fast.topic });
    expect(detailNeighbors(sequence, fast.topic.id)?.previous).toBe(guide.topic);
  });

  it("uses the temporarily displayed note editor and omits the pager after reopening a single match", () => {
    const edited = { ...guide, note: "" };
    const rows = [fast, edited];
    const editing = libraryReadingSequence(filterLibrary(rows, "tutorial", "withNotes", "示例", edited.topic.id));
    const afterBlur = libraryReadingSequence(filterLibrary(rows, "tutorial", "withNotes", "示例"));
    expect(editing).toEqual([fast.topic, edited.topic]);
    expect(afterBlur).toEqual([fast.topic]);
    expect(detailNeighbors(afterBlur, fast.topic.id)).toBeNull();
  });
});

describe("library platform filters", () => {
  function savedTopic(title: string, sources: SourceId[], score: number, changes: Partial<Omit<LibraryEntry, "topic">> = {}): LibraryEntry {
    return { ...guide, ...changes, topic: { ...guide.topic, id: title, title, sourceIds: sources, gapScore: score } };
  }
  const shared = savedTopic("Claude migration", ["v2ex", "zhihu", "zhihu"], 78);
  const high = savedTopic("Claude guide", ["zhihu"], 91);
  const published = savedTopic("Claude launch", ["zhihu"], 96, { status: "published" });
  const noNote = savedTopic("Claude draft", ["zhihu"], 86, { note: "　 " });
  const other = savedTopic("Claude runtime", ["hackernews"], 92);
  const records = [other, shared, noNote, high, published, comparison];

  it("counts each saved topic once per covered platform and follows the registry order", () => {
    expect(librarySourceOptions(records)).toEqual([
      { id: "hackernews", name: "Hacker News", count: 1 },
      { id: "v2ex", name: "V2EX", count: 2 },
      { id: "zhihu", name: "知乎热榜", count: 4 },
    ]);
    expect(librarySourceOptions([])).toEqual([]);
  });

  it("includes related-platform coverage, preserves input order and can return to all platforms", () => {
    expect(libraryEntriesFrom(records, "zhihu")).toEqual([shared, noNote, high, published]);
    expect(libraryEntriesFrom(records, "v2ex")).toEqual([shared, comparison]);
    expect(libraryEntriesFrom(records, "reddit")).toEqual([]);
    expect(libraryEntriesFrom(records, null)).toEqual(records);
  });

  it.each([
    ["drafting", ["Claude guide", "Claude draft", "Claude migration"]],
    ["withNotes", ["Claude guide", "Claude migration", "Claude launch"]],
  ] as const)("exports the source, text, gap and %s intersection in selected order within each status", (filter, titles) => {
    const sorted = sortLibrary(libraryEntriesFrom(records, "zhihu"), "gap");
    const visible = filterLibrary(sorted, "tutorial", filter, "Ｃｌａｕｄｅ 窗口");
    const markdown = libraryMarkdown(visible, "2026-11-28");
    expect([...markdown.matchAll(/^### (.*)$/gm)].map(match => match[1])).toEqual(titles);
    expect(markdown).toContain(`共 ${visible.length} 条选题`);
    expect(markdown).toContain("V2EX、知乎热榜");
  });

  it("cannot reinsert the focused note editor when its platform is excluded", () => {
    const visible = libraryEntriesFrom(records, "hackernews");
    expect(filterLibrary(visible, "tutorial", "withNotes", "不存在", shared.topic.id)).toEqual([]);
  });
});

describe("library text search", () => {
  it.each([
    ["case-insensitive title substring", "aUdE", entries],
    ["gap reason", "窗口", [guide]],
    ["personal note", "预算", [comparison]],
    ["empty query", " \t\n　", entries],
  ] as const)("matches %s in saved order", (_label, query, expected) => {
    expect(filterLibrary(entries, "all", "all", query)).toEqual(expected);
  });

  it("requires every normalized term even when terms match different fields", () => {
    expect(filterLibrary(entries, "all", "all", "ｃｏｄｅ　 窗口\n示例")).toEqual([guide]);
    expect(filterLibrary(entries, "all", "all", "code　窗口 预算")).toEqual([]);
  });

  it("finds normalized terms across styles and archived fields while respecting the other filters", () => {
    const entry: LibraryEntry = { ...guide, savedBriefs: {
      wechat: { savedAt: guide.savedAt, brief: {
        titles: ["型录预览"], angle: "仓库调度", outline: ["运行 ＥＸＰＬＡＩＮ"], factChecks: ["核验样本偏差"],
      } },
      video: { savedAt: guide.savedAt, brief: {
        titles: ["行走演示"], angle: "镜头对照", outline: ["记录低频噪声"], factChecks: ["检查采访许可"],
      } },
    } };
    for (const query of ["型录预览", "仓库调度", "explain", "样本偏差", "视频脚本 采访许可", "窗口　EXPLAIN 低频噪声 示例"]) {
      expect(filterLibrary([entry, comparison], "tutorial", "drafting", query)).toEqual([entry]);
    }
    expect(filterLibrary([entry, comparison], "alternative", "drafting", "型录预览")).toEqual([]);
    expect(filterLibrary([entry, comparison], "tutorial", "published", "型录预览")).toEqual([]);
    expect(filterLibrary([guide, comparison], "all", "all", "EXPLAIN")).toEqual([]);
  });

  it("combines query, status, and gap type without reordering the input", () => {
    expect(filterLibrary(entries, "alternative", "published", "Claude")).toEqual([comparison]);
    expect(filterLibrary(entries, "tutorial", "published", "Claude")).toEqual([]);
    expect(filterLibrary(entries, "all", "drafting", "预算")).toEqual([]);
    expect(entries).toEqual([comparison, guide]);
  });

  it("treats punctuation literally and searches only the three displayed text fields", () => {
    expect(filterLibrary(entries, "all", "all", "C++ [API]")).toEqual([guide]);
    expect(filterLibrary(entries, "all", "all", ".*")).toEqual([]);
    expect(filterLibrary(entries, "all", "all", "v2ex")).toEqual([]);
    expect(filterLibrary(entries, "all", "all", "example.org")).toEqual([]);
  });

  it("keeps the focused note editor through a text mismatch until blur, respecting both facet filters", () => {
    const edited = { ...guide, note: "" };
    expect(filterLibrary([edited], "tutorial", "drafting", "示例", guide.topic.id)).toEqual([edited]);
    expect(filterLibrary([edited], "tutorial", "drafting", "示例")).toEqual([]);
    expect(filterLibrary([edited], "alternative", "drafting", "示例", guide.topic.id)).toEqual([]);
    expect(filterLibrary([edited], "tutorial", "planned", "示例", guide.topic.id)).toEqual([]);
  });

  const english: LibraryEntry = {
    ...guide, topic: { ...guide.topic, id: "network-storage", title: "Neural networks for storage", gapReason: "比较不同方案" },
    note: "补充上线实测",
  };
  const lookupTranslation = (topic: LibraryEntry["topic"]) => topic.id === english.topic.id
    ? { titleZh: "用于存储的神经网络", summaryZh: "报告比较不同硬盘的使用量" } : undefined;

  it.each(["神经网络", "硬盘", "神经网络　硬盘", "Neural 硬盘 实测"])(
    "finds %s using translated fields, original title and notes only while translations are exposed",
    query => {
      expect(filterLibrary([guide, english], "tutorial", "drafting", query, undefined, lookupTranslation)).toEqual([english]);
      expect(filterLibrary([guide, english], "tutorial", "drafting", query, undefined, () => undefined)).toEqual([]);
      expect(filterLibrary([guide, english], "tutorial", "drafting", query)).toEqual([]);
    },
  );

  it("still respects saved-note and status filters when the translated text matches", () => {
    expect(filterLibrary([{ ...english, note: "" }], "all", "withNotes", "硬盘", undefined, lookupTranslation)).toEqual([]);
    expect(filterLibrary([english], "all", "published", "神经网络", undefined, lookupTranslation)).toEqual([]);
    expect(filterLibrary([english], "all", "all", "Neural 实测")).toEqual([english]);
  });
});

describe("library overview filters", () => {
  it.each(["planned", "drafting", "published", "withNotes"] as const)("selects and toggles the %s filter", filter => {
    expect(nextLibraryFilter("all", filter)).toBe(filter);
    expect(nextLibraryFilter(filter, filter)).toBe("all");
    expect(nextLibraryFilter(filter, "all")).toBe("all");
  });

  it("switches directly from one workflow status to another or to notes", () => {
    expect(nextLibraryFilter("drafting", "published")).toBe("published");
    expect(nextLibraryFilter("withNotes", "drafting")).toBe("drafting");
    expect(nextLibraryFilter("published", "withNotes")).toBe("withNotes");
  });

  it("uses the same nonblank note rule for the count and the selected rows", () => {
    const records = [guide, comparison, { ...guide, note: " \n　\t" }, { ...guide, note: "" }];
    const result = filterLibrary(records, "all", "withNotes");
    expect(result).toEqual([guide, comparison]);
    expect(result.length).toBe(libraryOverview(records).withNotes);
  });

  it("defers removing a focused note match until blur, even when the note becomes blank", () => {
    const updated = { ...guide, note: "　 " };
    expect(filterLibrary([updated], "tutorial", "withNotes", "示例", guide.topic.id)).toEqual([updated]);
    expect(filterLibrary([updated], "tutorial", "withNotes", "")).toEqual([]);
    expect(filterLibrary([updated], "alternative", "withNotes", "", guide.topic.id)).toEqual([]);
  });

  it.each(["withNotes", "drafting"] satisfies LibraryFilter[])(
    "exports only the visible %s matches in their selected order within each status", filter => {
      function row(id: string, score: number, changes: Partial<LibraryEntry> = {}): LibraryEntry {
        return { ...guide, ...changes, topic: { ...guide.topic, id, title: id, gapScore: score } };
      }
      const rows = [row("Low", 64), row("High", 96), row("No-query-match", 100, { note: "" }),
        row("Published", 88, { status: "published" }), { ...comparison, note: "示例" }];
      const matches = filterLibrary(sortLibrary(rows, "gap"), "tutorial", filter, "示例");
      const markdown = libraryMarkdown(matches, "2026-11-28");
      const titles = [...markdown.matchAll(/^### (.*)$/gm)].map(match => match[1]);
      expect(titles).toEqual(filter === "withNotes" ? ["High", "Low", "Published"] : ["High", "Low"]);
      expect(markdown).toContain(`共 ${matches.length} 条选题`);
    });
});
