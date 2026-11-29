import type { RadarSnapshot } from "../radar";
import type { DailyDigest } from "../engine/reports";
import { buildKeywords, renderDigest, restoreDigest } from "../engine/reports";
import { refreshStoredGap } from "../engine/gaps";
import { extractKeywords } from "../engine/keywords";
import { restoreTopicQuality } from "../engine/quality";
import { restoreDevelopmentCategory } from "../engine/summary";
import type { SourceHealth } from "../types";
import { gapTypes } from "./gap-distribution";
import { isSource, record, validCluster, validDigestEditorial, validDigestTopic } from "./validation";

export const snapshotKey = "trendgap.radar.snapshot";
const version = 6;
const beforeQualityVersion = 5;
// localStorage measures UTF-16 code units. Leave space for the user's saved briefs.
const maxCharacters = 750_000;
type SnapshotStorage = Pick<Storage, "getItem" | "setItem">;
export type ClientRadarSnapshot = Pick<RadarSnapshot, "topics" | "sourceHealth" | "surgingKeywords"
  | "fetchedAt" | "checkedAt" | "dataMode" | "itemCount" | "dailyDigest" | "dailyDigests" | "semanticPending">;
type SnapshotCore = Omit<ClientRadarSnapshot, "dailyDigest" | "dailyDigests">;
type CompactDay = Pick<DailyDigest, "date" | "topTrend" | "topGaps" | "editorial">;

function timestamp(value: unknown): value is string {
  return typeof value === "string" && Number.isFinite(Date.parse(value));
}

function validHealth(value: unknown): value is SourceHealth {
  return record(value) && isSource(value.source) && typeof value.status === "string" && ["ok", "degraded", "error"].includes(value.status)
    && Number.isFinite(value.itemCount) && Number.isFinite(value.latencyMs)
    && (value.error === undefined || typeof value.error === "string")
    && (value.cachedAt === undefined || timestamp(value.cachedAt));
}

function validCore(value: Record<string, unknown>): value is Record<string, unknown> & SnapshotCore {
  return timestamp(value.fetchedAt) && timestamp(value.checkedAt) && Number.isSafeInteger(value.itemCount)
    && (value.semanticPending === undefined || value.semanticPending === true)
    && typeof value.dataMode === "string" && ["live", "partial", "stale", "offline"].includes(value.dataMode)
    && Array.isArray(value.topics) && value.topics.every(validCluster)
    && Array.isArray(value.sourceHealth) && value.sourceHealth.every(validHealth)
    && Array.isArray(value.surgingKeywords) && value.surgingKeywords.every(word => record(word)
      && typeof word.term === "string" && typeof word.category === "string" && Number.isFinite(word.frequency)
      && Number.isFinite(word.averageVelocity) && Array.isArray(word.sourceIds) && word.sourceIds.every(isSource));
}

function validDay(day: unknown): day is CompactDay {
  if (!record(day) || !timestamp(day.date) || !/^\d{4}-\d{2}-\d{2}$/u.test(day.date)
    || (day.topTrend !== null && !validDigestTopic(day.topTrend))
    || (day.editorial !== undefined && !validDigestEditorial(day.editorial))) return false;
  const groups = day.topGaps;
  return record(groups) && gapTypes.every(type => Array.isArray(groups[type]) && groups[type].every(validDigestTopic));
}

function fullDay(day: unknown): day is DailyDigest {
  return validDay(day) && "markdown" in day && typeof day.markdown === "string"
    && "timeZone" in day && typeof day.timeZone === "string";
}

function snapshotKeywords(data: SnapshotCore) {
  // Older snapshots can have a filler term occupying a ranked slot. Refill it from the original posts.
  return data.surgingKeywords.some(({ term }) => extractKeywords(term).length === 0)
    ? buildKeywords(data.topics) : data.surgingKeywords;
}

