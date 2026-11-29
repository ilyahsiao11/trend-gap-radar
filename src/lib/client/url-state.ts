import type { GapType, SourceId } from "../types";
import type { FeaturedFilter, QuickFilter } from "./filters";
import { gapTypes } from "./gap-distribution";
import { categoryLabels } from "./model";
import { sourcesForPreset } from "./source-presets";
import { urlForView, viewFromUrl, type WorkspaceView } from "./tabs";
import { isSource } from "./validation";
import { parseVerticalFocus, type VerticalFocus } from "./vertical-focus";
import { normalizeWatchword, type WatchFilter } from "./watchwords";

const allSources = sourcesForPreset("all");

export interface RadarUrlState {
  view: WorkspaceView;
  mode: QuickFilter;
  featured: FeaturedFilter | null;
  gap: GapType | null;
  keyword: string;
  q: string;
  category?: string | null;
  enabledSources?: SourceId[];
  watch?: WatchFilter;
  hidePublished?: boolean;
  infoGap?: boolean;
  focus?: VerticalFocus;
  sort?: "value";
}

function isListView(view: WorkspaceView) {
  return view === "feed" || view === "ranking";
}

function acceptsTopicFilter(view: WorkspaceView, value: string | null): value is FeaturedFilter {
  return (isListView(view) && (value === "golden" || value === "resonance"))
    || (view === "feed" && value === "new");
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
  const state: RadarUrlState = {
    view,
    mode: list && mode ? mode : "all",
    featured: filters.find(value => acceptsTopicFilter(view, value)) ?? null,
    gap: gapTypes.find(type => type === params.get("gap")) ?? null,
    keyword: list ? cleanKeyword(params.get("keyword") ?? "") : "",
    q: view === "digest" ? "" : (params.get("q") ?? "").trim(),
  };
  const category = params.get("category");
  if (list && category && Object.hasOwn(categoryLabels, category)) state.category = category;
  if (list && params.get("hidePublished") === "1") state.hidePublished = true;
  const source = params.get("source");
  const sourceList = params.get("sources");
  if (isSource(source)) state.enabledSources = [source];
  else if (sourceList === "none") state.enabledSources = [];
  else if (sourceList === "all") state.enabledSources = allSources;
  else if (sourceList) {
    const requested = sourceList.split(",");
    const enabled = allSources.filter(id => requested.includes(id));
    if (enabled.length) state.enabledSources = enabled;
  }
  if (view === "feed") {
    if (params.get("infogap") === "1") state.infoGap = true;
    if (params.get("sort") === "value") state.sort = "value";
    const focus = parseVerticalFocus(params.get("focus"));
    if (focus !== "all") state.focus = focus;
    const word = normalizeWatchword(params.get("watch") ?? "");
    if (word) state.watch = { word };
    else if (params.get("watchlist") === "1") state.watch = "any";
  }
  return state;
}

export function urlForState(url: URL, state: RadarUrlState, destination: "address" | "share" = "address"): URL {
  const next = urlForView(url, state.view);
  const params = next.searchParams;
  for (const key of ["filter", "gap", "keyword", "q", "category", "source", "sources", "watch", "watchlist", "hidePublished", "infogap", "focus", "sort"]) params.delete(key);
  // A region or gap filter can coexist with a topic filter in either list.
  if (isListView(state.view) && state.mode !== "all") params.append("filter", state.mode);
  if (acceptsTopicFilter(state.view, state.featured)) params.append("filter", state.featured);
  if (state.gap) params.set("gap", state.gap);
  const keyword = cleanKeyword(state.keyword);
  if (isListView(state.view) && keyword) params.set("keyword", keyword);
  const q = state.q.trim();
  if (state.view !== "digest" && q) params.set("q", q);
  if (isListView(state.view) && state.category && Object.hasOwn(categoryLabels, state.category)) params.set("category", state.category);
  const requested = state.enabledSources;
  if (requested) {
    const enabled = allSources.filter(source => requested.includes(source));
    if (enabled.length === 1) params.set("source", enabled[0]);
    // A copied multi-source selection must also work on a device with other preferences.
    else if (destination === "share") params.set("sources", enabled.length === allSources.length ? "all" : enabled.join(",") || "none");
  }
  if (state.view === "feed" && state.watch) {
    if (state.watch === "any") params.set("watchlist", "1");
    else params.set("watch", normalizeWatchword(state.watch.word));
  }
  if (isListView(state.view) && state.hidePublished) params.set("hidePublished", "1");
  if (state.view === "feed" && state.infoGap) params.set("infogap", "1");
  if (state.view === "feed" && state.focus && state.focus !== "all") params.set("focus", state.focus);
  if (state.view === "feed" && state.sort === "value") params.set("sort", "value");
  return next;
}
