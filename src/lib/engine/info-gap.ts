import { sources } from "../../config/sources";
import type { SourceId } from "../types";

export type InfoGapDirection = "overseas-to-cn" | "cn-to-overseas";
export type InfoGapKind = InfoGapDirection | "cross-region" | "none";

interface TopicSignals {
  readonly sourceIds: readonly SourceId[];
  readonly velocityScore: number;
  readonly gapScore: number;
  readonly lowSignal?: boolean;
}

export function classifyInfoGap(topic: TopicSignals): InfoGapKind {
  if (topic.lowSignal) return "none";

  const platforms = new Set(topic.sourceIds);
  const regions = new Set(Array.from(platforms, id => sources[id].region));
  if (regions.size > 1) return "cross-region";

  const hasStrongSignal = topic.velocityScore >= 45 || topic.gapScore >= 55 || platforms.size >= 2;
  if (!hasStrongSignal) return "none";
  if (regions.has("overseas")) return "overseas-to-cn";
  return regions.has("cn") ? "cn-to-overseas" : "none";
}

function isDirection(kind: InfoGapKind): kind is InfoGapDirection {
  return kind === "overseas-to-cn" || kind === "cn-to-overseas";
}

export function isInfoGapTopic(topic: TopicSignals) {
  return isDirection(classifyInfoGap(topic));
}

export function pickInfoGapHighlights<T extends TopicSignals & { readonly id: string }>(
  topics: readonly T[], limit = 3, boost?: (topic: T) => number,
) {
  const size = Math.max(0, Math.min(3, Math.trunc(limit)));
  if (!size) return [];

  const highlights: Record<InfoGapDirection, { topic: T; kind: InfoGapDirection; score: number; platformCount: number }[]> = {
    "overseas-to-cn": [],
    "cn-to-overseas": [],
  };
  for (const topic of topics) {
    const kind = classifyInfoGap(topic);
    if (isDirection(kind)) {
      // Lead with momentum while still giving a strong writing angle substantial weight.
      // The optional boost is in 0–100 score units, while this score is out of 300.
      const score = 2 * topic.velocityScore + topic.gapScore + 3 * (boost?.(topic) ?? 0);
      highlights[kind].push({ topic, kind, score, platformCount: new Set(topic.sourceIds).size });
    }
  }
  const overseas = highlights["overseas-to-cn"];
  const domestic = highlights["cn-to-overseas"];
  for (const direction of [overseas, domestic]) {
    direction.sort((a, b) => b.score - a.score || b.platformCount - a.platformCount
      || b.topic.velocityScore - a.topic.velocityScore || a.topic.id.localeCompare(b.topic.id, "en"));
  }

  const overseasQuota = size === 3 ? 2 : 1;
  const overseasCount = Math.min(overseas.length, Math.max(overseasQuota, size - domestic.length));
  return [...overseas.slice(0, overseasCount), ...domestic.slice(0, size - overseasCount)]
    .map(({ topic, kind }) => ({ topic, kind }));
}
