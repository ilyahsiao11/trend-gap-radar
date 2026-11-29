import { describe, expect, it } from "vitest";
import { parseUrlState, urlForState, type RadarUrlState } from "./url-state";
import { sourcesForPreset } from "./source-presets";

const home = "https://radar.example/";
const defaults: RadarUrlState = { view: "feed", mode: "all", featured: null, gap: null, keyword: "", q: "" };

describe("shareable radar views", () => {
  it.each([
    ["?filter=golden", { featured: "golden" }],
    ["?gap=tutorial", { gap: "tutorial" }],
    ["?keyword=codex", { keyword: "codex" }],
    ["?q=claude", { q: "claude" }],
    ["?filter=golden&q=ai", { featured: "golden", q: "ai" }],
    ["?infogap=1", { infoGap: true }],
    ["?sort=value", { sort: "value" }],
    ["?tab=ranking&filter=golden", { view: "ranking", featured: "golden" }],
    ["?tab=ranking&filter=resonance", { view: "ranking", featured: "resonance" }],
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

  it("shares an information-gap view with its region, search and source filters", () => {
    const input = new URL("?filter=overseas&q=postgres&infogap=1&source=hackernews&ref=editor#topics", home);
    const state = parseUrlState(input);
    expect(state).toEqual({ ...defaults, mode: "overseas", infoGap: true, q: "postgres", enabledSources: ["hackernews"] });
    const shared = urlForState(input, state, "share");
    expect(parseUrlState(shared)).toEqual(state);
    expect(shared.hash).toBe("#topics");
    expect(urlForState(shared, { ...state, infoGap: false }).searchParams.has("infogap")).toBe(false);
    expect(urlForState(shared, { ...state, view: "ranking" }).searchParams.has("infogap")).toBe(false);
  });

  it.each(["ai", "dev", "biz", "tech"] as const)("shares the featured preference %s with other controls", focus => {
    const url = new URL(`?focus=${focus}&filter=cn&q=芯片&infogap=1&ref=editor#topics`, home);
    const state = parseUrlState(url);
    expect(state).toEqual({ ...defaults, focus, mode: "cn", q: "芯片", infoGap: true });
    const shared = urlForState(url, state, "share");
    expect(parseUrlState(shared)).toEqual(state);
    expect(shared.searchParams.get("ref")).toBe("editor");
    expect(shared.hash).toBe("#topics");
    expect(urlForState(shared, { ...state, focus: "all" }).searchParams.has("focus")).toBe(false);
    expect(urlForState(shared, { ...state, view: "ranking" }).searchParams.has("focus")).toBe(false);
  });

  it.each(["?focus=all", "?focus=unknown", "?focus=", "?tab=ranking&focus=ai", "?tab=digest&focus=dev"])(
    "ignores a default, invalid or non-featured focus in %s", query => {
      const url = new URL(query, home);
      const state = parseUrlState(url);
      expect(state.focus).toBeUndefined();
      expect(urlForState(url, state).searchParams.has("focus")).toBe(false);
    },
  );

  it("shares value sorting with the featured focus and filters and clears only the sort on reset", () => {
    const input = new URL("?sort=value&focus=ai&infogap=1&q=codex&ref=editor#topics", home);
    const state = parseUrlState(input);
    expect(state).toEqual({ ...defaults, sort: "value", focus: "ai", infoGap: true, q: "codex" });
    const shared = urlForState(input, state, "share");
    expect(parseUrlState(shared)).toEqual(state);
    const cleared = urlForState(shared, { ...state, sort: undefined });
    expect(cleared.searchParams.has("sort")).toBe(false);
    expect(cleared.searchParams.get("ref")).toBe("editor");
    expect(cleared.hash).toBe("#topics");
    expect(urlForState(shared, { ...state, view: "ranking" }).searchParams.has("sort")).toBe(false);
  });

  it.each(["?sort=", "?sort=combined", "?sort=unknown", "?tab=ranking&sort=value", "?tab=digest&sort=value", "?tab=library&sort=value"])(
    "drops an unsupported or out-of-scope featured sort in %s", query => {
      const input = new URL(query, home);
      const state = parseUrlState(input);
      expect(state.sort).toBeUndefined();
      expect(urlForState(input, state).searchParams.has("sort")).toBe(false);
    },
  );

  it.each(["?infogap=0", "?infogap=true", "?infogap=", "?tab=ranking&infogap=1", "?tab=digest&infogap=1"])(
    "drops an invalid or out-of-scope information-gap switch %s", query => {
      const input = new URL(query, home);
      const state = parseUrlState(input);
      expect(state.infoGap).toBeUndefined();
      expect(urlForState(input, state).searchParams.has("infogap")).toBe(false);
    },
  );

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

  it("keeps the ranking's quick filter, topic filter and search in canonical order", () => {
    const input = new URL("?tab=ranking&filter=golden&filter=gap&q=claude", home);
    const ranking = parseUrlState(input);
    expect(ranking).toEqual({ ...defaults, view: "ranking", mode: "gap", featured: "golden", q: "claude" });
    expect(urlForState(input, ranking).search).toBe("?tab=ranking&filter=gap&filter=golden&q=claude");
  });

  it("ignores the feed-only new filter while looking for the first supported ranking filter", () => {
    const input = new URL("?tab=ranking&filter=new&filter=unknown&filter=resonance&filter=golden", home);
    const ranking = parseUrlState(input);
    expect(ranking.featured).toBe("resonance");
    expect(urlForState(input, { ...ranking, featured: "new" }).search).toBe("?tab=ranking");
    expect(parseUrlState(new URL("?tab=ranking&filter=new", home)).featured).toBeNull();
    expect(parseUrlState(new URL("?filter=new", home)).featured).toBe("new");
  });

  it.each(["golden", "resonance"] as const)("shares and clears a ranked %s view without losing the tab or anchor", featured => {
    const input = new URL("/?ref=editor#today", home);
    const state: RadarUrlState = { ...defaults, view: "ranking", featured, enabledSources: ["bilibili", "baidu"] };
    const link = urlForState(input, state, "share");
    expect(link.searchParams.getAll("filter")).toEqual([featured]);
    expect(parseUrlState(link)).toEqual(state);
    expect(urlForState(link, { ...defaults, view: "ranking" }).href).toBe(home + "?ref=editor&tab=ranking#today");
  });

  it("reopens a literal watchword and a search together on another device", () => {
    const input = new URL("?ref=team#review", home);
    const state = { ...defaults, watch: { word: " Ｃ++　& AI " }, q: "编译" };
    const link = urlForState(input, state);
    expect(link.searchParams.get("watch")).toBe("C++ & AI");
    expect(parseUrlState(link)).toEqual({ ...state, watch: { word: "C++ & AI" } });
    expect(urlForState(link, defaults).href).toBe(input.href);
  });

  it("shares personal filter switches without including stored words or saved topic IDs", () => {
    const link = urlForState(new URL(home), { ...defaults, watch: "any", hidePublished: true });
    expect(link.search).toBe("?watchlist=1&hidePublished=1");
    expect(parseUrlState(link)).toEqual({ ...defaults, watch: "any", hidePublished: true });
    expect(urlForState(link, { ...defaults, view: "digest" }).search).toBe("?tab=digest");
  });

  it("round-trips a heatmap category and source selection in registry order", () => {
    const state: RadarUrlState = { ...defaults, view: "ranking", category: "development", enabledSources: ["v2ex", "devto"] };
    const link = urlForState(new URL(home), state, "share");
    expect(link.searchParams.get("sources")).toBe("devto,v2ex");
    expect(parseUrlState(link)).toEqual({ ...state, enabledSources: ["devto", "v2ex"] });
  });

  it("distinguishes no enabled sources from missing or invalid filters", () => {
    const empty = urlForState(new URL(home), { ...defaults, enabledSources: [] }, "share");
    expect(parseUrlState(empty).enabledSources).toEqual([]);
    expect(parseUrlState(new URL("?sources=unknown&category=__proto__&watchlist=maybe", home))).toEqual(defaults);
    expect(urlForState(empty, defaults).href).toBe(home);
  });

  it("keeps an explicitly shared full catalog ahead of local preferences across reloads", () => {
    const all = sourcesForPreset("all");
    const state = parseUrlState(new URL("?sources=" + all.join(","), home));
    expect(state.enabledSources).toEqual(all);
    const canonical = urlForState(new URL(home), state, "share");
    expect(canonical.searchParams.get("sources")).toBe("all");
    expect(parseUrlState(canonical)).toEqual(state);
    expect(urlForState(canonical, defaults).href).toBe(home);
  });

  it("retains explicit old and new source IDs in shared selections", () => {
    const state = parseUrlState(new URL("?sources=ithome,juejin,zhihu,baidu,v2ex,unknown", home));
    expect(state.enabledSources).toEqual(["v2ex", "zhihu", "juejin", "baidu", "ithome"]);
    expect(parseUrlState(urlForState(new URL(home), state, "share"))).toEqual(state);
  });

  it("keeps a literal ten-source shared link scoped to its original IDs", () => {
    const ids = "hackernews,reddit,producthunt,devto,v2ex,sspai,douyin,zhihu,bilibili,juejin";
    const state = parseUrlState(new URL("?sources=" + ids, home));
    expect(state.enabledSources).toEqual(ids.split(","));
    expect(urlForState(new URL(home), state, "share").searchParams.get("sources")).toBe(ids);
  });

  it.each(sourcesForPreset("all"))("shares %s alone using the same single-source address on every device", source => {
    const input = new URL("?source=" + source, home);
    const state = parseUrlState(input);
    expect(state).toEqual({ ...defaults, enabledSources: [source] });
    expect(urlForState(new URL(home), state).href).toBe(input.href);
    expect(urlForState(new URL(home), state, "share").href).toBe(input.href);
  });

  it("opens a focused ranking and respects a valid source over a legacy selection", () => {
    const input = new URL("?tab=ranking&sources=zhihu,baidu&source=bilibili", home);
    const state = parseUrlState(input);
    expect(state).toEqual({ ...defaults, view: "ranking", enabledSources: ["bilibili"] });
    expect(urlForState(input, state).search).toBe("?tab=ranking&source=bilibili");
  });

  it("canonicalizes an old single-source link including duplicate IDs", () => {
    const input = new URL("?sources=douyin,douyin", home);
    const state = parseUrlState(input);
    expect(urlForState(input, state).search).toBe("?source=douyin");
    expect(urlForState(input, state, "share").search).toBe("?source=douyin");
  });

  it.each(["", "all", "unknown", "__proto__", "douyin,zhihu"])("ignores an invalid single-source ID %j", source => {
    const input = new URL("?source=" + source + "&ref=team#issues", home);
    expect(parseUrlState(input)).toEqual(defaults);
    expect(urlForState(input, defaults).href).toBe(home + "?ref=team#issues");
  });

  it("still reads valid legacy sources when the single-source parameter is invalid", () => {
    const state = parseUrlState(new URL("?source=bogus&sources=zhihu,baidu", home));
    expect(state.enabledSources).toEqual(["zhihu", "baidu"]);
  });

  it("removes source parameters from the address after multi-selection, clearing or disabling every source", () => {
    const input = new URL("?source=douyin&sources=douyin&ref=a&ref=b#news", home);
    for (const enabledSources of [sourcesForPreset("cn"), sourcesForPreset("all"), [], undefined]) {
      expect(urlForState(input, { ...defaults, enabledSources }).href).toBe(home + "?ref=a&ref=b#news");
    }
  });
});
