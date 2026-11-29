import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AiBrief } from "../ai-content";
import { exportBackup, parseBackup, restoreBackup } from "./backup";
import { changeEntry, libraryPrefix, readLibrary, saveLibraryBrief, writeEntry, type LibraryEntry } from "./library";
import { readWatchwords, watchwordKey, writeWatchwords } from "./watchwords";
import type { TopicCluster } from "../types";
import type { ArchivedTopic } from "./model";

class MemoryStorage {
  records = new Map<string, string>();
  get length() { return this.records.size; }
  key(i: number) { return [...this.records.keys()][i] ?? null; }
  getItem(key: string) { return this.records.get(key) ?? null; }
  setItem(key: string, value: string) { this.records.set(key, value); }
  removeItem(key: string) { this.records.delete(key); }
}

const t0 = "2026-11-26T22:00:00.000Z";
const t1 = "2026-11-27T08:00:00.000Z";
const t2 = "2026-11-27T09:00:00.000Z";
const archived: ArchivedTopic = {
  id: "a", title: "编程语言的未来", archived: true, date: "2026-11-26", url: "https://v2ex.com/t/1",
  sourceIds: ["v2ex"], heatIndex: 50, velocityScore: 40, gapReason: "展开讨论", gapScore: 80, gapType: "deep_dive",
};
const live: TopicCluster = {
  id: "b", title: "Server options", sourceIds: ["v2ex"], heatIndex: 88, velocityScore: 66,
  gapReason: "对比方案", gapScore: 77, gapType: "alternative", category: "development",
  keywords: ["linux"], sparkline: [10, 66], trendStatus: "rising", relatedItems: [],
  primaryItem: { id: "v2ex:42", source: "v2ex", region: "cn", publishedAt: t0, title: "Server options",
    description: "x", points: 0, comments: 4, tags: [], url: "https://v2ex.com/t/42" },
};
const entry: LibraryEntry = { topic: archived, savedAt: t0, status: "drafting", note: "提纲\n<笔记>" };
const second: LibraryEntry = { topic: live, savedAt: t1, status: "planned", note: "" };
const brief: AiBrief = {
  titles: ["重新审视批处理", "读懂后台任务失效路径", "先核对失败重试"],
  angle: "先核对真实监控数据，再比较两种任务队列。",
  outline: ["描述运行环境", "核对峰值场景", "对照失败率", "列出替代方案"],
  factChecks: ["核对旧版默认值", "查证来源链接"],
};
const file = (topics: unknown[], words: unknown[]) => JSON.stringify({ version: 1, savedTopics: topics, watchwords: words });
let storage: MemoryStorage;
beforeEach(() => { storage = new MemoryStorage(); });

