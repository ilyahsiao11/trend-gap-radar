import { gapTypes } from "./client/gap-distribution";
import type { GapType, Region } from "./types";

export interface RssFilters {
  mode?: "all" | "gaps";
  gap?: GapType;
  region?: Region;
  q?: string;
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
  return filters;
}

export function rssSubscriptionPath(filters: RssFilters = {}): string {
  const params = new URLSearchParams();
  if (filters.mode === "all") params.set("mode", filters.mode);
  if (filters.gap) params.set("gap", filters.gap);
  if (filters.region) params.set("region", filters.region);
  const query = cleanRssQuery(filters.q);
  if (query) params.set("q", query);
  return params.size ? `/api/rss?${params}` : "/api/rss";
}
