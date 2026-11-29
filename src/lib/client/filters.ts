import type { SourceId, TopicCluster } from "../types";
import { summarizeTopic } from "../engine/summary";
import { buildDigest, digestTopic, mergeDailyDigests, rankGaps, renderDigest, restoreDigest, type DailyDigest, type DigestTopic } from "../engine/reports";
import { HIGH_GAP_SCORE } from "../engine/gaps";
import { evaluateEditorialValue } from "../engine/editorial-value";
import { isInfoGapTopic } from "../engine/info-gap";
import type { TopicTranslationLookup } from "../translation-shared";
import { isGoldenTopic } from "./opportunity";
import { categoryLabels } from "./model";
import { matchesSearchTerms, normalizeSearchText, searchTerms } from "./literal-match";
import type { TopicDeltas } from "./deltas";
import type { SavedStatuses } from "./library";

export { buildKeywords as visibleKeywords } from "../engine/reports";
export type QuickFilter = "all" | "gap" | "overseas" | "cn";
export type FeaturedFilter = "golden" | "resonance" | "new";
export type FeaturedSort = "combined" | "value" | "velocity" | "gap" | "latest";
export type RankingSortKey = "platforms" | "heat" | "velocity";
export type RankingSort = { key: RankingSortKey; direction: "asc" | "desc" };
export const defaultRankingSort: RankingSort = { key: "velocity", direction: "desc" };

const featuredPredicates = {
  golden: isGoldenTopic,
  resonance: (topic: TopicCluster) => topic.sourceIds.length >= 2,
  new: (topic: TopicCluster, deltas?: TopicDeltas) => deltas?.get(topic.id)?.kind === "new",
};

export function nextFeaturedFilter(current: FeaturedFilter | null, selected: FeaturedFilter | null) {
  return selected === current ? null : selected;
}

export function filterFeaturedTopics(topics: TopicCluster[], filter: FeaturedFilter | null, deltas?: TopicDeltas) {
  return filter ? topics.filter(topic => featuredPredicates[filter](topic, deltas)) : topics;
}

export function filterInfoGapTopics(topics: TopicCluster[], enabled: boolean) {
  return enabled ? topics.filter(isInfoGapTopic) : topics;
}

export function filterPublishedTopics(topics: TopicCluster[], savedStatuses: SavedStatuses, hidePublished: boolean) {
  return hidePublished ? topics.filter(topic => savedStatuses.get(topic.id) !== "published") : topics;
}

export function filterTopicNoise(topics: TopicCluster[], hideLowSignal: boolean, muted: ReadonlySet<string>) {
  let mutedCount = 0;
  let lowSignalCount = 0;
  if (!hideLowSignal && !muted.size) return { topics, mutedCount, lowSignalCount };
  const visible = topics.filter(topic => {
    // A topic hidden by both controls counts once, under the explicit mute.
    if (muted.has(topic.id)) { mutedCount++; return false; }
    if (hideLowSignal && topic.lowSignal) { lowSignalCount++; return false; }
    return true;
  });
  return { topics: mutedCount || lowSignalCount ? visible : topics, mutedCount, lowSignalCount };
}

export function featuredCounts(topics: TopicCluster[], deltas?: TopicDeltas): Record<FeaturedFilter, number> {
  const counts = { golden: 0, resonance: 0, new: 0 };
  for (const topic of topics) {
    if (featuredPredicates.golden(topic)) counts.golden++;
    if (featuredPredicates.resonance(topic)) counts.resonance++;
    if (featuredPredicates.new(topic, deltas)) counts.new++;
  }
  return counts;
}

function publishedTime(topic: TopicCluster) {
  const time = Date.parse(topic.primaryItem.publishedAt ?? "");
  return Number.isFinite(time) ? time : -Infinity;
}

const sortValue = {
  combined: (topic: TopicCluster) => topic.velocityScore * 0.6 + topic.gapScore * 0.32 + topic.heatIndex * 0.08,
  velocity: (topic: TopicCluster) => topic.velocityScore,
  gap: (topic: TopicCluster) => topic.gapScore,
  latest: publishedTime,
};

export function sortFeaturedTopics(topics: TopicCluster[], sort: FeaturedSort, boost?: (topic: TopicCluster) => number,
  editorialValues?: ReadonlyMap<string, number>,
) {
  const adjustment = (topic: TopicCluster) => topic.lowSignal ? 0 : (boost?.(topic) ?? 0);
  if (sort === "value") {
    const ranked = topics.map(topic => {
      const score = editorialValues?.get(topic.id) ?? evaluateEditorialValue(topic).score;
      return { topic, score, adjusted: score + adjustment(topic) };
    });
    return ranked.sort((a, b) => b.adjusted - a.adjusted || b.score - a.score || compareDefaultRank(a.topic, b.topic))
      .map(({ topic }) => topic);
  }
  const value = sortValue[sort];
  if (sort === "combined" && boost) {
    return [...topics].sort((a, b) => value(b) - value(a) + (adjustment(b) - adjustment(a)) || compareDefaultRank(a, b));
  }
  return [...topics].sort((a, b) => value(b) - value(a) || compareDefaultRank(a, b));
}

