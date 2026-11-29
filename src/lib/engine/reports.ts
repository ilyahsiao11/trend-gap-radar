import type { GapType, Region, SourceId, TopicCluster } from "../types";
import { isGoldenTopic } from "../client/opportunity";
import { HIGH_GAP_SCORE, refreshStoredGap, restorePainPitch } from "./gaps";
import { itemKeywords } from "./keywords";
import { restoreDevelopmentCategory } from "./summary";

export interface HeatmapRow {
  category: string;
  overseasHeat: number | null;
  cnHeat: number | null;
  tempDiff: number | null;
  overseasItemCount: number;
  cnItemCount: number;
}

export interface SurgingKeyword {
  term: string;
  frequency: number;
  averageVelocity: number;
  category: string;
  sourceIds: SourceId[];
}

export interface DigestTopic {
  // Older local archives contain the headline and peak scores only.
  snapshot?: { topic: TopicCluster; observedAt: number; scoringVersion?: number };
  id: string;
  title: string;
  url: string;
  sourceIds: SourceId[];
  velocityScore: number;
  heatIndex: number;
  gapReason: string;
  gapScore: number;
}

export interface DailyDigest {
  date: string;
  timeZone: string;
  topTrend: DigestTopic | null;
  topGaps: Record<GapType, DigestTopic[]>;
  markdown: string;
}

