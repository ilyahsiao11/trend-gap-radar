import type { GapType } from "../types";
import type { FeaturedFilter, QuickFilter } from "./filters";
import { gapTypes } from "./gap-distribution";
import { urlForView, viewFromUrl, type WorkspaceView } from "./tabs";

export interface RadarUrlState {
  view: WorkspaceView;
  mode: QuickFilter;
  featured: FeaturedFilter | null;
  gap: GapType | null;
  keyword: string;
  q: string;
}

function isListView(view: WorkspaceView) {
  return view === "feed" || view === "ranking";
}

function cleanKeyword(value: string) {
  return value.normalize("NFKC").trim().toLowerCase();
}

export function parseUrlState(url: URL): RadarUrlState {
  const view = viewFromUrl(url);
  const params = url.searchParams;
  const filters = params.getAll("filter");
  const list = isListView(view);
  const mode = filters.find(value => value === "gap" || value === "overseas" || value === "cn");
  const featured = filters.find(value => value === "golden" || value === "resonance" || value === "new");
  return {
    view,
    mode: list && mode ? mode : "all",
    featured: view === "feed" && featured ? featured : null,
    gap: gapTypes.find(type => type === params.get("gap")) ?? null,
    keyword: list ? cleanKeyword(params.get("keyword") ?? "") : "",
    q: view === "digest" ? "" : (params.get("q") ?? "").trim(),
  };
}

export function urlForState(url: URL, state: RadarUrlState): URL {
  const next = urlForView(url, state.view);
  const params = next.searchParams;
  for (const key of ["filter", "gap", "keyword", "q"]) params.delete(key);
  // The quick filter and the featured pill can be active together in the feed.
  if (isListView(state.view) && state.mode !== "all") params.append("filter", state.mode);
  if (state.view === "feed" && state.featured) params.append("filter", state.featured);
  if (state.gap) params.set("gap", state.gap);
  const keyword = cleanKeyword(state.keyword);
  if (isListView(state.view) && keyword) params.set("keyword", keyword);
  const q = state.q.trim();
  if (state.view !== "digest" && q) params.set("q", q);
  return next;
}