describe("backup validation", () => {
  it("restores an older refactoring pitch without changing the saved draft or its scores", () => {
    const title = "重构了后台函数，测试全过还是不放心";
    const old = { ...archived, title, gapType: "pain_point" as const,
      gapReason: "可围绕「旧帖」做一次使用限制实测。记录触发限制的操作、受影响的功能和恢复条件，再验证不同账户或套餐能否完成同一任务。" };
    const saved = { ...entry, topic: old };
    writeEntry(storage, saved.topic.id, saved);
    const local = readLibrary(storage)[0];
    const imported = restoreBackup(file([saved], []), new MemoryStorage()).savedTopics[0];
    expect(imported).toEqual(local);
    expect(local).toEqual({ ...saved, topic: { ...old, gapReason: expect.stringContaining("回滚") } });
    const personal = { ...saved, topic: { ...old, gapReason: "访谈维护者，核对支付路径的覆盖率。" } };
    expect(parseBackup(file([personal], [])).savedTopics).toEqual([personal]);
  });

  it("exports the versioned file with live and archived snapshots, original notes and statuses", () => {
    const exported = exportBackup([entry, second], ["Claude", "独立开发"], "2026-11-27");
    expect(exported.filename).toBe("trendgap-backup-2026-11-27.json");
    expect(parseBackup("\uFEFF" + exported.json)).toEqual({
      version: 1, savedTopics: [entry, second], watchwords: ["Claude", "独立开发"],
    });
    expect(restoreBackup(exported.json, storage)).toMatchObject({ savedTopics: [second, entry], topicCount: 2, wordCount: 2 });
  });

  it.each([
    ["{", "JSON"], ["[]", "版本号"], ['{"version":"1","savedTopics":[],"watchwords":[]}', "版本"],
    ['{"version":1,"savedTopics":[]}', "数组"], [file([entry], [42]), "关注词"],
    [file([entry], ["  "]), "关注词"], [file([{ ...entry, status: "done" }], []), "选题"],
    [file([{ ...entry, note: 0 }], []), "选题"], [file([{ ...entry, updatedAt: "later" }], []), "选题"],
    [file([{ ...entry, savedAt: "1" }], []), "选题"],
    [file([{ ...entry, topic: { ...archived, date: "2026-02-30" } }], []), "选题"],
    [file([{ ...entry, topic: { ...archived, sourceIds: ["unknown"] } }], []), "选题"],
    [file([{ ...second, topic: { ...live, relatedItems: [{ ...live.primaryItem, url: "javascript:alert(1)" }] } }], []), "选题"],
    [file([{ ...second, topic: { ...live, trendStatus: ["rising"] } }], []), "选题"],
  ])("rejects an invalid file before changing any record", (text, label) => {
    writeEntry(storage, entry.topic.id, entry);
    writeWatchwords(storage, ["NAS"]);
    const before = new Map(storage.records);
    expect(() => restoreBackup(text, storage)).toThrow(label);
    expect(storage.records).toEqual(before);
  });

  it.each([
    { ...entry, topic: { ...archived, url: "javascript:alert(1)" } },
    { ...second, topic: { ...live, primaryItem: { ...live.primaryItem, url: "data:text/html,hello" } } },
    { ...second, topic: { ...live, relatedItems: [{ ...live.primaryItem, url: "vbscript:demo" }] } },
    { ...entry, url: "data:text/html,hello" },
    { ...entry, topic: { ...archived, relatedItems: [{ url: "javascript:alert(1)" }] } },
  ])("rejects the whole import with a URL-specific diagnostic before writing anything", invalid => {
    writeEntry(storage, entry.topic.id, entry);
    writeWatchwords(storage, ["NAS"]);
    const write = vi.spyOn(storage, "setItem");
    const remove = vi.spyOn(storage, "removeItem");
    expect(() => restoreBackup(file([second, invalid], ["Linux"]), storage))
      .toThrow(/第 2 条选题.*http:\/\/.*https:\/\//u);
    expect(write).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  });

  it("accepts HTTP links and keeps notes mentioning URL schemes as ordinary text", () => {
    const saved = { ...entry, topic: { ...archived, url: "http://example.org/guide" }, note: "对比 data: 与 javascript:" };
    expect(restoreBackup(file([saved], []), storage).savedTopics).toEqual([saved]);
  });

  it("round-trips two archive styles alongside a version 1 topic with no AI brief", () => {
    const withFirst = saveLibraryBrief(entry, archived, "wechat", brief, new Date(t1));
    const variant = { ...brief, angle: "开场用失败重试的反例。\n再问读者选择。" };
    const withBoth = saveLibraryBrief(withFirst, archived, "xiaohongshu", variant, new Date(t2));
    const exported = exportBackup([withBoth, second], ["NAS"], "2026-11-27");
    expect(parseBackup(exported.json).savedTopics).toEqual([withBoth, second]);
    expect(restoreBackup(exported.json, storage)).toMatchObject({ topicCount: 2, wordCount: 1 });
    expect(readLibrary(storage)).toEqual([second, withBoth]);
  });

  it.each([
    "not a map", [], null, { unknown: { brief, savedAt: t1 } },
    { video: { brief, savedAt: "2026-02-30T08:00:00.000Z" } },
    { video: { brief, savedAt: "2026-11-27T24:00:00Z" } },
    { video: { brief: { ...brief, angle: "空白".padStart(510) }, savedAt: t1 } },
    { video: { brief: { ...brief, outline: ["缺信息"] }, savedAt: t1 } },
  ])("rejects malformed archived style data before writing anything (%j)", savedBriefs => {
    writeEntry(storage, entry.topic.id, entry);
    const write = vi.spyOn(storage, "setItem");
    expect(() => restoreBackup(file([second, { ...entry, savedBriefs }], []), storage)).toThrow(/第 2 条选题的 AI 拆解无效/u);
    expect(write).not.toHaveBeenCalled();
  });
});

describe("backup merge", () => {
  it("merges archives independently of note revisions, keeps the local tie, and imports idempotently", () => {
    const localVideo = { brief, savedAt: t2 };
    const local = { ...entry, updatedAt: t2, savedBriefs: { wechat: { brief, savedAt: t0 }, video: localVideo } };
    const incomingWechat = { brief: { ...brief, angle: "最新公众号切入角度" }, savedAt: t1 };
    const incomingJike = { brief: { ...brief, angle: "只从一个具体问题切入" }, savedAt: t1 };
    const incoming = { ...entry, updatedAt: t1, note: "较早备注", savedBriefs: {
      wechat: incomingWechat, video: { brief: { ...brief, angle: "相同时点内容" }, savedAt: t2 }, jike: incomingJike,
    } };
    writeEntry(storage, entry.topic.id, local);
    const json = file([incoming], []);
    const result = restoreBackup(json, storage);
    expect(result).toMatchObject({ topicCount: 1, savedTopics: [{ ...local,
      savedBriefs: { wechat: incomingWechat, jike: incomingJike, video: localVideo } }] });
    expect(readLibrary(storage)).toEqual(result.savedTopics);
    const write = vi.spyOn(storage, "setItem");
    expect(restoreBackup(json, storage).topicCount).toBe(0);
    expect(write).not.toHaveBeenCalled();
  });

  it("prefers the newest edit, keeps populated notes, and counts changes once per topic", () => {
    writeEntry(storage, entry.topic.id, { ...entry, updatedAt: t1 });
    const newer = { ...entry, updatedAt: t2, status: "published", note: " " };
    const backup = file([newer, second, second, { ...entry, savedAt: t0, note: "更早的备注" }], [" CLAUDE ", "Ｃｌａｕｄｅ", "NAS"]);
    const result = restoreBackup(backup, storage);
    expect(result).toMatchObject({ topicCount: 2, wordCount: 2, watchwords: ["CLAUDE", "NAS"] });
    expect(readLibrary(storage)).toEqual([second, { ...newer, note: entry.note }]);
    const write = vi.spyOn(storage, "setItem");
    expect(restoreBackup(backup, storage)).toMatchObject({ topicCount: 0, wordCount: 0 });
    expect(write).not.toHaveBeenCalled();
  });

  it("keeps the local version on equal revisions and fills only a missing note from an older backup", () => {
    writeEntry(storage, entry.topic.id, { ...entry, status: "published", updatedAt: t2, note: "" });
    const updated = restoreBackup(file([{ ...entry, updatedAt: t1 }], []), storage);
    expect(updated.savedTopics).toEqual([{ ...entry, status: "published", updatedAt: t2 }]);
    expect(restoreBackup(file([{ ...entry, updatedAt: t2, note: "另一台电脑" }], []), storage).topicCount).toBe(0);
  });

  it("compares an old entry by its saved time and honors later edits made after import", () => {
    const newer = { ...entry, savedAt: t1, note: "新版", status: "published" };
    writeEntry(storage, entry.topic.id, entry);
    expect(restoreBackup(file([newer], []), storage).savedTopics).toEqual([newer]);
    const edited = changeEntry(readLibrary(storage)[0], archived, "重新核对", new Date(t2))!;
    writeEntry(storage, archived.id, edited);
    expect(restoreBackup(file([newer], []), storage).savedTopics).toEqual([edited]);
  });

  it("keeps local words first, deduplicates overflow words and stays within the twelve-word limit", () => {
    const existing = Array.from({length: 11}, (_, i) => "词" + i);
    writeWatchwords(storage, existing);
    const result = restoreBackup(file([], ["词1", " Claude   Code ", "ＮＡＳ", "nas", "Claude Code"]), storage);
    expect(result).toMatchObject({ watchwords: [...existing, "Claude Code"], wordCount: 1, skippedWords: 1 });
    expect(readWatchwords(storage)).toEqual(result.watchwords);
  });

  it("merges pending edits and removals from this tab with the most recent persistent data", () => {
    writeEntry(storage, archived.id, entry);
    writeEntry(storage, live.id, second);
    const pending = { ...entry, note: "本标签页备注", updatedAt: t2 };
    const merged = restoreBackup(file([{ ...entry, updatedAt: t1 }], ["NAS"]), storage,
      { entries: [pending], removedIds: [live.id], words: ["Claude"] });
    expect(merged).toMatchObject({ savedTopics: [pending], topicCount: 0, wordCount: 1, watchwords: ["Claude", "NAS"] });
    expect(readLibrary(storage)).toEqual([pending]);
    expect(readWatchwords(storage)).toEqual(merged.watchwords);
  });

  it("restores all prior keys on a partial quota failure and leaves unrelated preferences untouched", () => {
    writeEntry(storage, archived.id, entry);
    writeWatchwords(storage, ["原词"]);
    storage.setItem("theme", "dark");
    const before = new Map(storage.records);
    vi.spyOn(storage, "setItem").mockImplementation((key, value) => {
      if (key === watchwordKey) throw new Error("QuotaExceededError");
      storage.records.set(key, value);
    });
    expect(() => restoreBackup(file([{ ...entry, updatedAt: t2, note: "备份备注" }, second], ["新词"]), storage)).toThrow("存储空间");
    expect(storage.records).toEqual(before);
    expect(storage.getItem(libraryPrefix + live.id)).toBeNull();
  });
});
