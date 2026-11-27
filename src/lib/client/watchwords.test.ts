import { describe, expect, it } from "vitest";
import type { SourceId, SourceItem } from "../types";
import { summarizeTopic } from "../engine/summary";
import { projectTopics } from "./filters";
import { addWatchword, filterWatchedTopics, readWatchwords, watchwordKey, watchwordLimit, watchwordMatches, writeWatchwords } from "./watchwords";

function browserStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
  };
}

describe("personal watchword storage", () => {
  it("round-trips display labels, removes deleted words, and ignores blank or normalized duplicates", () => {
    const storage = browserStorage();
    expect(readWatchwords(storage)).toEqual([]);
    const { words } = addWatchword(["独立开发"], "  Ｃｌａｕｄｅ   Code ");
    expect(words).toEqual(["独立开发", "Claude Code"]);
    for (const input of ["", "  ", "claude code", "CLAUDE   CODE", " 独立开发 "]) {
      expect(addWatchword(words, input)).toMatchObject({ words, error: expect.any(String) });
    }
    writeWatchwords(storage, words);
    expect(readWatchwords(storage)).toEqual(words);
    writeWatchwords(storage, words.slice(1));
    expect(readWatchwords(storage)).toEqual(["Claude Code"]);
  });

  it("recovers from damaged data and caps both new and restored lists at twelve", () => {
    const storage = browserStorage();
    for (const value of ["{", "null", "{}", "42"]) {
      storage.setItem(watchwordKey, value);
      expect(readWatchwords(storage)).toEqual([]);
    }
    const words = Array.from({ length: watchwordLimit }, (_, index) => "term " + index);
    const stored = [null, {}, "", " term 0 ", "TERM 0", ...words, "overflow"];
    storage.setItem(watchwordKey, JSON.stringify(stored));
    expect(readWatchwords(storage)).toEqual(words);
    expect(addWatchword(words, "another")).toMatchObject({ words, error: expect.any(String) });
  });
});

const now = Date.parse("2026-11-27T04:00:00Z");
function item(source: SourceId, title: string, description: string, tags: string[] = []): SourceItem {
  return { id: source, source, title, description, tags, region: source === "v2ex" ? "cn" : "overseas",
    url: "https://example.com/" + source, publishedAt: null, points: 2, comments: 3 };
}
const shared = summarizeTopic("shared", [
  item("hackernews", "Claude Code and C++", "ＮＡＳ vs alternatives", ["Claude"]),
  item("v2ex", "独立开发者用Claude", "新手如何选NAS和硬盘", ["Side Project"]),
], now);
const solo = summarizeTopic("solo", [item("devto", "NASA", "Some independent notes on Claude")], now);

describe("personal watchword hits", () => {
  it("matches related posts, descriptions and tags, counts topics once, and treats terms literally", () => {
    const terms = ["claude", "独立开发", "nAs", "c++", "Side Project", ".*", "ＯＴＨＥＲ"];
    const matches = watchwordMatches([shared, solo], terms);
    expect([...matches.values()].map(ids => [...ids])).toEqual([
      ["shared", "solo"], ["shared"], ["shared"], ["shared"], ["shared"], [], [],
    ]);
  });

  it("keeps global counts independent of current focus and returns the union for any hits", () => {
    const topics = [shared, solo];
    const matches = watchwordMatches(topics, ["独立开发", "Claude", "No hits"]);
    expect(filterWatchedTopics(topics, { word: "独立开发" }, matches)).toEqual([shared]);
    expect(matches.get("Claude")?.size).toBe(2);
    expect(filterWatchedTopics(topics, { word: "No hits" }, matches)).toEqual([]);
    expect(filterWatchedTopics(topics, "any", matches)).toEqual(topics);
    expect(filterWatchedTopics(topics, null, matches)).toBe(topics);
  });

  it("drops evidence from disabled sources, and keeps phrases within one field", () => {
    const primary = summarizeTopic("phrase", [item("devto", "Building with AGENT", "SDK configuration")], now);
    const projected = projectTopics([shared, solo, primary], ["hackernews", "devto"], now);
    const matches = watchwordMatches(projected, ["独立开发", "NAS", "Agent SDK"]);
    expect([...matches.values()].map(ids => [...ids])).toEqual([[], ["shared"], []]);
  });
});
