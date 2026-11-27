import { describe, expect, it, vi } from "vitest";
import { libraryPrefix, type LibraryEntry, type WritingStatus } from "./library";
import { clearPublishedEntries } from "./library-cleanup";

function entry(id: string, status: WritingStatus): LibraryEntry {
  return {
    topic: {
      archived: true, id, title: id, date: "2026-11-27", url: "https://example.org/story",
      sourceIds: ["v2ex"], velocityScore: 58, heatIndex: 61, gapType: null, gapScore: 0, gapReason: "",
    },
    status, note: "备注 " + id, savedAt: "2026-11-27T01:00:00Z",
  };
}

function storageFor(entries: LibraryEntry[]) {
  const records = new Map(entries.map(saved => [libraryPrefix + saved.topic.id, JSON.stringify(saved)]));
  return {
    records, getItem: (key: string) => records.get(key) ?? null,
    removeItem: vi.fn((key: string) => { records.delete(key); }),
  };
}

describe("confirmed published topic cleanup", () => {
  const planned = entry("plan", "planned");
  const drafting = entry("draft", "drafting");
  const published = entry("post", "published");
  const other = entry("later", "published");
  const clean = new Set<string>();

  it("deletes confirmed published IDs once and keeps notes, unconfirmed topics and unrelated keys", () => {
    const entries = [planned, drafting, published, other];
    const storage = storageFor(entries);
    storage.records.set("watchwords", "SQLite");
    const before = new Map(storage.records);

    const result = clearPublishedEntries(storage, entries, ["plan", "draft", "post", "post"], clean);
    expect(result).toEqual({ entries: [planned, drafting, other], removedIds: ["post"], failedCount: 0 });
    expect(storage.removeItem).toHaveBeenCalledExactlyOnceWith(libraryPrefix + "post");
    before.delete(libraryPrefix + "post");
    expect(storage.records).toEqual(before);
  });

  it("rechecks a different tab's latest writing status and note before deleting", () => {
    const changed = { ...published, status: "drafting" as const, note: "重写结论" };
    const storage = storageFor([changed]);
    const result = clearPublishedEntries(storage, [published], ["post"], clean);
    expect(result).toEqual({ entries: [changed], removedIds: [], failedCount: 0 });
    expect(storage.removeItem).not.toHaveBeenCalled();
  });

  it("reconciles an already removed entry without claiming another removal", () => {
    const storage = storageFor([]);
    expect(clearPublishedEntries(storage, [published], ["post"], clean))
      .toEqual({ entries: [], removedIds: [], failedCount: 0 });
    expect(storage.removeItem).not.toHaveBeenCalled();
  });

  it("cleans a confirmed memory-only entry and preserves unsaved notes on a conflicting draft", () => {
    const local = { ...published, note: "仅本页可见" };
    const stored = { ...published, status: "planned" as const };
    const storage = storageFor([stored]);
    const result = clearPublishedEntries(storage, [local, other], ["post", "later"], new Set(["post", "later"]));
    expect(result).toEqual({ entries: [local], removedIds: ["later"], failedCount: 1 });
    expect(storage.removeItem).not.toHaveBeenCalled();
    expect(storage.records.get(libraryPrefix + "post")).toBe(JSON.stringify(stored));
  });

  it("keeps unreadable or malformed records and reports only successful deletions", () => {
    const broken = entry("corrupt", "published");
    const blocked = entry("blocked", "published");
    const storage = storageFor([published, broken, blocked, other]);
    storage.records.set(libraryPrefix + "corrupt", "{");
    const getItem = (key: string) => {
      if (key === libraryPrefix + "post") throw new Error("Read denied");
      return storage.getItem(key);
    };
    const removeItem = (key: string) => {
      if (key === libraryPrefix + "blocked") throw new Error("Remove denied");
      storage.removeItem(key);
    };
    const entries = [published, broken, blocked, other];
    const result = clearPublishedEntries({ getItem, removeItem }, entries, entries.map(item => item.topic.id), clean);
    expect(result).toEqual({ entries: [published, broken, blocked], removedIds: ["later"], failedCount: 3 });
    expect(storage.records.get(libraryPrefix + "corrupt")).toBe("{");
    expect(storage.records.get(libraryPrefix + "blocked")).toBe(JSON.stringify(blocked));
    expect(storage.records.get(libraryPrefix + "post")).toBe(JSON.stringify(published));
  });

  it("treats repeated confirmation and an empty selection as no-ops", () => {
    const storage = storageFor([published]);
    expect(clearPublishedEntries(storage, [published], [], clean).entries).toEqual([published]);
    expect(storage.removeItem).not.toHaveBeenCalled();
    const first = clearPublishedEntries(storage, [published], ["post"], clean);
    expect(clearPublishedEntries(storage, first.entries, ["post"], clean).removedIds).toEqual([]);
    expect(storage.removeItem).toHaveBeenCalledTimes(1);
  });
});
