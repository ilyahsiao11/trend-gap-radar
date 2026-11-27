import { tmpdir } from "node:os";
import { join } from "node:path";
import { sources } from "../config/sources";
import { createDigestArchive } from "./archive";
import { CACHE_TTL_MS, createCache, RETRY_TTL_MS } from "./cache";
import { buildReports } from "./engine/reports";
import { clusterTopics } from "./engine/topics";
import { fetchAllSources } from "./fetchers";
import { radarRuntime } from "./radar-runtime";
import type { SourceHealth, SourceItem, TopicCluster } from "./types";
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
  return createCache<RadarSnapshot>(async (previous) => {
    const { items, sourceHealth } = await fetchSources();
    const now = clock();
    const checkedAt = new Date(now).toISOString();
    const allFailed = sourceHealth.length > 0 && sourceHealth.every((source) => source.status === "error");
    if (allFailed && previous && previous.itemCount > 0) {
      return { ...previous, sourceHealth, checkedAt, dataMode: "stale" };
    }
    const analysis = analyze(items, now);
    return {
      ...analysis,
      ...await archive(analysis.dailyDigest, items.length > 0, analysis.topics),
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

export const getRadar = createRadarService();
radarRuntime.trendGapPeekRadarCache = getRadar.peek;
