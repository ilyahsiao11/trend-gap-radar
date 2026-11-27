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

export const sourcePreferenceKey = "trendgap.sources";
const legacySources: SourceId[] = ["hackernews", "reddit", "producthunt", "devto", "v2ex", "sspai"];
type SourceStorage = Pick<Storage, "getItem" | "setItem">;

export function writeSourcePreference(enabled: readonly SourceId[], storage?: Pick<Storage, "setItem">) {
  try {
    (storage ?? window.localStorage).setItem(sourcePreferenceKey, JSON.stringify({ version: 2, enabled }));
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
    const legacy = Array.isArray(value) || value?.version === 1;
    if (!legacy && value?.version !== 2) return undefined;
    const ids: unknown = Array.isArray(value) ? value : value.enabled;
    if (!Array.isArray(ids) || !ids.every(id => typeof id === "string")) return undefined;
    const all = sourcesForPreset("all");
    let enabled = all.filter(id => ids.includes(id));
    if (ids.length && !enabled.length) return undefined;
    if (legacy) {
      if (matchesSourcePreset(enabled, legacySources)) enabled = all;
      else if (matchesSourcePreset(enabled, ["v2ex", "sspai"])) enabled = sourcesForPreset("cn");
      writeSourcePreference(enabled, target);
    }
    return enabled.length === all.length ? undefined : enabled;
  } catch {
    return undefined;
  }
}
