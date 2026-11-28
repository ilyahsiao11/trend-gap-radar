import { tmpdir } from "node:os";
import { join } from "node:path";
import { sources } from "../config/sources";
import { createDigestArchive } from "./archive";
import { CACHE_TTL_MS, createCache, RETRY_TTL_MS } from "./cache";
import { buildReports } from "./engine/reports";
import { clusterTopics } from "./engine/topics";
import { fetchAllSources } from "./fetchers";
import { radarRuntime } from "./radar-runtime";
import type { SourceHealth, SourceId, SourceItem, TopicCluster } from "./types";
import type { DailyDigest, HeatmapRow, SurgingKeyword } from "./engine/reports";

const sourceList = Object.values(sources).map(({ id, name, region, color, type, defaultEnabled }) => ({
  id, name, region, color, type, defaultEnabled,
}));

function analyze(items: SourceItem[], now: number) {
  const topics = clusterTopics(items, now);
  return { topics, ...buildReports(topics, now) };
}

export interface RadarSnapshot {
  topics: TopicCluster[];
  heatmapData: HeatmapRow[];
  surgingKeywords: SurgingKeyword[];
  dailyDigest: DailyDigest;
  dailyDigests: DailyDigest[];
  archiveStorage: "disk" | "memory";
  dataMode: "live" | "partial" | "stale" | "offline";
  fetchedAt: string;
  checkedAt: string;
  sourceHealth: SourceHealth[];
  sources: typeof sourceList;
  itemCount: number;
  sparklineBasis: "modeled";
}

const defaultArchiveDir = process.env.VERCEL === "1"
  ? join(tmpdir(), "trend-gap-radar")
  : join(process.cwd(), ".radar-data");

export function createRadarService(
  fetchSources = fetchAllSources,
  archive = createDigestArchive(process.env.RADAR_ARCHIVE_DIR ?? defaultArchiveDir),
  clock: () => number = Date.now,
) {
  const lastSuccess = new Map<SourceId, { items: SourceItem[]; cachedAt: string }>();
  return createCache<RadarSnapshot>(async (previous) => {
    const { items: fresh, sourceHealth: checkedSources } = await fetchSources();
    const now = clock();
    const checkedAt = new Date(now).toISOString();
    const freshBySource = new Map<SourceId, SourceItem[]>();
    for (const item of fresh) {
      const items = freshBySource.get(item.source);
      if (items) items.push(item);
      else freshBySource.set(item.source, [item]);
    }
    for (const [source, items] of freshBySource) lastSuccess.set(source, { items, cachedAt: checkedAt });
    const items = [...fresh];
    const sourceHealth = checkedSources.map((health): SourceHealth => {
      if (freshBySource.has(health.source)) return health;
      const cached = lastSuccess.get(health.source);
      if (!cached) return health;
      items.push(...cached.items);
      return {
        ...health, status: "degraded", itemCount: cached.items.length, cachedAt: cached.cachedAt,
        error: health.error ? health.error + "；已保留上次缓存" : "已保留上次缓存",
      };
    });
    const allFailed = fresh.length === 0;
    if (allFailed && previous && previous.itemCount > 0) {
      return { ...previous, sourceHealth, checkedAt, dataMode: "stale" };
    }
    const analysis = analyze(items, now);
    return {
      ...analysis,
      ...await archive(analysis.dailyDigest, !allFailed, analysis.topics),
      dataMode: allFailed ? "offline" : sourceHealth.some((source) => source.status !== "ok") ? "partial" : "live",
      fetchedAt: checkedAt,
      checkedAt,
      sourceHealth,
      sources: sourceList,
      itemCount: items.length,
      sparklineBasis: "modeled",
    };
  }, (snapshot) => ["offline", "stale"].includes(snapshot.dataMode) ? RETRY_TTL_MS : CACHE_TTL_MS, clock);
}

export const getRadar = radarRuntime.trendGapRadar ??= createRadarService();
