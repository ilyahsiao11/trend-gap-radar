import type { RadarSnapshot } from "../radar";
import type { TopicCluster } from "../types";
import { record } from "./validation";

export const deltaBaselineKey = "trendgap.topic-baseline.v1";
const retentionMs = 48 * 60 * 60 * 1000;
const entryLimit = 400;
const warmingThreshold = 5;

export type TopicDelta = { kind: "new" } | { kind: "warming"; increase: number };
export type TopicDeltas = ReadonlyMap<string, TopicDelta>;
export const emptyDeltas: TopicDeltas = new Map();

interface SeenTopic {
  velocityScore: number;
  seenAt: number;
  // Remember only badges for the current snapshot so a cache hit can replay them.
  delta?: TopicDelta;
}

export interface TopicBaseline {
  fetchedAt: number;
  entries: ReadonlyMap<string, SeenTopic>;
}

type Snapshot = Pick<RadarSnapshot, "fetchedAt" | "dataMode"> & {
  topics: readonly Pick<TopicCluster, "id" | "velocityScore">[];
};

function validSeenTopic(value: unknown): value is SeenTopic {
  if (!record(value) || !Number.isFinite(value.velocityScore) || !Number.isSafeInteger(value.seenAt)) return false;
  const delta = value.delta;
  return delta === undefined || (record(delta) && (delta.kind === "new"
    || (delta.kind === "warming" && typeof delta.increase === "number" && Number.isFinite(delta.increase)
      && delta.increase >= warmingThreshold)));
}

export function readTopicBaseline(storage?: Pick<Storage, "getItem">): TopicBaseline | null {
  try {
    const raw = (storage ?? window.localStorage).getItem(deltaBaselineKey);
    if (!raw) return null;
    const value: unknown = JSON.parse(raw);
    if (!record(value) || typeof value.fetchedAt !== "number" || !Number.isSafeInteger(value.fetchedAt)
      || !record(value.entries)) return null;
    const entries = new Map<string, SeenTopic>();
    for (const [id, entry] of Object.entries(value.entries)) {
      if (!id || entries.size >= entryLimit || !validSeenTopic(entry)) return null;
      entries.set(id, entry);
    }
    return { fetchedAt: value.fetchedAt, entries };
  } catch {
    return null;
  }
}

export function writeTopicBaseline(baseline: TopicBaseline, storage?: Pick<Storage, "setItem">) {
  try {
    (storage ?? window.localStorage).setItem(deltaBaselineKey, JSON.stringify({
      fetchedAt: baseline.fetchedAt, entries: Object.fromEntries(baseline.entries),
    }));
  } catch { /* The in-memory baseline still supports refreshes within this visit. */ }
}

function recentBaseline(baseline: TopicBaseline | null, now: number) {
  if (!baseline) return null;
  const fresh = [...baseline.entries].filter(([, entry]) => entry.seenAt >= now - retentionMs);
  return fresh.length === baseline.entries.size ? baseline : { ...baseline, entries: new Map(fresh) };
}

export function compareTopicSnapshot(previous: TopicBaseline | null, snapshot: Snapshot | null, local: boolean, now: number): {
  baseline: TopicBaseline | null; deltas: TopicDeltas;
} {
  const baseline = recentBaseline(previous, now);
  if (!snapshot) return { baseline, deltas: emptyDeltas };
  const fetchedAt = Date.parse(snapshot.fetchedAt);
  const deltas = new Map<string, TopicDelta>();
  if (fetchedAt === baseline?.fetchedAt) {
    for (const { id } of snapshot.topics) {
      const delta = baseline.entries.get(id)?.delta;
      if (delta) deltas.set(id, delta);
    }
    return { baseline, deltas };
  }
  if (local || !Number.isFinite(fetchedAt) || (baseline && fetchedAt < baseline.fetchedAt)
    || !snapshot.topics.length || (snapshot.dataMode !== "live" && snapshot.dataMode !== "partial")) {
    return { baseline, deltas: emptyDeltas };
  }

  const entries = new Map<string, SeenTopic>();
  for (const { id, velocityScore } of snapshot.topics) {
    const seen = baseline?.entries.get(id);
    let delta: TopicDelta | undefined;
    if (seen && velocityScore - seen.velocityScore >= warmingThreshold) {
      delta = { kind: "warming", increase: velocityScore - seen.velocityScore };
    } else if (!seen && baseline?.entries.size) {
      delta = { kind: "new" };
    }
    if (delta) deltas.set(id, delta);
    if (entries.size < entryLimit) entries.set(id, { velocityScore, seenAt: now, delta });
  }
  // Preserve recently absent topics after current ones, e.g. while one source is down.
  const history = [...(baseline?.entries ?? [])].sort(([, a], [, b]) => b.seenAt - a.seenAt);
  for (const [id, { velocityScore, seenAt }] of history) {
    if (entries.size === entryLimit) break;
    if (!entries.has(id)) entries.set(id, { velocityScore, seenAt });
  }
  return { baseline: { fetchedAt, entries }, deltas };
}
