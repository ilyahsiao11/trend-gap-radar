import { describe, expect, it } from "vitest";
import { parseUrlState, urlForState, type RadarUrlState } from "./url-state";

const home = "https://radar.example/";
const defaults: RadarUrlState = { view: "feed", mode: "all", featured: null, gap: null, keyword: "", q: "" };

describe("shareable radar views", () => {
  it.each([
    ["?filter=golden", { featured: "golden" }],
    ["?gap=tutorial", { gap: "tutorial" }],
    ["?keyword=codex", { keyword: "codex" }],
    ["?q=claude", { q: "claude" }],
    ["?filter=golden&q=ai", { featured: "golden", q: "ai" }],
    ["?tab=ranking&filter=overseas&gap=pain_point&keyword=mcp&q=ai",
      { view: "ranking", mode: "overseas", gap: "pain_point", keyword: "mcp", q: "ai" }],
    ["?tab=digest&gap=alternative", { view: "digest", gap: "alternative" }],
    ["?tab=library&gap=deep_dive&q=rust", { view: "library", gap: "deep_dive", q: "rust" }],
  ] as const)("round-trips %s", (search, changes) => {
    const input = new URL(search, home);
    const state = parseUrlState(input);
    expect(state).toEqual({ ...defaults, ...changes });
    expect(urlForState(input, state).search).toBe(search);
  });

  it("preserves both the quick filter and the featured pill", () => {
    const input = new URL("?filter=resonance&filter=cn", home);
    const state = parseUrlState(input);
    expect(state).toEqual({ ...defaults, mode: "cn", featured: "resonance" });
    expect(urlForState(input, state).search).toBe("?filter=cn&filter=resonance");
  });

  it("ignores invalid enums and preserves unrelated repeated fields and fragment on reset", () => {
    const input = new URL("/issues/?tab=nope&filter=unknown&gap=__proto__&ref=a&ref=b#section", home);
    const state = parseUrlState(input);
    expect(state).toEqual(defaults);
    expect(urlForState(input, state).href).toBe("https://radar.example/issues/?ref=a&ref=b#section");
    expect(input.searchParams.get("tab")).toBe("nope");
  });

  it("omits default, empty and whitespace-only fields", () => {
    const input = new URL("?tab=feed&filter=all&gap=&keyword=%20&q=%20", home);
    expect(parseUrlState(input)).toEqual(defaults);
    expect(urlForState(input, defaults).href).toBe(home);
    expect(urlForState(input, { ...defaults, keyword: " ", q: "\t" }).href).toBe(home);
  });

  it("preserves literal punctuation in searches and normalizes keyword spellings", () => {
    const q = "C++ & 机器学习 #1 = 50%";
    const input = new URL(home);
    input.searchParams.set("q", q);
    input.searchParams.set("keyword", " ＣｏＤｅＸ ");
    const state = parseUrlState(input);
    expect(state).toEqual({ ...defaults, keyword: "codex", q });
    expect(parseUrlState(urlForState(new URL(home), state))).toEqual(state);
  });

  it("leaves list-only selections out of the digest and library URLs", () => {
    const input = new URL("?filter=gap&filter=golden&gap=tutorial&keyword=mcp&q=claude", home);
    const feed = parseUrlState(input);
    const digest = urlForState(input, { ...feed, view: "digest" });
    expect(digest.search).toBe("?tab=digest&gap=tutorial");
    expect(parseUrlState(new URL(input.href + "&tab=digest"))).toEqual({ ...defaults, view: "digest", gap: "tutorial" });
    const library = urlForState(input, { ...feed, view: "library" });
    expect(library.search).toBe("?tab=library&gap=tutorial&q=claude");
    expect(parseUrlState(new URL(input.href + "&tab=library"))).toEqual({ ...defaults, view: "library", gap: "tutorial", q: "claude" });
  });

  it("keeps ranking filters and drops a featured-only pill", () => {
    const input = new URL("?tab=ranking&filter=golden&filter=gap&q=claude", home);
    const ranking = parseUrlState(input);
    expect(ranking).toEqual({ ...defaults, view: "ranking", mode: "gap", q: "claude" });
    expect(urlForState(input, { ...ranking, featured: "golden" }).search).toBe("?tab=ranking&filter=gap&q=claude");
  });
});