const timeZone = "Asia/Shanghai";
const scoringVersion = 5;
const reportDate = new Intl.DateTimeFormat("en-CA", {
  timeZone,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const gapLabels = {
  tutorial: "求教程",
  alternative: "求平替对比",
  pain_point: "痛点吐槽",
  deep_dive: "深度科普",
} satisfies Record<GapType, string>;
const round = (value: number) => Math.round(value * 10) / 10;

interface RegionalTotals {
  heat: Record<Region, number>;
  itemCount: Record<Region, number>;
}

export function buildHeatmap(clusters: TopicCluster[]): HeatmapRow[] {
  const categories = new Map<string, RegionalTotals>();
  const totalHeat = { overseas: 0, cn: 0 };
  const observations = { overseas: 0, cn: 0 };

  for (const cluster of clusters) {
    const totals = categories.get(cluster.category) ?? {
      heat: { overseas: 0, cn: 0 },
      itemCount: { overseas: 0, cn: 0 },
    };
    // Split cluster heat among distinct platforms so reposting on one platform
    // cannot increase its region's share.
    const regionsBySource = new Map<SourceId, Region>();
    for (const item of [cluster.primaryItem, ...cluster.relatedItems]) {
      regionsBySource.set(item.source, item.region);
      totals.itemCount[item.region]++;
      observations[item.region]++;
    }
    const share = cluster.heatIndex / regionsBySource.size;
    for (const region of regionsBySource.values()) {
      totals.heat[region] += share;
      totalHeat[region] += share;
    }
    categories.set(cluster.category, totals);
  }

  // A missing regional feed cannot establish a temperature difference.
  function percent(value: number, region: Region) {
    if (!observations[region]) return null;
    return totalHeat[region] > 0 ? round(value * 100 / totalHeat[region]) : 0;
  }
  return Array.from(categories, ([category, { heat, itemCount }]) => {
    const overseasHeat = percent(heat.overseas, "overseas");
    const cnHeat = percent(heat.cn, "cn");
    return {
      category, overseasHeat, cnHeat,
      tempDiff: overseasHeat === null || cnHeat === null ? null : round(overseasHeat - cnHeat),
      overseasItemCount: itemCount.overseas, cnItemCount: itemCount.cn,
    };
  }).sort((a, b) => Math.abs(b.tempDiff ?? 0) - Math.abs(a.tempDiff ?? 0) || a.category.localeCompare(b.category));
}

interface WordStats {
  frequency: number;
  velocitySum: number;
  accelerating: boolean;
  sources: Set<SourceId>;
  categories: Map<string, number>;
}

export function buildKeywords(clusters: TopicCluster[]): SurgingKeyword[] {
  const terms = new Map<string, WordStats>();
  for (const cluster of clusters) {
    const accelerating = cluster.trendStatus === "rising" || cluster.trendStatus === "surging";
    for (const item of [cluster.primaryItem, ...cluster.relatedItems]) {
      for (const term of itemKeywords(item)) {
        const stats: WordStats = terms.get(term) ?? {
          frequency: 0, velocitySum: 0, accelerating: false,
          sources: new Set(), categories: new Map(),
        };
        stats.frequency++;
        stats.velocitySum += cluster.velocityScore;
        stats.accelerating ||= accelerating;
        stats.sources.add(item.source);
        stats.categories.set(cluster.category, (stats.categories.get(cluster.category) ?? 0) + 1);
        terms.set(term, stats);
      }
    }
  }

  const words: SurgingKeyword[] = [];
  for (const [term, stats] of terms) {
    if (!stats.accelerating || stats.sources.size < 2) continue;
    const [category] = [...stats.categories].sort(([a, ac], [b, bc]) => bc - ac || a.localeCompare(b))[0];
    words.push({
      term, category, frequency: stats.frequency,
      sourceIds: [...stats.sources].sort(),
      averageVelocity: round(stats.velocitySum / stats.frequency),
    });
  }
  const rank = (word: SurgingKeyword) => word.averageVelocity * Math.log2(1 + word.frequency)
    * (1 + 0.15 * (word.sourceIds.length - 2));
  return words.sort((a, b) => rank(b) - rank(a) || a.term.localeCompare(b.term)).slice(0, 14);
}

export function digestTopic(cluster: TopicCluster, observedAt: number): DigestTopic {
  const { id, title, sourceIds, velocityScore, heatIndex, gapReason, gapScore } = cluster;
  return { id, title, url: cluster.primaryItem.url, sourceIds, velocityScore, heatIndex, gapReason, gapScore,
    snapshot: { topic: cluster, observedAt, scoringVersion } };
}

function escapeMarkdown(value: string) {
  return value.replace(/\s+/g, " ").trim().replace(/[\\`*_{}\[\]<>#!|~]/g, "\\$&");
}

function linkedTitle(topic: DigestTopic) {
  const title = escapeMarkdown(topic.title);
  try {
    const url = new URL(topic.url);
    if (url.protocol === "https:" || url.protocol === "http:") return `[${title}](<${url.href}>)`;
  } catch {
    // Keep the text of items whose source did not supply a usable link.
  }
  return title;
}

function byVelocity(a: DigestTopic, b: DigestTopic) {
  return b.velocityScore - a.velocityScore || b.heatIndex - a.heatIndex || a.id.localeCompare(b.id);
}

function emptyGaps(): DailyDigest["topGaps"] {
  return { tutorial: [], alternative: [], pain_point: [], deep_dive: [] };
}

export function rankGaps<T extends DigestTopic>(topics: readonly T[]) {
  const byScore = [...topics].sort((a, b) => b.gapScore - a.gapScore || byVelocity(a, b));
  const distinct = new Map<string, T>();
  for (const topic of byScore) {
    if (!distinct.has(topic.id)) distinct.set(topic.id, topic);
    if (distinct.size === 3) break;
  }
  return [...distinct.values()];
}

export function digestOverview(report: Pick<DailyDigest, "topTrend" | "topGaps">) {
  const picks = Object.values(report.topGaps).flat();
  const entries = report.topTrend ? [report.topTrend, ...picks] : picks;
  return {
    gaps: new Set(picks.map(entry => entry.id)).size,
    golden: new Set(entries.filter(isGoldenTopic).map(entry => entry.id)).size,
    platforms: new Set(entries.flatMap(entry => entry.sourceIds)).size,
  };
}

export function digestMarkdown(
  date: string, topTrend: DigestTopic | null, topGaps: DailyDigest["topGaps"],
  includedTypes: readonly GapType[] = Object.keys(gapLabels) as GapType[],
): string {
  const { gaps, golden, platforms } = digestOverview({ topTrend, topGaps });
  const lines = [
    `# 热点与内容缺口日报 · ${date}`, "",
    `日报概览 · 收录缺口 ${gaps} 条 · 黄金选题 ${golden} 个 · 涉及平台 ${platforms} 个`, "",
    "## 今日头号趋势", "",
  ];
  if (topTrend) {
    lines.push(`- ${linkedTitle(topTrend)} · 增速 ${topTrend.velocityScore}/100 · 覆盖 ${topTrend.sourceIds.length} 个平台`);
  } else {
    lines.push("当日尚未观测到可用话题。");
  }
  for (const type of includedTypes) {
    lines.push("", `## ${gapLabels[type]}`, "");
    if (!topGaps[type].length) lines.push("当日尚未发现高分选题。");
    for (const topic of topGaps[type]) {
      lines.push(`- ${linkedTitle(topic)} · 缺口 ${topic.gapScore}/100`, `  - ${escapeMarkdown(topic.gapReason)}`);
    }
  }
  return lines.join("\n") + "\n";
}

export function renderDigest(date: string, topTrend: DigestTopic | null, topGaps: DailyDigest["topGaps"]): DailyDigest {
  return { date, timeZone, topTrend, topGaps, markdown: digestMarkdown(date, topTrend, topGaps) };
}

// Repair historical copy from the saved discussions, or the headline in older archives.
export function restoreDigest(report: DailyDigest): DailyDigest {
  function restore(entry: DigestTopic) {
    const snapshot = entry.snapshot;
    if (!snapshot) return restorePainPitch(entry);
    const topic = restoreDevelopmentCategory(refreshStoredGap(snapshot.topic));
    return topic === snapshot.topic ? entry : { ...entry, gapScore: topic.gapScore, gapReason: topic.gapReason,
      snapshot: { ...snapshot, topic } };
  }
  const topTrend = report.topTrend && restore(report.topTrend);
  let changed = topTrend !== report.topTrend;
  const groups = emptyGaps();
  for (const type of Object.keys(gapLabels) as GapType[]) {
    for (const entry of report.topGaps[type]) {
      const next = restore(entry);
      if (next === entry) groups[type].push(entry);
      else {
        changed = true;
        const target = next.snapshot ? next.snapshot.topic.gapType : type;
        if (target && next.gapScore >= HIGH_GAP_SCORE) groups[target].push(next);
      }
    }
  }
  if (!changed) return report;
  for (const type of Object.keys(gapLabels) as GapType[]) groups[type] = rankGaps(groups[type]);
  return renderDigest(report.date, topTrend, groups);
}

export function buildDigest(clusters: TopicCluster[], now: number): DailyDigest {
  const topics = clusters.map(cluster => digestTopic(cluster, now));
  const topGaps = emptyGaps();
  clusters.forEach((cluster, index) => {
    if (cluster.gapType && cluster.gapScore >= HIGH_GAP_SCORE) {
      topGaps[cluster.gapType].push(topics[index]);
    }
  });
  for (const type of Object.keys(gapLabels) as GapType[]) topGaps[type] = rankGaps(topGaps[type]);
  return renderDigest(reportDate.format(now), topics.sort(byVelocity)[0] ?? null, topGaps);
}

export function mergeDailyDigests(previous: DailyDigest, current: DailyDigest, observations: readonly TopicCluster[] = [],
  replaced?: ReadonlySet<string>): DailyDigest {
  if (previous.date !== current.date) return current;
  // A refresh can reclassify a topic even when it drops out of every top-three list.
  const observed = new Map(observations.map(topic => [topic.id, topic]));
  function keepPeak(entry: DigestTopic, type?: GapType) {
    if (replaced?.has(entry.id)) return false;
    const latest = observed.get(entry.id);
    if (!latest) return true;
    if (entry.snapshot?.scoringVersion !== scoringVersion) return false;
    if (type) return latest.gapType === type && latest.gapScore >= HIGH_GAP_SCORE;
    return entry.snapshot.topic.gapType === latest.gapType
      && (entry.gapScore >= HIGH_GAP_SCORE) === (latest.gapScore >= HIGH_GAP_SCORE);
  }

  const topGaps = emptyGaps();
  for (const type of Object.keys(gapLabels) as GapType[]) {
    topGaps[type] = rankGaps([...current.topGaps[type], ...previous.topGaps[type].filter(entry => keepPeak(entry, type))]);
  }
  const trends = [current.topTrend, previous.topTrend && keepPeak(previous.topTrend) ? previous.topTrend : null]
    .filter(topic => topic !== null);
  return renderDigest(current.date, trends.sort(byVelocity)[0] ?? null, topGaps);
}

export function buildReports(clusters: TopicCluster[], now: number) {
  return {
    heatmapData: buildHeatmap(clusters),
    surgingKeywords: buildKeywords(clusters),
    dailyDigest: buildDigest(clusters, now),
  };
}