const rankingValue = {
  platforms: (topic: TopicCluster) => topic.sourceIds.length,
  heat: (topic: TopicCluster) => topic.heatIndex,
  velocity: sortValue.velocity,
};

function compareDefaultRank(a: TopicCluster, b: TopicCluster) {
  return b.velocityScore - a.velocityScore || b.heatIndex - a.heatIndex || a.id.localeCompare(b.id, "en");
}

export function nextRankingSort(current: RankingSort, key: RankingSortKey): RankingSort {
  return { key, direction: current.key === key && current.direction === "desc" ? "asc" : "desc" };
}

export function sortRankingTopics(topics: readonly TopicCluster[], sort = defaultRankingSort) {
  const value = rankingValue[sort.key];
  const direction = sort.direction === "desc" ? -1 : 1;
  return [...topics].sort((a, b) => direction * (value(a) - value(b)) || compareDefaultRank(a, b));
}

export function topFiveTopics(topics: readonly TopicCluster[]) {
  return sortRankingTopics(topics).slice(0, 5);
}

function projectTopic(topic: TopicCluster, enabled: Set<SourceId>, now: number) {
  if (topic.sourceIds.every(id => enabled.has(id))) return topic;
  const items = [topic.primaryItem, ...topic.relatedItems].filter(item => enabled.has(item.source));
  if (!items.length) return null;
  const visible = summarizeTopic(topic.id, items, now, undefined, Boolean(topic.resonance));
  if (topic.resonance) {
    const sourceGroups = topic.resonance.sourceGroups
      .map(group => group.filter(source => enabled.has(source))).filter(group => group.length);
    if (sourceGroups.length >= 2) visible.resonance = { ...topic.resonance, sourceGroups };
  }
  return visible;
}

export function projectTopics(topics: TopicCluster[], sources: SourceId[], now: number): TopicCluster[] {
  const enabled = new Set(sources);
  return topics.map(topic => projectTopic(topic, enabled, now))
    .filter(topic => topic !== null)
    .sort(compareDefaultRank);
}

export function filterTopics(
  topics: TopicCluster[], mode: QuickFilter, query: string, keyword: string, lookupTranslation?: TopicTranslationLookup,
) {
  const terms = searchTerms(query);
  const selectedTerm = normalizeSearchText(keyword);
  return topics.filter(topic => {
    if (mode === "gap" && !topic.gapType) return false;
    const items = [topic.primaryItem, ...topic.relatedItems];
    if ((mode === "overseas" || mode === "cn") && !items.some(item => item.region === mode)) return false;
    if (selectedTerm && !topic.keywords.includes(selectedTerm)) return false;
    if (!terms.length) return true;
    const translation = lookupTranslation?.(topic);
    return matchesSearchTerms([
      topic.title, topic.gapReason, topic.category, categoryLabels[topic.category] ?? "", ...topic.keywords,
      ...items.flatMap(item => [item.title, item.description, ...item.tags]),
      translation?.titleZh ?? "", translation?.summaryZh ?? "",
    ], terms);
  });
}

export function projectDigest(digest: DailyDigest, sources: SourceId[], live?: { visibleTopics: TopicCluster[]; observedAt: number }) {
  const enabled = new Set(sources);
  function project(entry: DigestTopic | null) {
    if (!entry) return null;
    if (entry.sourceIds.every(id => enabled.has(id))) return entry;
    // A summary-only archive has no alternate URLs or per-source interactions.
    if (!entry.snapshot) return null;
    const { topic, observedAt } = entry.snapshot;
    const visible = projectTopic(topic, enabled, observedAt);
    return visible ? digestTopic(visible, observedAt) : null;
  }
  const topGaps: DailyDigest["topGaps"] = { tutorial: [], alternative: [], pain_point: [], deep_dive: [] };
  for (const type of Object.keys(topGaps) as (keyof typeof topGaps)[]) {
    for (const entry of digest.topGaps[type]) {
      const visible = project(entry);
      if (!visible || visible.gapScore < HIGH_GAP_SCORE) continue;
      const gapType = visible.snapshot ? visible.snapshot.topic.gapType : type;
      if (gapType) topGaps[gapType].push(visible);
    }
  }
  for (const type of Object.keys(topGaps) as (keyof typeof topGaps)[]) {
    topGaps[type] = rankGaps(topGaps[type]);
  }
  const archived = renderDigest(digest.date, project(digest.topTrend), topGaps, digest.editorial);
  if (live) {
    // Select from all visible observations, including stories outside the global top three.
    const current = buildDigest(live.visibleTopics, live.observedAt);
    if (current.date === digest.date) return mergeDailyDigests(archived, { ...current, editorial: digest.editorial }, live.visibleTopics);
  }
  return restoreDigest(archived);
}
