import { tmpdir } from "node:os";
import { join } from "node:path";
import { sources } from "../config/sources";
import type { AiGenerationLimit } from "./ai-route";
import { createDigestArchive } from "./archive";
import { CACHE_TTL_MS, createCache, RETRY_TTL_MS } from "./cache";
import { buildReports } from "./engine/reports";
import { refineSemanticClusters, semanticCandidates } from "./engine/semantic-cluster";
import { clusterTopics } from "./engine/topics";
import { fetchAllSources } from "./fetchers";
import { llmHealth } from "./llm";
import { radarRuntime } from "./radar-runtime";
import type { SourceHealth, SourceId, SourceItem, TopicCluster } from "./types";
import type { DailyDigest, HeatmapRow, SurgingKeyword } from "./engine/reports";

const sourceList = Object.values(sources).map(({ id, name, region, color, type, defaultEnabled }) => ({
  id, name, region, color, type, defaultEnabled,
}));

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
  semanticPending?: true;
}

const defaultArchiveDir = process.env.VERCEL === "1"
  ? join(tmpdir(), "trend-gap-radar")
  : join(process.cwd(), ".radar-data");

type BackgroundTask = (task: () => Promise<void>) => void;

function modelConfigured() {
  const { openaiConfigured, deepseekConfigured } = llmHealth();
  return openaiConfigured || deepseekConfigured;
}

export function createRadarService(
  fetchSources = fetchAllSources,
  archive = createDigestArchive(process.env.RADAR_ARCHIVE_DIR ?? defaultArchiveDir),
  clock: () => number = Date.now,
  semantic = { refine: refineSemanticClusters, enabled: modelConfigured },
) {
  const lastSuccess = new Map<SourceId, { items: SourceItem[]; cachedAt: string }>();
  let archiveQueue = Promise.resolve();
  function archiveInOrder<T>(write: () => Promise<T>) {
    const next = archiveQueue.then(write);
    archiveQueue = next.then(() => {}, () => {});
    return next;
  }

  const cache = createCache<RadarSnapshot>(async (previous) => {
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
      const { semanticPending: _, ...lastSnapshot } = previous;
      return { ...lastSnapshot, sourceHealth, checkedAt, dataMode: "stale" };
    }
    const topics = clusterTopics(items, now);
    const reports = buildReports(topics, now);
    const pending = !allFailed && topics.length >= 2 && semantic.enabled()
      && new Set(semanticCandidates(topics).map(topic => topic.primaryItem.source)).size >= 2;
    return {
      topics,
      ...reports,
      ...await archiveInOrder(() => archive(reports.dailyDigest, !allFailed, topics)),
      dataMode: allFailed ? "offline" : sourceHealth.some((source) => source.status !== "ok") ? "partial" : "live",
      fetchedAt: checkedAt,
      checkedAt,
      sourceHealth,
      sources: sourceList,
      itemCount: items.length,
      sparklineBasis: "modeled",
      ...(pending ? { semanticPending: true as const } : {}),
    };
  }, (snapshot) => ["offline", "stale"].includes(snapshot.dataMode) ? RETRY_TTL_MS : CACHE_TTL_MS, clock);

  const scheduled = new WeakSet<RadarSnapshot>();
  async function refine(snapshot: RadarSnapshot, limit?: AiGenerationLimit) {
    const { semanticPending: _, ...base } = snapshot;
    try {
      if (!cache.isCurrent(snapshot)) return;
      const now = Date.parse(snapshot.fetchedAt);
      const topics = await semantic.refine(snapshot.topics, now, limit);
      if (topics === snapshot.topics || !cache.isCurrent(snapshot)) return;
      const retained = new Set(topics);
      const replaced = new Set(snapshot.topics.filter(topic => !retained.has(topic)).map(topic => topic.id));
      const reports = buildReports(topics, now);
      await archiveInOrder(async () => {
        if (!cache.isCurrent(snapshot)) return;
        const history = await archive(reports.dailyDigest, true, topics, replaced);
        if (cache.isCurrent(snapshot)) cache.replace(snapshot, { ...base, ...reports, ...history, topics });
      });
    } catch {
      // The rule-based data remains usable if enrichment or its storage fails.
    } finally {
      cache.replace(snapshot, base);
    }
  }

  async function read(refresh = false, schedule?: BackgroundTask, limit?: AiGenerationLimit) {
    const result = await cache(refresh);
    if (schedule && result.value.semanticPending && !scheduled.has(result.value)) {
      scheduled.add(result.value);
      schedule(() => refine(result.value, limit));
    }
    return result;
  }
  return Object.assign(read, { peek: cache.peek });
}

export const getRadar = radarRuntime.trendGapRadar ??= createRadarService();
