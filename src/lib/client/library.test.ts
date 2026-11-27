import { beforeEach, describe, expect, it } from "vitest";
import type { TopicCluster } from "../types";
import type { ArchivedTopic } from "./model";
import { contentOutline } from "./outline";
import { changeEntry, filterLibrary, libraryMarkdown, libraryPrefix, libraryStatusCounts, parseEntry, readLibrary,
  saveButtonLabel, savedStatusesById, statusLabels, topicBriefMarkdown, writeEntry } from "./library";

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

describe("shared writing statuses", () => {
  it("resolves live and archived topics by ID across status changes and removals", () => {
    const planned = changeEntry(undefined, live, undefined, time)!;
    const archived = changeEntry(undefined, { ...archive, title: live.title }, undefined, time)!;
    const drafting = changeEntry(planned, live, { status: "drafting" }, time)!;
    const statuses = savedStatusesById([drafting, archived]);
    expect(statuses.get(live.id)).toBe("drafting");
    expect(statuses.get(archive.id)).toBe("planned");
    expect(savedStatusesById([archived]).get(live.id)).toBeUndefined();
  });

  it.each([
    [undefined, "收藏", undefined],
    ["planned", "已收藏", "待写"],
    ["drafting", "起稿中", "起稿中"],
    ["published", "已发布", "已发布"],
  ] as const)("maps %s to its save button and writing-status badge", (status, button, badge) => {
    expect(saveButtonLabel(status)).toBe(button);
    expect(status && statusLabels[status]).toBe(badge);
  });
});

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
    const editTime = new Date(time.getTime() + 1000);
    const updated = changeEntry(first, { ...live, title: "updated view" }, "灵感\n第二行", editTime)!;
    expect(updated).toEqual({ ...first, note: "灵感\n第二行", updatedAt: editTime.toISOString() });
    writeEntry(storage, live.id, updated);
    const reopened = readLibrary(storage)[0];
    expect(changeEntry(reopened, live, "", time)).toEqual({ ...first, updatedAt: new Date(editTime.getTime() + 1).toISOString() });
  });

  it("opens earlier records and unknown status values as planned without losing their notes", () => {
    const legacy = { topic: archive, note: "旧备注", savedAt: time.toISOString() };
    for (const raw of [legacy, { ...legacy, status: "archived" }, { ...legacy, status: null }]) {
      storage.setItem(libraryPrefix + archive.id, JSON.stringify(raw));
      expect(readLibrary(storage)).toEqual([{ ...legacy, status: "planned" }]);
    }
  });

  it("persists each status change, preserving notes, timestamps and the original saved snapshot", () => {
    let entry = changeEntry(undefined, live, "SQLite", time)!;
    expect(entry.status).toBe("planned");
    for (const status of ["drafting", "published", "planned"] as const) {
      const changed = changeEntry(entry, { ...live, title: "Different visible headline" }, { status })!;
      expect(changed).toEqual({ ...entry, status, updatedAt: expect.any(String) });
      expect(Date.parse(changed.updatedAt!)).toBeGreaterThan(Date.parse(entry.updatedAt ?? entry.savedAt));
      writeEntry(storage, live.id, changed);
      entry = readLibrary(storage)[0];
      expect(entry).toEqual(changed);
      expect(changeEntry(entry, live, "new note")?.status).toBe(status);
    }
    expect(changeEntry(undefined, live, { status: "drafting" })).toBeNull();
  });

  it("combines the status and gap filters without changing saved order", () => {
    const planned = changeEntry(undefined, live, undefined, time)!;
    const published = changeEntry(changeEntry(undefined, archive)!, archive, { status: "published" })!;
    const entries = [published, planned];
    expect(filterLibrary(entries, "all", "all")).toEqual(entries);
    expect(filterLibrary(entries, "all", "published")).toEqual([published]);
    expect(filterLibrary(entries, "tutorial", "all")).toEqual([planned]);
    expect(filterLibrary(entries, "tutorial", "published")).toEqual([]);
  });

  it("moves a note-saved drawer topic between library counts and export groups after reopening", () => {
    writeEntry(storage, archive.id, changeEntry(undefined, archive));
    writeEntry(storage, live.id, changeEntry(undefined, live, "试用之后补图", time));
    const firstRead = readLibrary(storage);
    expect(libraryStatusCounts(firstRead)).toEqual({ planned: 2, drafting: 0, published: 0 });

    for (const status of ["drafting", "published"] as const) {
      const previous = parseEntry(storage.getItem(libraryPrefix + live.id), live.id)!;
      writeEntry(storage, live.id, changeEntry(previous, live, { status }));
      const reopened = readLibrary(storage);
      const tutorials = filterLibrary(reopened, "tutorial", "all");
      expect(reopened).toHaveLength(2);
      expect(libraryStatusCounts(tutorials)).toEqual({ planned: 0, drafting: 0, published: 0, [status]: 1 });
      expect(filterLibrary(tutorials, "all", status)).toMatchObject([{ note: "试用之后补图", status }]);
      expect(libraryStatusCounts(filterLibrary(reopened, "deep_dive", "all")).planned).toBe(1);
      const markdown = libraryMarkdown(tutorials, "2026-11-27");
      expect(markdown.match(/^## .+$/gm)).toEqual([status === "drafting" ? "## 起稿中" : "## 已发布"]);
    }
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
      { ...live, resonance: { entity: "MCP", sourceGroups: ["missing-sources"] } },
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
    expect(result).toContain("\n## 待写\n\n### A \\[SQLite\\] guide");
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

  it("groups drafts by workflow order and keeps each note, original thread and outline with its own topic", () => {
    const waiting = changeEntry(undefined, { ...archive, id: "waiting", title: "待查证线索", gapType: null }, "", time)!;
    const writing = changeEntry(undefined, live, "验证索引", time)!;
    const published = changeEntry(undefined, archive, "已核实链接", time)!;
    const markdown = libraryMarkdown([{ ...published, status: "published" }, waiting, { ...writing, status: "drafting" }], "2026-11-27");
    expect(markdown.match(/^## .+$/gm)).toEqual(["## 待写", "## 起稿中", "## 已发布"]);
    expect(markdown.match(/^### .+$/gm)).toEqual(["### 待查证线索", "### A \\[SQLite\\] guide", "### Index internals"]);
    const [, pending, draft, final] = markdown.split(/^## .+$/gm);
    expect(pending).not.toContain("建议内容大纲");
    expect(draft).toContain("#### 建议内容大纲");
    expect(draft.match(/^[1-3]\. .+/gm)).toHaveLength(3);
    expect(draft).toContain("news.ycombinator.com/item?id=42");
    expect(draft).toContain("#### 灵感备注\n\n> 验证索引");
    expect(final).toContain("3. 参考原帖");
    expect(final).toContain("> 已核实链接");
    expect(markdown.match(/共 3 条选题/gu)).toHaveLength(1);
    expect(libraryMarkdown([], "2026-11-27")).not.toContain("##");
  });
});

describe("creator outlines", () => {
  it.each([
    ["tutorial", "最小样例"],
    ["alternative", "候选方案"],
    ["pain_point", "核实问题能否复现"],
    ["deep_dive", "边界情形"],
  ] as const)("gives a three-step %s plan for the current headline and communities", (gapType, cue) => {
    const outline = contentOutline({ ...live, title: "Ask HN: Is Claude Code nerfing projects?", gapType,
      sourceIds: ["hackernews", "devto", "devto", "producthunt"] });
    expect(outline).toHaveLength(3);
    expect(outline[0]).toContain("Is Claude Code nerfing projects?");
    expect(outline.join(" ")).toContain(cue);
    expect(outline.join(" ")).toContain("3 个社区");
    expect(outline[0]).not.toContain("Ask HN:");
  });

  it("uses the visible source scope and omits the outline for an ordinary topic", () => {
    const single = contentOutline(live).join(" ");
    expect(single).toContain("原帖");
    expect(single).not.toContain("个社区");
    expect(contentOutline({ ...live, gapType: null })).toEqual([]);
  });
});

describe("copy topic brief", () => {
  it("includes the editorial pitch, scores, original article and each community's own thread", () => {
    const result = topicBriefMarkdown({
      ...live, sourceIds: ["hackernews", "v2ex"], resonance: { entity: "SQLite", sourceGroups: [["hackernews"], ["v2ex"]] },
      relatedItems: [{ ...live.primaryItem, id: "v2ex:7", source: "v2ex", region: "cn",
        title: "SQLite 索引怎么用？", url: "https://www.v2ex.com/t/7" }],
    });
    expect(result).toBe([
      "# A \\[SQLite\\] guide", "", "流速 73/100 · 缺口分 74/100 · 求教程", "",
      "## 选题切入", "", live.gapReason, "", "## 建议内容大纲", "",
      "1. 写清「A \\[SQLite\\] guide」要完成的任务、所需环境和验收标准。",
      "2. 用一个最小样例逐步操作，每一步都给出可核对的结果。",
      "3. 回查这 2 个社区的原帖，挑一个容易卡住的环节，演示如何排查。",
      "", "## 原帖", "",
      "- Hacker News · [SQLite guide](<https://example.org/sqlite>) · [社区讨论](<https://news.ycombinator.com/item?id=42>)",
      "", "## 关联讨论 · SQLite", "", "- V2EX · [SQLite 索引怎么用？](<https://www.v2ex.com/t/7>)", "",
    ].join("\n"));
  });

  it("copies an ordinary single-source topic without inventing an angle or duplicate link", () => {
    const url = "https://news.ycombinator.com/item?id=42";
    const result = topicBriefMarkdown({ ...live, primaryItem: { ...live.primaryItem, url }, gapType: null, gapScore: 0, gapReason: "" });
    expect(result).toContain("缺口分 0/100 · 普通热点");
    expect(result).toContain("当前话题尚未识别出内容缺口。");
    expect(result).not.toContain("## 关联讨论");
    expect(result).not.toContain("## 建议内容大纲");
    expect(result.split(url)).toHaveLength(2);
  });

  it("retains a legacy archive link without inventing threads for its other known platforms", () => {
    const result = topicBriefMarkdown({ ...archive, sourceIds: ["hackernews", "v2ex"] });
    expect(result).toContain(`[Index internals](<${archive.url}>)`);
    expect(result).toContain("缺口分 78/100 · 深度科普");
    expect(result).toContain("## 建议内容大纲");
    expect(result).toContain("3. 参考这 2 个社区的原帖");
    expect(result).not.toContain("## 关联讨论");
    expect(result).not.toContain("news.ycombinator.com");
  });

  it("keeps user-supplied Markdown literal, including link labels and malformed destinations", () => {
    const result = topicBriefMarkdown({ ...archive, title: "[Click](x)\n# Extra",
      url: "javascript:alert(1)", gapReason: "<b>Try</b> `SQL`" });
    expect(result).toContain("# \\[Click\\](x) \\# Extra");
    expect(result).toContain("\\<b\\>Try\\</b\\> \\`SQL\\`");
    expect(result).not.toContain("javascript:");
    expect(result).not.toContain("\n# Extra");
  });
});
