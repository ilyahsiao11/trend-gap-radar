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
