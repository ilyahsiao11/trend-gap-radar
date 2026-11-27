import { beforeEach, describe, expect, it } from "vitest";
import type { TopicCluster } from "../types";
import type { ArchivedTopic } from "./model";
import { changeEntry, libraryMarkdown, libraryPrefix, parseEntry, readLibrary, writeEntry } from "./library";

const time = new Date("2026-11-27T08:00:00.000Z");
const live: TopicCluster = {
  id: "live1", title: "A [SQLite] guide", sourceIds: ["hackernews"],
  primaryItem: {
    id: "hackernews:42", source: "hackernews", region: "overseas", title: "SQLite guide",
    url: "https://example.org/sqlite", description: "Index design", publishedAt: time.toISOString(),
    points: 20, comments: 6, tags: [],
  },
  relatedItems: [], category: "development", keywords: ["sqlite"], velocityScore: 73, heatIndex: 80,
  trendStatus: "rising", sparkline: [12, 73], gapType: "tutorial", gapScore: 74, gapReason: "可写《索引入门》。",
};
const archive: ArchivedTopic = {
  archived: true, date: "2026-11-26", url: "https://example.org/indexes", id: "archive2",
  title: "Index internals", sourceIds: ["v2ex"], velocityScore: 70, heatIndex: 75,
  gapScore: 78, gapType: "deep_dive", gapReason: "解释原理。",
};

class MemoryStorage {
  private records = new Map<string, string>();
  get length() { return this.records.size; }
  key(index: number) { return Array.from(this.records.keys())[index] ?? null; }
  getItem(key: string) { return this.records.get(key) ?? null; }
  setItem(key: string, value: string) { this.records.set(key, value); }
  removeItem(key: string) { this.records.delete(key); }
}

let storage: MemoryStorage;
beforeEach(() => { storage = new MemoryStorage(); });

describe("local idea library", () => {
  it("round-trips live and archived topics, newest first, without reading other app data", () => {
    storage.setItem("theme", "dark");
    const first = changeEntry(undefined, live, undefined, time)!;
    const second = changeEntry(undefined, archive, "Check diagram", new Date(time.getTime() + 1000))!;
    writeEntry(storage, live.id, first);
    writeEntry(storage, archive.id, second);
    expect(readLibrary(storage)).toEqual([second, first]);
  });

  it("keeps the original saved snapshot and time through note edits and clears", () => {
    const first = changeEntry(undefined, live, undefined, time)!;
    const updated = changeEntry(first, { ...live, title: "updated view" }, "灵感\n第二行")!;
    expect(updated).toEqual({ ...first, note: "灵感\n第二行" });
    writeEntry(storage, live.id, updated);
    const reopened = readLibrary(storage)[0];
    expect(changeEntry(reopened, live, "")).toEqual(first);
  });

  it("toggles off only the selected entry and leaves the other selection and unrelated keys intact", () => {
    const first = changeEntry(undefined, live, undefined, time)!;
    const second = changeEntry(undefined, archive, "Keep", time)!;
    writeEntry(storage, live.id, first);
    writeEntry(storage, archive.id, second);
    storage.setItem("theme", "system");
    writeEntry(storage, live.id, changeEntry(first, live));
    expect(readLibrary(storage)).toEqual([second]);
    expect(storage.getItem("theme")).toBe("system");
  });

  it("skips malformed JSON, missing details, unknown source ids and unsafe URLs independently", () => {
    const valid = changeEntry(undefined, live, undefined, time)!;
    writeEntry(storage, live.id, valid);
    storage.setItem(libraryPrefix + "bad", "{");
    for (const topic of [
      { ...live, primaryItem: {} }, { ...live, sourceIds: ["constructor"] },
      { ...archive, url: "javascript:alert(1)" },
      { ...live, relatedItems: [{ title: "incomplete" }] },
    ]) expect(parseEntry(JSON.stringify({ ...valid, topic }), topic.id)).toBeNull();
    expect(parseEntry(JSON.stringify(valid), "different-id")).toBeNull();
    expect(readLibrary(storage)).toEqual([valid]);
  });
});

describe("library Markdown brief", () => {
  it("exports the chosen records, canonical links, gap scores and literal multiline notes", () => {
    const entry = changeEntry(undefined, live, "试一下\n# 重点", time)!;
    const result = libraryMarkdown([entry], "2026-11-27");
    expect(result).toContain("共 1 条选题");
    expect(result).toContain("## A \\[SQLite\\] guide");
    expect(result).toContain("[查看原帖](<https://example.org/sqlite>)");
    expect(result).toContain("求教程 · 缺口分 74/100");
    expect(result).toContain("> 试一下\n> \\# 重点");
    expect(result).not.toContain(archive.title);
  });

  it("exports the archive link and omits an empty notes section", () => {
    const result = libraryMarkdown([changeEntry(undefined, archive, "", time)!], "2026-11-27");
    expect(result).toContain(archive.url);
    expect(result).toContain("V2EX");
    expect(result).not.toContain("灵感备注");
  });
});
