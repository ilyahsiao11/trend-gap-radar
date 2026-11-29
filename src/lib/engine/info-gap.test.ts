import { describe, expect, it } from "vitest";
import type { SourceId } from "../types";
import { classifyInfoGap, isInfoGapTopic, pickInfoGapHighlights, type InfoGapKind } from "./info-gap";

function topic(id: string, sourceIds: readonly SourceId[], velocityScore = 0, gapScore = 0, lowSignal?: true) {
  return { id, sourceIds, velocityScore, gapScore, lowSignal };
}

describe("info gap classification", () => {
  it.each<[string, readonly SourceId[], number, number, InfoGapKind]>([
    ["empty sources despite high scores", [], 100, 100, "none"],
    ["below both inclusive thresholds", ["hackernews"], 44, 54, "none"],
    ["the velocity cutoff for an overseas source", ["reddit"], 45, 0, "overseas-to-cn"],
    ["the gap cutoff for an overseas source", ["devto"], 0, 55, "overseas-to-cn"],
    ["two distinct overseas platforms", ["lobsters", "huggingface"], 0, 0, "overseas-to-cn"],
    ["a repeated overseas source", ["techcrunch", "techcrunch"], 44, 54, "none"],
    ["the velocity cutoff for a Chinese source", ["v2ex"], 45, 0, "cn-to-overseas"],
    ["the gap cutoff for a Chinese source", ["zhihu"], 0, 55, "cn-to-overseas"],
    ["two distinct Chinese platforms", ["bilibili", "ithome"], 0, 0, "cn-to-overseas"],
    ["a repeated Chinese source", ["sspai", "sspai"], 44, 54, "none"],
    ["regions represented at any scores", ["reddit", "baidu"], 0, 0, "cross-region"],
    ["regions represented in reversed order", ["juejin", "arstechnica"], 90, 80, "cross-region"],
  ])("classifies %s", (_description, sourceIds, velocityScore, gapScore, expected) => {
    const candidate = topic("sample", sourceIds, velocityScore, gapScore);
    expect(classifyInfoGap(candidate)).toBe(expected);
    expect(isInfoGapTopic(candidate)).toBe(expected === "overseas-to-cn" || expected === "cn-to-overseas");
  });

  it.each<readonly [readonly SourceId[]]>([
    [["hackernews", "reddit"]], [["sspai", "douyin"]], [["v2ex", "reddit"]],
  ])("always excludes low-signal topics with sources %j", sourceIds => {
    const candidate = topic("noise", sourceIds, 100, 100, true);
    expect(classifyInfoGap(candidate)).toBe("none");
    expect(isInfoGapTopic(candidate)).toBe(false);
    expect(pickInfoGapHighlights([candidate])).toEqual([]);
  });
});

describe("info gap highlights", () => {
  const overseas = [
    topic("overseas-first", ["reddit", "hackernews"], 65, 70),
    topic("overseas-second", ["producthunt"], 73, 32),
    topic("overseas-third", ["lobsters"], 47, 35),
  ];
  const domestic = [
    topic("domestic-first", ["ithome"], 93, 75),
    topic("domestic-second", ["bilibili"], 90, 74),
    topic("domestic-third", ["juejin"], 55, 60),
  ];

  it("chooses the strongest two overseas and one domestic topics, excluding resonance and noise", () => {
    const candidates = [domestic[1], overseas[2], topic("shared", ["reddit", "v2ex"], 100, 100),
      overseas[1], domestic[0], topic("noise", ["reddit"], 100, 100, true), overseas[0],
      topic("quiet", ["v2ex"], 44, 54)];
    expect(pickInfoGapHighlights(candidates)).toEqual([
      { topic: overseas[0], kind: "overseas-to-cn" },
      { topic: overseas[1], kind: "overseas-to-cn" },
      { topic: domestic[0], kind: "cn-to-overseas" },
    ]);
    expect(candidates[0]).toBe(domestic[1]);
  });

  it("fills missing slots from either direction and stays within the size limit", () => {
    expect(pickInfoGapHighlights(overseas).map(entry => entry.topic)).toEqual(overseas);
    expect(pickInfoGapHighlights([...domestic, overseas[0]]).map(entry => entry.topic)).toEqual([overseas[0], ...domestic.slice(0, 2)]);
    expect(pickInfoGapHighlights(domestic).map(entry => entry.topic)).toEqual(domestic);
    expect(pickInfoGapHighlights([domestic[0]])).toEqual([{ topic: domestic[0], kind: "cn-to-overseas" }]);
    expect(pickInfoGapHighlights([...overseas, ...domestic], 99)).toHaveLength(3);
    expect(pickInfoGapHighlights([...overseas, ...domestic], 2).map(entry => entry.topic)).toEqual([overseas[0], domestic[0]]);
    expect(pickInfoGapHighlights([...overseas, ...domestic], 1)[0].topic).toBe(overseas[0]);
    expect(pickInfoGapHighlights([...overseas, ...domestic], 0)).toEqual([]);
    expect(pickInfoGapHighlights([])).toEqual([]);
  });

  it("breaks equal scores by corroborating platforms and stable topic ID", () => {
    const broad = topic("z-platforms", ["reddit", "hackernews"], 80, 70);
    const singleA = topic("a-id", ["reddit", "reddit"], 80, 70);
    const singleB = topic("b-id", ["reddit"], 80, 70);
    for (const input of [[singleB, singleA, broad], [broad, singleA, singleB]]) {
      expect(pickInfoGapHighlights(input).map(entry => entry.topic.id)).toEqual([broad.id, singleA.id, singleB.id]);
    }
  });

  it("prioritizes a concrete writing gap over a faster general community thread", () => {
    const community = topic("oss-potluck", ["devto"], 84);
    const video = topic("ai-video-brief", ["devto"], 75, 68);
    const architecture = topic("architecture-docs", ["hackernews"], 39, 75);
    const local = topic("riemann", ["bilibili"], 58, 88);
    expect(pickInfoGapHighlights([community, video, architecture, local]).map(({ topic }) => topic.id))
      .toEqual([video.id, architecture.id, local.id]);
  });

  it("applies the focus boost within each direction while retaining quotas and eligibility", () => {
    const leading = topic("leading", ["reddit"], 95, 90);
    const close = topic("close", ["producthunt"], 75, 70);
    const focused = topic("focus", ["lobsters"], 65, 56);
    const noise = topic("noise", ["reddit"], 100, 100, true);
    const quiet = topic("quiet", ["v2ex"], 44, 54);
    const list = [leading, close, focused, noise, quiet, domestic[0]];
    const boost = (entry: typeof leading) => [focused, noise, quiet].includes(entry) ? 18 : 0;
    expect(pickInfoGapHighlights(list).map(entry => entry.topic.id)).toEqual([leading.id, close.id, domestic[0].id]);
    expect(pickInfoGapHighlights(list, 3, boost)).toEqual([
      { topic: leading, kind: "overseas-to-cn" }, { topic: focused, kind: "overseas-to-cn" },
      { topic: domestic[0], kind: "cn-to-overseas" },
    ]);
  });
});
