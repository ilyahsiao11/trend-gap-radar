import { sources } from "@/config/sources";
import type { Region, SourceId } from "../types";

export type SourcePreset = "all" | Region;

export function sourcesForPreset(preset: SourcePreset): SourceId[] {
  return Object.values(sources)
    .filter(source => preset === "all" || source.region === preset)
    .map(source => source.id);
}

export function matchesSourcePreset(enabled: readonly SourceId[], preset: readonly SourceId[]) {
  const selection = new Set(enabled);
  return selection.size === preset.length && preset.every(id => selection.has(id));
}

export function toggleSoloSource(enabled: readonly SourceId[], id: SourceId): SourceId[] {
  return enabled.length === 1 && enabled[0] === id ? sourcesForPreset("all") : [id];
}

export function sourceSelectionLabel(enabled: readonly SourceId[]): string {
  if (enabled.length === 1) return sources[enabled[0]].name;
  return enabled.length === Object.keys(sources).length ? "" : `${enabled.length} 个信源`;
}

export const sourcePreferenceKey = "trendgap.sources";
const preferenceVersion = 4;
const sixSources: SourceId[] = ["hackernews", "reddit", "producthunt", "devto", "v2ex", "sspai"];
const tenSources: SourceId[] = [...sixSources, "douyin", "zhihu", "bilibili", "juejin"];
const legacyCatalogs: Partial<Record<number, SourceId[]>> = {
  1: sixSources,
  2: tenSources,
  3: [...tenSources, "baidu", "ithome"],
};
type SourceStorage = Pick<Storage, "getItem" | "setItem">;

export function writeSourcePreference(enabled: readonly SourceId[], storage?: Pick<Storage, "setItem">) {
  try {
    (storage ?? window.localStorage).setItem(sourcePreferenceKey, JSON.stringify({ version: preferenceVersion, enabled }));
  } catch { /* The selection still applies in this tab when storage is unavailable. */ }
}

// Undefined uses the default selection; an explicit empty list switches every source off.
export function restoreSourceSelection(shared?: SourceId[], storage?: SourceStorage): SourceId[] | undefined {
  if (shared !== undefined) return shared;
  try {
    const target = storage ?? window.localStorage;
    const raw = target.getItem(sourcePreferenceKey);
    if (!raw) return undefined;
    const value = JSON.parse(raw);
    const version = Array.isArray(value) ? 1 : value?.version;
    if (!Number.isInteger(version)) return undefined;
    const catalog = legacyCatalogs[version];
    if (!catalog && version !== preferenceVersion) return undefined;
    const ids: unknown = Array.isArray(value) ? value : value.enabled;
    if (!Array.isArray(ids) || !ids.every(id => typeof id === "string")) return undefined;
    const all = sourcesForPreset("all");
    let enabled = all.filter(id => ids.includes(id));
    if (ids.length && !enabled.length) return undefined;
    if (catalog) {
      // Compare with the catalog available when the preference was saved.
      // The first six IDs in a ten-source catalog can be a deliberate subset.
      if (matchesSourcePreset(enabled, catalog)) enabled = all;
      else {
        for (const region of ["cn", "overseas"] as const) {
          if (matchesSourcePreset(enabled, catalog.filter(id => sources[id].region === region))) {
            enabled = sourcesForPreset(region);
            break;
          }
        }
      }
      writeSourcePreference(enabled, target);
    }
    return enabled.length === all.length ? undefined : enabled;
  } catch {
    return undefined;
  }
}
