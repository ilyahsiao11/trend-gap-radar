import { describe, expect, it, vi } from "vitest";
import { sources } from "@/config/sources";
import type { SourceId } from "../types";
import { matchesSourcePreset, restoreSourceSelection, sourcePreferenceKey, sourceSelectionLabel, sourcesForPreset,
  toggleSoloSource, writeSourcePreference } from "./source-presets";

describe("source region presets", () => {
  it("includes all registered sources and partitions them by their configured region", () => {
    const all = sourcesForPreset("all");
    const cn = sourcesForPreset("cn");
    const overseas = sourcesForPreset("overseas");
    expect(all).toEqual(Object.values(sources).map(source => source.id));
    expect(cn).toEqual(["v2ex", "sspai", "douyin", "zhihu", "bilibili", "juejin", "baidu", "ithome"]);
    expect(overseas).toEqual(["hackernews", "reddit", "producthunt", "devto", "lobsters", "huggingface", "arstechnica", "techcrunch"]);
    expect(all).toHaveLength(16);
    expect(new Set([...cn, ...overseas])).toEqual(new Set(all));
  });

  it("recognizes a preset after toggling sources back on in a different order", () => {
    expect(matchesSourcePreset(sourcesForPreset("cn").reverse(), sourcesForPreset("cn"))).toBe(true);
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

describe("single-source focus", () => {
  it("can focus each registered platform and restore the entire catalog with the same action", () => {
    const all = sourcesForPreset("all");
    for (const id of all) {
      const selected = toggleSoloSource(all, id);
      expect(selected).toEqual([id]);
      expect(sourceSelectionLabel(selected)).toBe(sources[id].name);
      expect(toggleSoloSource(selected, id)).toEqual(all);
    }
  });

  it("replaces a regional preset with the selected platform without changing the original selection", () => {
    const original = sourcesForPreset("overseas");
    expect(toggleSoloSource(original, "douyin")).toEqual(["douyin"]);
    expect(original).toEqual(sourcesForPreset("overseas"));
  });

  it("switches directly from one focused platform to another", () => {
    expect(toggleSoloSource(["zhihu"], "douyin")).toEqual(["douyin"]);
  });

  it("can focus a platform when all checkboxes are off", () => {
    expect(toggleSoloSource([], "hackernews")).toEqual(["hackernews"]);
  });

  it("shows only a count for an empty or mixed set and omits the source label after a reset", () => {
    expect(sourceSelectionLabel([])).toBe("0 个信源");
    expect(sourceSelectionLabel(["baidu", "ithome"])).toBe("2 个信源");
    expect(sourceSelectionLabel(toggleSoloSource(["zhihu"], "zhihu"))).toBe("");
  });
});

const original: SourceId[] = ["hackernews", "reddit", "producthunt", "devto", "v2ex", "sspai"];
const previous: SourceId[] = [...original, "douyin", "zhihu", "bilibili", "juejin"];
const twelve: SourceId[] = [...previous, "baidu", "ithome"];

function preferences(value: unknown) {
  const entries = new Map([[sourcePreferenceKey, JSON.stringify(value)]]);
  return {
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: vi.fn((key: string, raw: string) => { entries.set(key, raw); }),
  };
}

describe("source preferences after catalog expansion", () => {
  it("upgrades the unversioned original selection to the sixteen-source default", () => {
    const store = preferences(original);
    expect(restoreSourceSelection(undefined, store)).toBeUndefined();
    expect(JSON.parse(store.getItem(sourcePreferenceKey)!)).toEqual({ version: 4, enabled: sourcesForPreset("all") });
  });

  describe.each([[1, original], [2, previous], [3, twelve]] as const)("version %i", (version, catalog) => {
    it.each(["all", "cn", "overseas"] as const)("restores the historical %s preset and upgrades it once", preset => {
      const ids = catalog.filter(id => preset === "all" || sources[id].region === preset).reverse();
      const store = preferences({ version, enabled: ids });
      const expected = preset === "all" ? undefined : sourcesForPreset(preset);
      expect(restoreSourceSelection(undefined, store)).toEqual(expected);
      expect(restoreSourceSelection(undefined, store)).toEqual(expected);
      expect(JSON.parse(store.getItem(sourcePreferenceKey)!)).toEqual({ version: 4, enabled: sourcesForPreset(preset) });
      expect(store.setItem).toHaveBeenCalledTimes(1);
    });
  });

  it("preserves deliberate exclusions and an empty selection", () => {
    const partial = original.filter(id => id !== "reddit");
    for (const ids of [partial, []]) expect(restoreSourceSelection(undefined, preferences(ids))).toEqual(ids);
  });

  it("preserves custom selections from the ten-source catalog, even if they matched a six-source preset", () => {
    for (const enabled of [original, ["v2ex", "sspai"], previous.filter(id => id !== "juejin"), []]) {
      const store = preferences({ version: 2, enabled });
      expect(restoreSourceSelection(undefined, store)).toEqual(enabled);
      expect(JSON.parse(store.getItem(sourcePreferenceKey)!)).toEqual({ version: 4, enabled });
    }
  });

  it("keeps deliberate source exclusions from the twelve-source catalog", () => {
    for (const enabled of [previous, twelve.filter(id => id !== "reddit"), ["hackernews", "devto"], []]) {
      const store = preferences({ version: 3, enabled });
      expect(restoreSourceSelection(undefined, store)).toEqual(enabled);
      expect(JSON.parse(store.getItem(sourcePreferenceKey)!)).toEqual({ version: 4, enabled });
    }
  });

  it("retains deliberate selections of just the previous catalog or its Chinese sources after upgrading", () => {
    const store = preferences(null);
    for (const ids of [twelve, previous, previous.filter(id => sources[id].region === "cn"), original, ["v2ex", "sspai"] as SourceId[]]) {
      writeSourcePreference(ids, store);
      expect(restoreSourceSelection(undefined, store)).toEqual(ids);
    }
  });

  it("uses a shared source filter for this visit without touching the saved preference", () => {
    const store = preferences({ version: 2, enabled: ["douyin", "juejin"] });
    for (const ids of [sourcesForPreset("all"), ["zhihu"] as SourceId[], []]) {
      expect(restoreSourceSelection(ids, store)).toEqual(ids);
    }
    expect(store.setItem).not.toHaveBeenCalled();
    expect(restoreSourceSelection(undefined, store)).toEqual(["douyin", "juejin"]);
    expect(store.setItem).toHaveBeenCalledTimes(1);
  });

  it("falls back to default sources for unreadable or malformed preferences", () => {
    for (const value of [{ version: 9, enabled: [] }, ["unknown"], { version: 2, enabled: false }, [false]]) {
      expect(restoreSourceSelection(undefined, preferences(value))).toBeUndefined();
    }
    const blocked = { getItem() { throw new Error("SecurityError"); }, setItem() { throw new Error("QuotaExceededError"); } };
    expect(restoreSourceSelection(undefined, blocked)).toBeUndefined();
    expect(() => writeSourcePreference([], blocked)).not.toThrow();
  });
});
