import { describe, expect, it } from "vitest";
import type { SourceId, SourceItem } from "../types";
import type { SurgingKeyword } from "../engine/reports";
import { summarizeTopic } from "../engine/summary";
import { projectTopics } from "./filters";
import { cachedTopicLookup } from "./translations";
import { addWatchword, clearConfirmedWatchwords, editWatchwords, filterWatchedTopics, readWatchwords, recommendWatchwords, watchwordKey, watchwordLimit, watchwordMatches, writeWatchwords } from "./watchwords";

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

  it("persists the entire search as one normalized watchword alongside a newer change from another tab", () => {
    const storage = browserStorage();
    writeWatchwords(storage, ["尊界"]);
    const phrase = "Claude Code Agent SDK " + "集成".repeat(100);
    const raw = phrase.replace("Claude Code", "　 Ｃｌａｕｄｅ　 Code");
    const result = editWatchwords([], raw, "add", false, storage);
    expect(result).toEqual({ words: ["尊界", phrase], sessionOnly: false });
    expect(readWatchwords(storage)).toEqual(result.words);
  });

  it("rechecks duplicates and the remaining capacity against storage when the action is clicked", () => {
    const storage = browserStorage();
    writeWatchwords(storage, ["C++", ...Array.from({ length: 11 }, (_, i) => "term " + i)]);
    expect(editWatchwords([], " ｃ＋＋ ", "add", false, storage).error).toBe("该关注词已添加。");
    expect(editWatchwords([], "尊界", "add", false, storage).error).toBe("最多可添加 12 个关注词。");
    expect(readWatchwords(storage)).toHaveLength(12);
    expect(readWatchwords(storage)).not.toContain("尊界");
  });

  it("marks a storage failure as session-only and persists the pending words when storage recovers", () => {
    const storage = { getItem: () => null, setItem: () => { throw new Error("quota"); } };
    const result = editWatchwords([], " Codex ", "add", false, storage);
    expect(result).toEqual({ words: ["Codex"], sessionOnly: true });
    const available = browserStorage();
    const saved = editWatchwords(result.words, "尊界", "add", result.sessionOnly, available);
    expect(saved.sessionOnly).toBe(false);
    expect(readWatchwords(available)).toEqual(["Codex", "尊界"]);
  });

  it("persists an empty list after confirmation and leaves unrelated local data intact", () => {
    const storage = browserStorage();
    const confirmed = ["Rust", "NAS", "独立开发"];
    storage.setItem("other", "keep");
    writeWatchwords(storage, confirmed);
    expect(clearConfirmedWatchwords(confirmed, storage)).toEqual({ words: [], sessionOnly: false });
    expect(readWatchwords(storage)).toEqual([]);
    expect(storage.getItem("other")).toBe("keep");
  });

  it("preserves words added in another tab before confirmation, including after storage recovers", () => {
    const storage = browserStorage();
    writeWatchwords(storage, ["Codex", "MCP"]);
    expect(clearConfirmedWatchwords(["Codex", "NAS", "独立开发"], storage)).toEqual({ words: ["MCP"], sessionOnly: false });
    expect(readWatchwords(storage)).toEqual(["MCP"]);
  });

  it("reports a session-only clear when browser storage cannot be read or written", () => {
    const denied = () => { throw new Error("denied"); };
    expect(clearConfirmedWatchwords(["Rust", "NAS", "独立开发"], { getItem: denied, setItem: denied }))
      .toEqual({ words: [], sessionOnly: true });
    expect(clearConfirmedWatchwords(["Rust", "NAS", "独立开发"], { getItem: () => '["NAS","MCP"]', setItem: denied }))
      .toEqual({ words: ["MCP"], sessionOnly: true });
  });
});

