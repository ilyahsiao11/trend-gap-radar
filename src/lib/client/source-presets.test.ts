import { describe, expect, it } from "vitest";
import { sources } from "@/config/sources";
import { matchesSourcePreset, sourcesForPreset } from "./source-presets";

describe("source region presets", () => {
  it("includes all registered sources and partitions them by their configured region", () => {
    const all = sourcesForPreset("all");
    const cn = sourcesForPreset("cn");
    const overseas = sourcesForPreset("overseas");
    expect(all).toEqual(Object.values(sources).map(source => source.id));
    expect(cn).toEqual(["v2ex", "sspai"]);
    expect(overseas).toEqual(["hackernews", "reddit", "producthunt", "devto"]);
    expect(new Set([...cn, ...overseas])).toEqual(new Set(all));
  });

  it("recognizes a preset after toggling sources back on in a different order", () => {
    expect(matchesSourcePreset(["sspai", "v2ex"], sourcesForPreset("cn"))).toBe(true);
    expect(matchesSourcePreset(["sspai", "v2ex"], sourcesForPreset("all"))).toBe(false);
  });

  it("clears preset selection for an empty, partial or mixed set of sources", () => {
    const cn = sourcesForPreset("cn");
    expect(matchesSourcePreset([], cn)).toBe(false);
    expect(matchesSourcePreset(["v2ex"], cn)).toBe(false);
    expect(matchesSourcePreset(["v2ex", "devto"], cn)).toBe(false);
    expect(matchesSourcePreset([...cn, "devto"], cn)).toBe(false);
  });
});
