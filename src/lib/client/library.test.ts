import { beforeEach, describe, expect, it } from "vitest";
import type { AiBrief } from "../ai-content";
import type { TopicCluster } from "../types";
import type { ArchivedTopic } from "./model";
import { contentOutline } from "./outline";
import { changeEntry, filterLibrary, libraryEntryMarkdown, libraryMarkdown, libraryOverview, libraryPrefix, libraryStatusCounts, parseEntry, readLibrary,
  removeLibraryBrief, saveButtonLabel, savedStatusesById, saveLibraryBrief, sortLibrary, statusLabels, topicBriefMarkdown,
  writeEntry, type LibraryEntry } from "./library";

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
const brief: AiBrief = {
  titles: ["为你的索引做减法", "从查询计划读懂索引", "核对索引收益"],
  angle: "从真实压测出发，比较 [索引] 的取舍。",
  outline: ["准备样本数据", "记录原始计划", "切换索引路径", "复测运行时延"],
  factChecks: ["核对部署版本", "核对时延分位数"],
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

describe("local saved AI briefs", () => {
  it("collects an unsaved topic and saves the active style without adding a note", () => {
    const saved = saveLibraryBrief(undefined, live, "wechat", brief, time);
    expect(saved).toEqual({ topic: live, status: "planned", note: "", savedAt: time.toISOString(),
      savedBriefs: { wechat: { brief, savedAt: time.toISOString() } } });
    writeEntry(storage, live.id, saved);
    expect(readLibrary(storage)).toEqual([saved]);
  });

  it("updates one style while preserving other styles, notes, status, and the original topic", () => {
    const original = { ...saveLibraryBrief(undefined, live, "wechat", brief, time), note: "亲自复测", status: "drafting" as const };
    const revisedBrief = { ...brief, angle: "核对列值分布之后再比较索引。" };
    const revised = saveLibraryBrief(original, { ...live, title: "new snapshot" }, "wechat", revisedBrief, time);
    const both = saveLibraryBrief(revised, live, "video", brief, time);
    expect(both).toMatchObject({ topic: live, note: original.note, status: original.status, savedAt: original.savedAt,
      updatedAt: new Date(time.getTime() + 2).toISOString(), savedBriefs: {
        wechat: { brief: revisedBrief, savedAt: new Date(time.getTime() + 1).toISOString() },
        video: { brief, savedAt: new Date(time.getTime() + 2).toISOString() },
      } });
    expect(original.savedBriefs?.wechat?.brief).toBe(brief);
    expect(changeEntry(both, live, "新备注", time)?.savedBriefs).toBe(both.savedBriefs);
    expect(changeEntry(both, live, { status: "published" }, time)?.savedBriefs).toBe(both.savedBriefs);
  });

  it("removes only the selected archive and keeps an empty collection entry", () => {
    const original = saveLibraryBrief(undefined, archive, "wechat", brief, time);
    const both = saveLibraryBrief(original, archive, "video", brief, time);
    expect(removeLibraryBrief(undefined, "wechat", time)).toBeNull();
    expect(removeLibraryBrief(both, "xiaohongshu", time)).toBe(both);
    const remaining = removeLibraryBrief(both, "wechat", time)!;
    expect(remaining.savedBriefs).toEqual({ video: both.savedBriefs?.video });
    const empty = removeLibraryBrief(remaining, "video", time);
    expect(empty).not.toHaveProperty("savedBriefs");
    expect(empty?.topic).toBe(archive);
    writeEntry(storage, archive.id, empty);
    expect(readLibrary(storage)).toEqual([empty]);
  });

  it("retains valid archive styles and the parent record when local storage has a malformed style", () => {
    const entry = saveLibraryBrief(undefined, live, "wechat", brief, time);
    const malformed = { ...entry, savedBriefs: { ...entry.savedBriefs,
      video: { brief, savedAt: "2026-02-30T08:00:00.000Z" }, jike: { brief: { ...brief, titles: [] }, savedAt: entry.savedAt },
      podcast: { brief, savedAt: entry.savedAt },
    } };
    expect(parseEntry(JSON.stringify(malformed), live.id)).toEqual(entry);
    expect(parseEntry(JSON.stringify({ ...entry, savedBriefs: null }), live.id)).not.toHaveProperty("savedBriefs");
  });

  it("exports grouped styles in canonical order with nested Markdown and literal content", () => {
    const videoFirst = saveLibraryBrief(undefined, live, "video", brief, time);
    const both = saveLibraryBrief(videoFirst, live, "wechat", brief, time);
    const markdown = libraryMarkdown([both], "2026-11-27");
    expect(markdown).toContain("### A \\[SQLite\\] guide");
    expect(markdown.indexOf("#### AI 深度拆解（公众号深度）")).toBeLessThan(markdown.indexOf("#### AI 深度拆解（视频脚本）"));
    expect(markdown).toContain("##### 标题备选\n\n- 为你的索引做减法");
    expect(markdown).toContain("##### 差异化切入角度\n\n从真实压测出发，比较 \\[索引\\] 的取舍。");
    expect(markdown).toContain("##### 写作大纲\n\n1. 准备样本数据");
    expect(markdown).toContain("##### 事实核查清单\n\n- 核对部署版本");
    expect(libraryEntryMarkdown(both)).toContain("\n## AI 深度拆解（视频脚本）\n\n### 标题备选");
  });
});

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

describe("library progress overview", () => {
  it("returns zero counts for an empty library", () => {
    expect(libraryOverview([])).toEqual({ total: 0, planned: 0, drafting: 0, published: 0, withNotes: 0 });
  });

  it("counts every workflow stage and counts multiline notes once, excluding whitespace-only notes", () => {
    const planned = changeEntry(undefined, live, "第一行\n第二行", time)!;
    const archived = changeEntry(undefined, archive, "　\n\t", time)!;
    const drafting = { ...archived, status: "drafting" as const };
    const published = { ...planned, topic: { ...live, id: "published" }, status: "published" as const, note: "" };
    expect(libraryOverview([planned, drafting, published]))
      .toEqual({ total: 3, planned: 1, drafting: 1, published: 1, withNotes: 1 });
    const started = changeEntry(planned, live, { status: "drafting" }, time)!;
    const cleared = changeEntry(started, live, "", time)!;
    expect(libraryOverview([cleared, drafting, published]))
      .toEqual({ total: 3, planned: 0, drafting: 2, published: 1, withNotes: 0 });
  });
});

describe("library ordering", () => {
  function entry(id: string, gapScore: number, velocityScore: number, savedAt: string, status: LibraryEntry["status"]): LibraryEntry {
    return { topic: { ...archive, id, title: id, gapScore, velocityScore }, savedAt, status, note: "" };
  }
  const records = [
    entry("Atlas", 80, 90, "2026-11-27T07:00:00Z", "planned"),
    entry("Birch", 90, 60, "2026-11-27T07:30:00Z", "planned"),
    entry("Cedar", 80, 95, "2026-11-27T09:00:00Z", "drafting"),
    entry("Dune", 85, 60, "2026-11-27T08:00:00Z", "drafting"),
    entry("Echo", 0, 100, "2026-11-27T18:00:00+08:00", "published"),
  ];
  const ids = (entries: LibraryEntry[]) => entries.map(item => item.topic.id);

  it("sorts by last edit by default and uses the original save time for untouched and legacy records", () => {
    const edited = changeEntry(records[0], records[0].topic, "Edited", new Date("2026-11-27T11:00:00Z"))!;
    expect(ids(sortLibrary([edited, ...records.slice(1)]))).toEqual(["Atlas", "Echo", "Cedar", "Dune", "Birch"]);
  });

  it.each([
    ["gap", ["Birch", "Dune", "Cedar", "Atlas", "Echo"]],
    ["velocity", ["Echo", "Cedar", "Atlas", "Birch", "Dune"]],
  ] as const)("ranks by %s, using the other score to settle a tie without mutating the input", (sort, expected) => {
    const original = ids(records);
    expect(ids(sortLibrary(records, sort))).toEqual(expected);
    expect(ids(records)).toEqual(original);
  });

  it.each(["updated", "gap", "velocity"] as const)("keeps %s ties deterministic across input orders", sort => {
    const older = records[0];
    const updatedAt = "2026-11-28T00:00:00Z";
    const newer = { ...older, topic: { ...older.topic, id: "Zulu" }, updatedAt };
    const sameInstant = { ...newer, topic: { ...newer.topic, id: "Birch" }, savedAt: "2026-11-28T08:00:00+08:00", updatedAt: undefined };
    const tied = [older, newer, sameInstant];
    expect(ids(sortLibrary(tied, sort))).toEqual(["Birch", "Zulu", "Atlas"]);
    expect(ids(sortLibrary([...tied].reverse(), sort))).toEqual(["Birch", "Zulu", "Atlas"]);
  });

  it.each([
    ["updated", ["Birch", "Atlas", "Cedar", "Dune"]],
    ["gap", ["Birch", "Atlas", "Dune", "Cedar"]],
    ["velocity", ["Atlas", "Birch", "Cedar", "Dune"]],
  ] as const)("keeps the displayed %s order within each Markdown group when exporting a selection", (sort, expected) => {
    const visible = sortLibrary(records.filter(item => item.status !== "published"), sort);
    const result = libraryMarkdown(visible, "2026-11-28");
    expect(result.match(/^## .+$/gm)).toEqual(["## 待写", "## 起稿中"]);
    expect(result.match(/^### .+$/gm)).toEqual(expected.map(id => `### ${id}`));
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
  it("structures a reported failure around responses, evidence and impact", () => {
    const steps = contentOutline({ ...live, title: "如何评价懂车帝最新回应“尊界 V800 刹车踏板支架断裂”事件？",
      gapType: "pain_point", sourceIds: ["zhihu", "douyin"] });
    expect(steps).toHaveLength(3);
    expect(steps[0]).toContain("尊界 V800 刹车踏板支架断裂");
    expect(steps[1]).toContain("2 个社区");
    expect(steps[2]).toContain("影响");
    expect(steps.join(" ")).not.toMatch(/上手|教程|演示操作|如何评价/u);
  });

  it("uses source material and viewpoints to outline an interpretation question", () => {
    const steps = contentOutline({ ...live, title: "如何理解纯电 718 的电池布局？", gapType: "deep_dive" });
    expect(steps).toHaveLength(3);
    expect(steps[0]).toContain("「纯电 718 的电池布局」");
    expect(steps[1]).toContain("回查");
    expect(steps[2]).toContain("证据");
  });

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
  it("pairs cached Chinese and English titles and summaries with a saved status and note", () => {
    const entry = { ...changeEntry(undefined, live, "核对索引方案", time)!, status: "drafting" as const };
    const result = libraryEntryMarkdown(entry, { titleZh: "SQLite 入门指南", summaryZh: "索引设计" });
    expect(result.startsWith("# SQLite 入门指南\n\n> 原题：A \\[SQLite\\] guide\n\n")).toBe(true);
    expect(result).toContain("## 内容简述\n\n索引设计\n\n> 原文：Index design");
    expect(result).toContain("## 选题切入");
    expect(result).toContain("## 建议内容大纲");
    expect(result).toContain(live.primaryItem.url);
    expect(result).toContain("创作状态 · 起稿中\n\n### 灵感备注\n\n> 核对索引方案");
  });

  it("pairs the summary even when the headline is still untranslated", () => {
    const result = topicBriefMarkdown(live, undefined, { summaryZh: "索引设计" });
    expect(result.startsWith("# A \\[SQLite\\] guide\n\n流速")).toBe(true);
    expect(result).not.toContain("原题：");
    expect(result).toContain("索引设计\n\n> 原文：Index design");
  });

  it("copies a translated archive title without adding a source summary that is not available", () => {
    const result = topicBriefMarkdown(archive, undefined, { titleZh: "索引内部原理" });
    expect(result.startsWith("# 索引内部原理\n\n> 原题：Index internals\n\n")).toBe(true);
    expect(result).not.toContain("内容简述");
    expect(result).toContain(archive.url);
  });

  it("preserves the original Markdown format when the cache reader supplies no translation", () => {
    expect(topicBriefMarkdown(live, undefined, {})).toBe(topicBriefMarkdown(live));
    expect(topicBriefMarkdown(live)).not.toMatch(/原题：|原文：|内容简述/u);
  });

  it("escapes Markdown markup and keeps model text on a single line", () => {
    const result = topicBriefMarkdown(live, undefined, { titleZh: "索引 [设计]\n# 重点", summaryZh: "查 \u0060SQL\u0060\n> 验证" });
    expect(result).toContain("# 索引 \\[设计\\] \\# 重点\n");
    expect(result).toContain("查 \\`SQL\\` \\> 验证\n");
  });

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

describe("copy one saved topic", () => {
  it("retains the displayed scores, pitch, outline and source links alongside a quoted multiline note", () => {
    const topic: TopicCluster = {
      ...live, sourceIds: ["hackernews", "v2ex"],
      relatedItems: [{ ...live.primaryItem, id: "v2ex:7", source: "v2ex", region: "cn", url: "https://www.v2ex.com/t/7" }],
    };
    const note = "  回查 [原始数据]\r\n\r\n# 对照\r<初稿>  ";
    const entry = changeEntry(undefined, topic, note, time)!;
    const markdown = libraryEntryMarkdown({ ...entry, status: "drafting" });
    expect(markdown.startsWith(topicBriefMarkdown(topic))).toBe(true);
    expect(markdown).toContain("流速 73/100 · 缺口分 74/100");
    expect(markdown).toContain(live.gapReason);
    expect(markdown.match(/^\d\. .+$/gm)).toHaveLength(3);
    expect(markdown).toContain(live.primaryItem.url);
    expect(markdown).toContain(topic.relatedItems[0].url);
    expect(markdown).toContain("创作状态 · 起稿中\n\n### 灵感备注\n\n> 回查 \\[原始数据\\]\n> \n> \\# 对照\n> \\<初稿\\>\n");
    expect(topicBriefMarkdown(topic)).not.toContain("我的选题");
  });

  it.each(["planned", "drafting", "published"] as const)("copies the current %s status for a legacy archive without an empty note heading", status => {
    const entry = changeEntry(undefined, archive, "　\n\t", time)!;
    const markdown = libraryEntryMarkdown({ ...entry, status });
    expect(markdown).toContain(`创作状态 · ${statusLabels[status]}`);
    expect(markdown).toContain(archive.url);
    expect(markdown).not.toContain("灵感备注");
    expect(markdown).not.toContain("关联讨论");
  });

  it("copies the latest note after an edit and retains an ordinary topic's actual metadata", () => {
    const ordinary: TopicCluster = { ...live, gapType: null, gapReason: "", gapScore: 0 };
    const original = changeEntry(undefined, ordinary, "初稿想法", time)!;
    const published = changeEntry(original, ordinary, { status: "published" }, time)!;
    const edited = changeEntry(published, ordinary, "补入读者反馈", time)!;
    const markdown = libraryEntryMarkdown(edited);
    expect(markdown).toContain("流速 73/100 · 缺口分 0/100 · 普通热点");
    expect(markdown).not.toContain("建议内容大纲");
    expect(markdown).toContain("创作状态 · 已发布");
    expect(markdown).toContain("> 补入读者反馈");
    expect(markdown).not.toContain("初稿想法");
    const cleared = changeEntry(edited, ordinary, "", time)!;
    expect(libraryEntryMarkdown(cleared)).not.toContain("灵感备注");
  });
});
