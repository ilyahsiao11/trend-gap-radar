import { gapTypes } from "./client/gap-distribution";
import { sourcesForPreset } from "./client/source-presets";
import type { GapType, Region, SourceId } from "./types";

export interface RssFilters {
  mode?: "all" | "gaps";
  gap?: GapType;
  region?: Region;
  q?: string;
  sources?: readonly SourceId[];
}

const catalog = sourcesForPreset("all");

// Equivalent selections use one feed URL, independent of checkbox or request order.
export function normalizeRssSources(ids?: readonly string[]): SourceId[] | undefined {
  if (!ids?.length) return undefined;
  const selected = catalog.filter(id => ids.includes(id));
  return selected.length > 0 && selected.length < catalog.length ? selected : undefined;
}

export function cleanRssQuery(query?: string | null) {
  return query?.trim().replace(/\s+/gu, " ");
}

export function parseRssFilters(params: URLSearchParams): RssFilters {
  const filters: RssFilters = {};
  if (params.get("mode") === "all") filters.mode = "all";
  const gapParam = params.get("gap");
  const gap = gapTypes.find(type => type === gapParam);
  if (gap) filters.gap = gap;
  const region = params.get("region");
  if (region === "cn" || region === "overseas") filters.region = region;
  const query = cleanRssQuery(params.get("q"));
  if (query) filters.q = query;
  const sources = normalizeRssSources(params.getAll("source").flatMap(list => list.split(",").map(id => id.trim())));
  if (sources) filters.sources = sources;
  return filters;
}

export function rssSubscriptionPath(filters: RssFilters = {}): string {
  const params = new URLSearchParams();
  if (filters.mode === "all") params.set("mode", filters.mode);
  if (filters.gap) params.set("gap", filters.gap);
  if (filters.region) params.set("region", filters.region);
  const query = cleanRssQuery(filters.q);
  if (query) params.set("q", query);
  const sources = normalizeRssSources(filters.sources);
  if (sources) params.set("source", sources.join(","));
  return params.size ? `/api/rss?${params}` : "/api/rss";
}
