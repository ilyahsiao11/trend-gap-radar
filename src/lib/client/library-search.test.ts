import { describe, expect, it } from "vitest";
import { filterLibrary, type LibraryEntry } from "./library";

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
});