export function parseRadarResponse(value: unknown): ClientRadarSnapshot | null {
  if (!record(value) || !validCore(value) || !fullDay(value.dailyDigest)
    || !Array.isArray(value.dailyDigests) || !value.dailyDigests.every(fullDay)) return null;
  // Pick only client-facing data, including every topic used by source and watchword filters.
  const { topics, sourceHealth, fetchedAt, checkedAt, itemCount, dataMode, dailyDigest, dailyDigests, semanticPending } = value;
  return { topics: topics.map(restoreTopicQuality), sourceHealth, surgingKeywords: snapshotKeywords(value), fetchedAt, checkedAt, itemCount, dataMode,
    dailyDigest: restoreDigest(dailyDigest), dailyDigests: dailyDigests.map(restoreDigest),
    ...(semanticPending ? { semanticPending } : {}) };
}

function cacheable(data: SnapshotCore) {
  return (data.dataMode === "live" || data.dataMode === "partial") && data.itemCount > 0 && data.topics.length > 0;
}

export function readRadarSnapshot(storage?: SnapshotStorage): ClientRadarSnapshot | null {
  try {
    const raw = (storage ?? window.localStorage).getItem(snapshotKey);
    if (!raw || raw.length > maxCharacters) return null;
    const value: unknown = JSON.parse(raw);
    if (!record(value) || (value.version !== version && value.version !== beforeQualityVersion) || !record(value.data) || !validCore(value.data)
      || !cacheable(value.data) || !Array.isArray(value.days) || !value.days.length || !value.days.every(validDay)) return null;
    const days = value.days.map(day => restoreDigest(renderDigest(day.date, day.topTrend, day.topGaps, day.editorial)));
    const data = value.data;
    const topics = data.topics.map(topic => {
      const restored = restoreDevelopmentCategory(refreshStoredGap(topic));
      return value.version === beforeQualityVersion ? restoreTopicQuality(restored) : restored;
    });
    const recategorized = topics.some((topic, index) => topic.category !== data.topics[index].category);
    return { ...data, topics, surgingKeywords: recategorized ? buildKeywords(topics) : snapshotKeywords(data),
      dailyDigest: days[0], dailyDigests: days };
  } catch {
    return null;
  }
}

export function writeRadarSnapshot(data: ClientRadarSnapshot, storage?: SnapshotStorage): boolean {
  if (!cacheable(data)) return false;
  try {
    const target = storage ?? window.localStorage;
    const existing = readRadarSnapshot(target);
    if (existing && Date.parse(existing.fetchedAt) > Date.parse(data.fetchedAt)) return false;
    const { dailyDigest, dailyDigests, semanticPending: _, ...core } = data;
    const days = [dailyDigest, ...dailyDigests.filter(day => day.date !== dailyDigest.date)]
      .map(({ date, topTrend, topGaps, editorial }) => ({ date, topTrend, topGaps, editorial }));
    // The archive already contains the current report; store each day only once.
    // Retry with the current day alone if a history-heavy snapshot exceeds the available quota.
    for (const history of days.length > 1 ? [days, days.slice(0, 1)] : [days]) {
      const raw = JSON.stringify({ version, data: core, days: history });
      if (raw.length > maxCharacters) continue;
      try {
        target.setItem(snapshotKey, raw);
        return true;
      } catch {
        // setItem is atomic: a preceding usable snapshot survives write failure.
      }
    }
  } catch {
    // The live view also works in a browser that denies storage access.
  }
  return false;
}

export interface RadarView {
  data: ClientRadarSnapshot | null;
  local: boolean;
  cache: string;
  error: string;
}

export function reconcileRadar(previous: RadarView, next: ClientRadarSnapshot | null, cache = ""): RadarView {
  if (!next) return { ...previous, error: previous.data?.topics.length
    ? "同步失败，继续显示上次快照。" : "连接失败，请重新抓取。" };
  if (previous.data?.topics.length) {
    const age = Date.parse(next.fetchedAt) - Date.parse(previous.data.fetchedAt);
    if (!next.topics.length || next.dataMode === "offline" || (next.dataMode === "stale" && age <= 0)) {
      return { ...previous, data: { ...previous.data, dataMode: "stale",
        checkedAt: next.checkedAt, sourceHealth: next.sourceHealth }, error: "暂未取得新话题，继续显示上次快照。" };
    }
    if (age < 0) {
      return { ...previous, error: "已保留时间较新的快照。" };
    }
  }
  return { data: next, local: false, error: next.dataMode === "stale" ? "信源暂不可用，显示上次快照。" : "", cache };
}
