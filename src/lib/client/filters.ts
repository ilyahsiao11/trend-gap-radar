import type { SourceId, TopicCluster } from "../types";
import { summarizeTopic } from "../engine/summary";
import { digestTopic, rankGaps, renderDigest, type DailyDigest, type DigestTopic } from "../engine/reports";
import { HIGH_GAP_SCORE } from "../engine/gaps";

export { buildKeywords as visibleKeywords } from "../engine/reports";
export type QuickFilter = "all" | "gap" | "overseas" | "cn";

function projectTopic(topic: TopicCluster, enabled: Set<SourceId>, now: number) {
  if (topic.sourceIds.every(id => enabled.has(id))) return topic;
  const items = [topic.primaryItem, ...topic.relatedItems].filter(item => enabled.has(item.source));
  if (!items.length) return null;
  const visible = summarizeTopic(topic.id, items, now, undefined, Boolean(topic.resonance));
  if (topic.resonance) {
    const sourceGroups = topic.resonance.sourceGroups
      .map(group => group.filter(source => enabled.has(source))).filter(group => group.length);
    if (sourceGroups.length >= 2) visible.resonance = { entity: topic.resonance.entity, sourceGroups };
  }
  return visible;
}

export function projectTopics(topics: TopicCluster[], sources: SourceId[], now: number): TopicCluster[] {
  const enabled = new Set(sources);
  return topics.map(topic => projectTopic(topic, enabled, now))
    .filter(topic => topic !== null)
    .sort((a, b) => b.velocityScore - a.velocityScore || b.heatIndex - a.heatIndex || a.id.localeCompare(b.id));
}

const normalize = (text: string) => text.normalize("NFKC").trim().toLowerCase();

export function filterTopics(topics: TopicCluster[], mode: QuickFilter, query: string, keyword: string) {
  const terms = normalize(query).split(/\s+/).filter(Boolean);
  const selectedTerm = normalize(keyword);
  return topics.filter(topic => {
    if (mode === "gap" && !topic.gapType) return false;
    const items = [topic.primaryItem, ...topic.relatedItems];
    if ((mode === "overseas" || mode === "cn") && !items.some(item => item.region === mode)) return false;
    if (selectedTerm && !topic.keywords.includes(selectedTerm)) return false;
    if (!terms.length) return true;
    const text = normalize([topic.category, ...topic.keywords, ...items.flatMap(item =>
      [item.title, item.description, ...item.tags])].join(" "));
    return terms.every(term => text.includes(term));
  });
}

export function projectDigest(digest: DailyDigest, sources: SourceId[]) {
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
  return renderDigest(digest.date, project(digest.topTrend), topGaps);
}