describe("watchword recommendations", () => {
  function keyword(term: string, averageVelocity: number, sourceIds: SourceId[] = ["devto", "v2ex"]): SurgingKeyword {
    return { term, averageVelocity, sourceIds, frequency: 3, category: "开发技术" };
  }

  it("takes the four fastest distinct cross-platform terms without reordering the sidebar's ranking", () => {
    const keywords = [
      keyword("Rust", 60), keyword("Ｃｌａｕｄｅ　Code", 87), keyword("claude code", 85),
      keyword("NAS", 70), keyword("Browser", 60), keyword("Docker", 59),
      keyword("Only here", 99, ["devto", "devto"]),
    ];
    const original = keywords.slice();
    expect(recommendWatchwords(keywords)).toEqual(["Claude Code", "NAS", "Rust", "Browser"]);
    expect(keywords).toEqual(original);
  });

  it("keeps a short live shortlist when fewer than four terms qualify", () => {
    expect(recommendWatchwords([keyword("", 85), keyword("  独立开发 ", 72), keyword("独立开发", 60)]))
      .toEqual(["独立开发"]);
  });

  it("skips generic starter candidates without restricting words a user enters manually", () => {
    const terms = ["often", "ＤＥＶ", "AI", "code", "ML", "fun", "app", "ＡＰＰＳ", "免费", "系统", "做了", "公司", "看不到",
      "Claude", "编程语言", "codex"];
    expect(recommendWatchwords(terms.map((term, index) => keyword(term, 90 - index))))
      .toEqual(["Claude", "编程语言", "codex"]);
    expect(addWatchword([], "app").words).toEqual(["app"]);
  });

  it("excludes muted substrings in both ranked and fallback suggestions and permits an empty list", () => {
    expect(recommendWatchwords([keyword("Claude Code", 88), keyword("固态电池", 74), keyword("SQLite", 65)], ["ＣＬＡＵＤＥ", "电池"]))
      .toEqual(["SQLite"]);
    expect(recommendWatchwords([], ["CLauDe", "开发"])).toEqual(["Agent", "效率工具"]);
    expect(recommendWatchwords([], ["claude", "agent", "独立", "工具"])).toEqual([]);
  });

  it.each([
    { name: "an empty snapshot", words: [] },
    { name: "a snapshot with no eligible terms", words: [keyword(" ", 65), keyword("NAS", 60, ["v2ex"])] },
  ])("offers the four starter words for $name", ({ words }) => {
    expect(recommendWatchwords(words)).toEqual(["Claude", "Agent", "独立开发", "效率工具"]);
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

  it("counts topics from cached Chinese titles and summaries and applies both watch selections", () => {
    const translated = summarizeTopic("translated", [item("devto", "An introduction to neural networks", "Benchmarks for storing model data")], now);
    const topics = [shared, translated];
    const cache = new Map([
      [translated.title, "神经网络"],
      [translated.primaryItem.description, "机械硬盘与神经网络模型数据的基准测试"],
    ]);
    const matches = watchwordMatches(topics, ["神经网络", "机械硬盘", "独立开发", "神经网络 机械硬盘"], cachedTopicLookup(cache, true));

    expect([...matches.values()].map(ids => [...ids])).toEqual([["translated"], ["translated"], ["shared"], []]);
    expect(filterWatchedTopics(topics, { word: "机械硬盘" }, matches)).toEqual([translated]);
    expect(filterWatchedTopics(topics, "any", matches)).toEqual(topics);
  });

  it("removes cached Chinese matches when bilingual display is off and keeps original matches", () => {
    const translated = summarizeTopic("disk", [item("devto", "Hard disk benchmarks", "Comparing disk performance")], now);
    const topics = [translated];
    const cache = new Map([[translated.title, "机械硬盘基准测试"]]);
    const terms = ["机械硬盘", "benchmarks"];
    expect(watchwordMatches(topics, terms, cachedTopicLookup(cache, true)).get("机械硬盘")?.size).toBe(1);

    const disabled = watchwordMatches(topics, terms, cachedTopicLookup(cache, false));
    expect(disabled.get("机械硬盘")?.size).toBe(0);
    expect(filterWatchedTopics(topics, { word: "机械硬盘" }, disabled)).toEqual([]);
    expect(filterWatchedTopics(topics, "any", disabled)).toEqual(topics);
  });
});
