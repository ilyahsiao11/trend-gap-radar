import type { SourceId } from "../types";
import { isSource, record } from "./validation";

// Keep a shared multi-source view on this history entry after cleaning its URL.
const key = "trendgapSources";

export function sourcesFromHistory(entry: unknown): SourceId[] | undefined {
  const ids = record(entry) ? entry[key] : undefined;
  return Array.isArray(ids) && ids.every(isSource) ? ids : undefined;
}

export function historyWithSources(entry: unknown, selection?: SourceId[]) {
  // A single source is already in the URL. The default comes from local preferences.
  const ids = selection?.length === 1 ? undefined : selection;
  if (ids === undefined) {
    if (!record(entry) || !Object.hasOwn(entry, key)) return entry;
    const next = { ...entry };
    delete next[key];
    return next;
  }
  const previous = sourcesFromHistory(entry);
  if (previous?.length === ids.length && ids.every((id, i) => previous[i] === id)) return entry;
  return { ...(record(entry) ? entry : {}), [key]: ids };
}
