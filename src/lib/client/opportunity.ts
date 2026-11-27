import type { TopicCluster } from "../types";

export const opportunityThresholds = { velocity: 50, gap: 55 } as const;

export interface OpportunityPoint {
  x: number;
  y: number;
  topic: TopicCluster;
  golden: boolean;
}

function isScore(value: number) {
  return Number.isFinite(value) && value >= 0 && value <= 100;
}

export function isGoldenTopic(topic: Pick<TopicCluster, "velocityScore" | "gapScore">) {
  return isScore(topic.velocityScore) && isScore(topic.gapScore)
    && topic.velocityScore >= opportunityThresholds.velocity && topic.gapScore >= opportunityThresholds.gap;
}

export function opportunityPoints(topics: TopicCluster[]): OpportunityPoint[] {
  return topics.flatMap(topic => {
    const { velocityScore: x, gapScore: y } = topic;
    if (!isScore(x) || !isScore(y)) return [];
    return [{ x, y, topic, golden: isGoldenTopic(topic) }];
  });
}
