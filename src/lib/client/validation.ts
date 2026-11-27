import { sources } from "@/config/sources";
import type { SourceId } from "../types";
import { gapLabels, type IdeaTopic } from "./model";

export function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function isSource(value: unknown): value is SourceId {
  return typeof value === "string" && Object.hasOwn(sources, value);
}

export function safeUrl(value: unknown) {
  if (typeof value !== "string") return false;
  try {
    return ["http:", "https:"].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

function stringList(value: unknown) {
  return Array.isArray(value) && value.every(item => typeof item === "string");
}

function validItem(item: unknown) {
  return record(item) && typeof item.id === "string" && isSource(item.source)
    && (item.region === "overseas" || item.region === "cn") && typeof item.title === "string"
    && typeof item.description === "string" && safeUrl(item.url)
    && (item.publishedAt === null || typeof item.publishedAt === "string")
    && (item.feedRank === undefined || (typeof item.feedRank === "number" && Number.isSafeInteger(item.feedRank) && item.feedRank >= 1))
    && Number.isFinite(item.comments) && Number.isFinite(item.points) && stringList(item.tags);
}

export function validTopic(topic: unknown): topic is IdeaTopic {
  if (!record(topic) || typeof topic.id !== "string" || typeof topic.title !== "string"
    || !Array.isArray(topic.sourceIds) || !topic.sourceIds.length || !topic.sourceIds.every(isSource)
    || !Number.isFinite(topic.velocityScore) || !Number.isFinite(topic.heatIndex)
    || !Number.isFinite(topic.gapScore) || typeof topic.gapReason !== "string"
    || !(topic.gapType === null || (typeof topic.gapType === "string" && Object.hasOwn(gapLabels, topic.gapType)))) return false;

  if ("archived" in topic) return topic.archived === true && safeUrl(topic.url) && typeof topic.date === "string";
  const resonance = topic.resonance;
  if (resonance !== undefined && !(record(resonance) && typeof resonance.entity === "string"
    && Array.isArray(resonance.sourceGroups) && resonance.sourceGroups.every(group =>
      Array.isArray(group) && group.every(isSource)))) return false;
  return validItem(topic.primaryItem) && Array.isArray(topic.relatedItems) && topic.relatedItems.every(validItem)
    && Array.isArray(topic.sparkline) && topic.sparkline.every(Number.isFinite)
    && typeof topic.trendStatus === "string" && ["surging", "rising", "steady", "cooling"].includes(topic.trendStatus)
    && stringList(topic.keywords) && typeof topic.category === "string";
}
