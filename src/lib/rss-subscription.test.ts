import { expect, it } from "vitest";
import { parseRssFilters, rssSubscriptionPath } from "./rss-subscription";
import { sourcesForPreset } from "./client/source-presets";
import type { GapType } from "./types";

const origin = "https://radar.example";

it("copies the bare digest URL for the default mode and blank searches", () => {
  expect(rssSubscriptionPath()).toBe("/api/rss");
  expect(rssSubscriptionPath({ mode: "gaps", q: "　 \t" })).toBe("/api/rss");
});

it.each<GapType>(["tutorial", "alternative", "pain_point", "deep_dive"])(
  "round-trips the digest URL for %s", gap => {
    const path = rssSubscriptionPath({ gap });
    expect(path).toBe(`/api/rss?gap=${gap}`);
    expect(parseRssFilters(new URL(path, origin).searchParams)).toEqual({ gap });
  },
);

it("copies a watchword subscription as one literal query value", () => {
  const q = "Claude & C++ / 中文#1?mode=gaps";
  const url = new URL(rssSubscriptionPath({ mode: "all", q }), origin);
  expect([...url.searchParams]).toEqual([["mode", "all"], ["q", q]]);
  expect(url.hash).toBe("");
});

it("canonicalizes reordered parameters and spacing while preserving the keyword's spelling", () => {
  const params = new URLSearchParams({ q: "  ＡＩ　 Claude\tCode  ", region: "cn", gap: "tutorial", mode: "all" });
  const filters = parseRssFilters(params);
  expect(filters).toEqual({ mode: "all", gap: "tutorial", region: "cn", q: "ＡＩ Claude Code" });
  expect(rssSubscriptionPath(filters)).toBe("/api/rss?mode=all&gap=tutorial&region=cn&q=%EF%BC%A1%EF%BC%A9+Claude+Code");
});

it("ignores unsupported options without dropping valid siblings", () => {
  expect(parseRssFilters(new URLSearchParams("mode=no&gap=constructor&region=overseas&q=Claude")))
    .toEqual({ region: "overseas", q: "Claude" });
  expect(parseRssFilters(new URLSearchParams("region=none&gap=tutorial"))).toEqual({ gap: "tutorial" });
  expect(parseRssFilters(new URLSearchParams("mode=gaps&q=+++&refresh=1"))).toEqual({});
});

it.each(sourcesForPreset("all"))("round-trips a subscription to %s", source => {
  const path = rssSubscriptionPath({ sources: [source] });
  expect(path).toBe(`/api/rss?source=${source}`);
  expect(parseRssFilters(new URL(path, origin).searchParams)).toEqual({ sources: [source] });
});

it("deduplicates recognized platforms in catalog order across comma lists and repeated parameters", () => {
  const params = new URLSearchParams("source=bilibili,unknown,%20zhihu&source=douyin,zhihu&mode=all");
  const filters = parseRssFilters(params);
  expect(filters).toEqual({ mode: "all", sources: ["douyin", "zhihu", "bilibili"] });
  const path = rssSubscriptionPath(filters);
  expect(path).toBe("/api/rss?mode=all&source=douyin%2Czhihu%2Cbilibili");
  expect(rssSubscriptionPath({ mode: "all", sources: ["bilibili", "zhihu", "douyin", "zhihu"] })).toBe(path);
});

it.each(["", ", ,", "__proto__,constructor,unknown", sourcesForPreset("all").join(",")])(
  "omits unrestricted sources and keeps the gap filter", source => {
    const filters = parseRssFilters(new URLSearchParams({ source, gap: "deep_dive" }));
    expect(filters).toEqual({ gap: "deep_dive" });
    expect(rssSubscriptionPath(filters)).toBe("/api/rss?gap=deep_dive");
  },
);
