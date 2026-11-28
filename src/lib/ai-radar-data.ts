import "server-only";

import { topicBriefInput, type AiBriefInput } from "./ai-content";
import { digestDetailTopic } from "./client/digest";
import { gapLabels, type IdeaTopic } from "./client/model";
import { summarizeTopic } from "./engine/summary";
import { radarRuntime } from "./radar-runtime";
import type { RadarSnapshot } from "./radar";

export async function readAiRadar(): Promise<RadarSnapshot | null> {
  const warm = radarRuntime.trendGapRadar?.peek()?.value;
  if (warm) return warm;
  // A separately deployed route can have its own instance.
  try {
    const { getRadar } = await import("./radar");
    return (await getRadar()).value;
  } catch {
    return null;
  }
}

export function findRadarDigest(snapshot: RadarSnapshot, date: string) {
  return snapshot.dailyDigest.date === date ? snapshot.dailyDigest : snapshot.dailyDigests.find(day => day.date === date);
}

export function resolveAiBriefInput(snapshot: RadarSnapshot, requested: AiBriefInput): AiBriefInput | null {
  function match(topic: IdeaTopic) {
    if (topic.id !== requested.id) return null;
    const input = topicBriefInput(topic);
    if (input.title === requested.title) return input;
    if ("archived" in topic) return null;
    // The client can open a shared topic with another platform's member as the primary item.
    const all = [topic.primaryItem, ...topic.relatedItems];
    const primary = topic.relatedItems.find(item =>
      topicBriefInput({ ...topic, primaryItem: item, title: item.title }).title === requested.title);
    if (!primary) return null;
    const items = [primary, ...all.filter(item => item !== primary)];
    return topicBriefInput(summarizeTopic(topic.id, items, Date.parse(snapshot.fetchedAt), undefined, Boolean(topic.resonance)));
  }

  const live = snapshot.topics.find(topic => topic.id === requested.id);
  const trusted = live && match(live);
  if (trusted) return trusted;
  for (const digest of [snapshot.dailyDigest, ...snapshot.dailyDigests.filter(day => day.date !== snapshot.dailyDigest.date)]) {
    if (digest.topTrend?.id === requested.id) {
      const found = match(digestDetailTopic(digest, digest.topTrend));
      if (found) return found;
    }
    for (const type of Object.keys(gapLabels) as (keyof typeof gapLabels)[]) {
      for (const entry of digest.topGaps[type]) {
        if (entry.id !== requested.id) continue;
        const found = match(digestDetailTopic(digest, entry, type));
        if (found) return found;
      }
    }
  }
  return null;
}
