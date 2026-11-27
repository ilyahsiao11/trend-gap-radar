import { describe, expect, it } from "vitest";
import { highlightTerms, splitHighlights } from "./highlight";
import type { WatchFilter } from "./watchwords";

function marked(text: string, query = "", keyword = "", selection: WatchFilter = null, watchwords: string[] = []) {
  const parts = splitHighlights(text, highlightTerms(query, keyword, selection, watchwords));
  expect(parts.map(part => part.text).join("")).toBe(text);
  return parts.filter(part => part.matched).map(part => part.text);
}

describe("featured text highlights", () => {
  it("uses literal user input including regex operators and HTML-like text", () => {
    expect(marked("<script> C++ [api] a.b axb $$$ .* (a+)+?", "C++ [api] a.b $$$ .* (a+)+? <script>"))
      .toEqual(["<script>", "C++", "[api]", "a.b", "$$$", ".*", "(a+)+?"]);
  });

  it("matches free text within words, across casing and compatibility characters", () => {
    expect(marked("NAS / ＮＡＳＡ / claudeCode", "nas ＣＯＤＥ")).toEqual(["NAS", "ＮＡＳ", "Code"]);
  });

  it("keeps original graphemes and multi-space phrases when normalized offsets differ", () => {
    const text = "🚀 cafe\u0301 Ｃｌａｕｄｅ\u3000 Code and oﬃce";
    expect(marked(text, "CAFÉ ffi", "", { word: "Claude Code" }))
      .toEqual(["cafe\u0301", "Ｃｌａｕｄｅ\u3000 Code", "ﬃ"]);
  });

  it("highlights only selected watchwords and respects ASCII word boundaries", () => {
    const text = "NASA 与 NAS 存储，搭建NAS服务。独立开发者用Claude。";
    const words = ["NAS", "独立开发", "Claude"];
    expect(marked(text, "", "", { word: "NAS" }, words)).toEqual(["NAS", "NAS"]);
    expect(marked(text, "", "", "any", words)).toEqual(["NAS", "NAS", "独立开发", "Claude"]);
    expect(marked(text, "", "", null, words)).toEqual([]);
  });

  it("merges overlapping intervals once with coexisting search, keyword and watch filters", () => {
    expect(marked("Claude Code has banana", "claude ana", "code", { word: "Claude Code" }))
      .toEqual(["Claude Code", "anana"]);
  });

  it("recognizes selected canonical terms in visible bilingual aliases and inflections", () => {
    expect(marked("浏览器和 Browsers / browser", "", "browser")).toEqual(["浏览器", "Browsers", "browser"]);
    expect(marked("MCP and Model Context Protocol", "", "mcp")).toEqual(["MCP", "Model Context Protocol"]);
    expect(marked("GPT‑5.1 / GPT 4.5", "", "gpt-5.1")).toEqual(["GPT‑5.1"]);
  });

  it("does not mark unrelated visible text when a related thread supplied the match", () => {
    expect(marked("这条标题只有别的词", "Claude", "", "any", ["NAS"])).toEqual([]);
    expect(marked("", "", "", "any", [])).toEqual([]);
  });
});
