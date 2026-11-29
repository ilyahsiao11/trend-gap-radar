import { describe, expect, it, vi } from "vitest";
import { summarizeTopic } from "../engine/summary";
import type { SourceItem } from "../types";
import { projectTopics } from "./filters";
import { addMuteword, clearConfirmedMutewords, editMutewords, keywordMuteFilter, mutedTopicIds, mutewordKey, mutewordLimit, readMutewords, writeMutewords } from "./mutewords";
import { cachedTopicLookup } from "./translations";
import { watchwordKey } from "./watchwords";

function browserStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
  };
}

describe("stored mute words", () => {
  it("normalizes new words, rejects case-insensitive duplicates, and persists additions and removals separately from watchwords", () => {
    const storage = browserStorage();
    storage.setItem(watchwordKey, JSON.stringify(["Claude"]));
    const edited = editMutewords([], "　Ｔａｌｋ　 Show　", "add", false, storage);
    expect(edited).toEqual({ words: ["Talk Show"], sessionOnly: false });
    expect(editMutewords([], "talk SHOW", "add", false, storage)).toMatchObject({ error: "该屏蔽词已添加。" });
    expect(readMutewords(storage)).toEqual(["Talk Show"]);
    editMutewords([], "Talk Show", "remove", false, storage);
    expect(readMutewords(storage)).toEqual([]);
    expect(storage.getItem(watchwordKey)).toBe('["Claude"]');
    expect(addMuteword([], "　 ")).toMatchObject({ words: [], error: "请输入屏蔽词。" });
  });

  it("recovers from malformed storage and normalizes and limits restored entries", () => {
    const storage = browserStorage();
    storage.setItem(mutewordKey, "{");
    expect(readMutewords(storage)).toEqual([]);
    const words = Array.from({ length: mutewordLimit }, (_, index) => `term ${index}`);
    storage.setItem(mutewordKey, JSON.stringify([null, " ＴＥＲＭ 0 ", ...words, "extra"]));
    expect(readMutewords(storage)).toEqual(["TERM 0", ...words.slice(1)]);
    expect(addMuteword(words, "another")).toMatchObject({ words, error: "最多可添加 12 个屏蔽词。" });
  });

  it("clears only the confirmed words and preserves a new entry from another tab", () => {
    const storage = browserStorage();
    writeMutewords(storage, ["绯闻", "综艺", "抽奖", "流量"]);
    expect(clearConfirmedMutewords(["绯闻", "综艺", "抽奖"], storage)).toEqual({ words: ["流量"], sessionOnly: false });
    expect(readMutewords(storage)).toEqual(["流量"]);
  });

  it("toggles the drawer keyword against the latest storage, including at the cap", () => {
    const storage = browserStorage();
    const otherWords = Array.from({ length: 11 }, (_, i) => `term ${i}`);
    writeMutewords(storage, otherWords);
    expect(editMutewords([], "SQLite", "toggle", false, storage).words).toEqual([...otherWords, "SQLite"]);
    expect(editMutewords([], "Rust", "toggle", false, storage).error).toBe("最多可添加 12 个屏蔽词。");
    expect(readMutewords(storage)).toEqual([...otherWords, "SQLite"]);
    expect(editMutewords([], "　ＳＱＬＩＴＥ　", "toggle", false, storage).words).toEqual(otherWords);
    expect(readMutewords(storage)).toEqual(otherWords);
  });
});

it("excludes case-insensitive literal substrings from suggested terms only", () => {
  const allowed = keywordMuteFilter(["　ＳＱＬｉｔｅ　", "电池", "[c++]"]);
  expect(["SQLite", "Fast SQLite", "固态电池", "with [C++]", "SQL", "C++", "Rust"].filter(allowed))
    .toEqual(["SQL", "C++", "Rust"]);
});

const now = Date.now();
function item(id: string, title: string, description: string, source: SourceItem["source"] = "hackernews"): SourceItem {
  return { id, title, description, source, region: source === "v2ex" ? "cn" : "overseas", tags: ["仅标签"],
    url: "https://example.org/" + id, publishedAt: null, comments: 0, points: 5 };
}

const english = item("first", "An independent note on storage", "The history of the game show.");
const related = item("related", "综艺录播", "娱乐节目访谈", "v2ex");
const first = summarizeTopic("first", [english, related], now);
const other = summarizeTopic("other", [item("other", "NASA tools", "Coding and sorting notes")], now);

describe("muted topics", () => {
  it("matches canonical drawer keywords against their source spelling without muting unrelated substrings", () => {
    const postgres = summarizeTopic("postgres", [item("postgres", "PostgreSQL index tuning", "")], now);
    expect(postgres.keywords).toContain("postgres");
    expect(mutedTopicIds([postgres, other], ["POSTGRES", "NAS"])).toEqual(new Set([postgres.id]));
  });
  it("matches any normalized literal within one title or description and counts a clustered topic only once", () => {
    const topics = [first, other];
    expect(mutedTopicIds(topics, ["  ＧＡＭＥ　ｓｈｏｗ ", "综艺", "访谈"])).toEqual(new Set([first.id]));
    expect(mutedTopicIds(topics, ["仅标签", "NAS", "storage the history", " .* "])).toEqual(new Set());
    expect(mutedTopicIds(projectTopics(topics, ["hackernews"], now), ["综艺"])).toEqual(new Set());
  });

  it("includes cached translated titles and summaries with bilingual enabled and excludes both when it is off", () => {
    const topics = [first, other];
    const translations = new Map([[other.title, "航空软件工具"], [english.description, "硬盘测试回忆录"]]);
    expect(mutedTopicIds(topics, ["航空软件"], cachedTopicLookup(translations, true))).toEqual(new Set([other.id]));
    expect(mutedTopicIds(topics, ["硬盘测试"], cachedTopicLookup(translations, true))).toEqual(new Set([first.id]));
    expect(mutedTopicIds(topics, ["航空软件", "硬盘测试"], cachedTopicLookup(translations, false))).toEqual(new Set());
    expect(mutedTopicIds(topics, ["航空软件", "综艺"], cachedTopicLookup(translations, false))).toEqual(new Set([first.id]));
  });

  it("skips cached text lookup when there are no usable mute words", () => {
    const lookup = vi.fn();
    expect(mutedTopicIds([first], ["　"], lookup).size).toBe(0);
    expect(lookup).not.toHaveBeenCalled();
  });
});
