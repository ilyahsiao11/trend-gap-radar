import { sources } from "@/config/sources";
import type { DigestEditorial, DigestTopic } from "../engine/reports";
import { lowSignalReasonLabels } from "../engine/quality";
import { httpUrl } from "../http-url";
import type { SourceId, TopicCluster } from "../types";
import { gapLabels, isArchived, type IdeaTopic } from "./model";

export function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function isSource(value: unknown): value is SourceId {
  return typeof value === "string" && Object.hasOwn(sources, value);
}

export function safeUrl(value: unknown): value is string {
  return httpUrl(value) !== undefined;
}

function stringList(value: unknown) {
  return Array.isArray(value) && value.every(item => typeof item === "string");
}

function validItem(item: unknown) {
  return record(item) && typeof item.id === "string" && isSource(item.source)
    && (item.region === "overseas" || item.region === "cn") && typeof item.title === "string"
    && typeof item.description === "string" && safeUrl(item.url)
    && (item.publishedAt === null || typeof item.publishedAt === "string")
    && (item.interactionsUnavailable === undefined || item.interactionsUnavailable === true)
    && (item.feedRank === undefined || (typeof item.feedRank === "number" && Number.isSafeInteger(item.feedRank) && item.feedRank >= 1))
    && (item.heatValue === undefined || (typeof item.heatValue === "number" && Number.isFinite(item.heatValue) && item.heatValue >= 0))
    && Number.isFinite(item.comments) && Number.isFinite(item.points) && stringList(item.tags);
}

export function validTopic(topic: unknown): topic is IdeaTopic {
  if (!record(topic) || typeof topic.id !== "string" || typeof topic.title !== "string"
    || !Array.isArray(topic.sourceIds) || !topic.sourceIds.length || !topic.sourceIds.every(isSource)
    || !Number.isFinite(topic.velocityScore) || !Number.isFinite(topic.heatIndex)
    || !Number.isFinite(topic.gapScore) || typeof topic.gapReason !== "string"
    || !(topic.gapType === null || (typeof topic.gapType === "string" && Object.hasOwn(gapLabels, topic.gapType)))) return false;

  if ("archived" in topic) return topic.archived === true && safeUrl(topic.url) && typeof topic.date === "string";
  if (topic.lowSignal !== undefined && topic.lowSignal !== true) return false;
  if (topic.lowSignalReason !== undefined && (topic.lowSignal !== true || typeof topic.lowSignalReason !== "string"
    || !Object.hasOwn(lowSignalReasonLabels, topic.lowSignalReason))) return false;
  const resonance = topic.resonance;
  if (resonance !== undefined && !(record(resonance) && typeof resonance.entity === "string"
    && Array.isArray(resonance.sourceGroups) && resonance.sourceGroups.every(group =>
      Array.isArray(group) && group.every(isSource))
    && (resonance.kind === "semantic" ? typeof resonance.semanticReason === "string" && Boolean(resonance.semanticReason.trim())
      && resonance.semanticReason.length <= 240 && resonance.entity.length <= 96 && Boolean(resonance.entity.trim())
      : resonance.kind === undefined && resonance.semanticReason === undefined))) return false;
  return validItem(topic.primaryItem) && Array.isArray(topic.relatedItems) && topic.relatedItems.every(validItem)
    && Array.isArray(topic.sparkline) && topic.sparkline.every(Number.isFinite)
    && typeof topic.trendStatus === "string" && ["surging", "rising", "steady", "cooling"].includes(topic.trendStatus)
    && stringList(topic.keywords) && typeof topic.category === "string";
}

export function validCluster(value: unknown): value is TopicCluster {
  return validTopic(value) && !isArchived(value);
}

export function validDigestTopic(value: unknown): value is DigestTopic {
  return record(value) && typeof value.id === "string" && typeof value.title === "string" && safeUrl(value.url)
    && Array.isArray(value.sourceIds) && value.sourceIds.length > 0 && value.sourceIds.every(isSource)
    && Number.isFinite(value.velocityScore) && Number.isFinite(value.heatIndex)
    && Number.isFinite(value.gapScore) && typeof value.gapReason === "string"
    && (value.snapshot === undefined || (record(value.snapshot) && Number.isFinite(value.snapshot.observedAt)
      && validCluster(value.snapshot.topic)));
}

export function validDigestEditorial(value: unknown): value is DigestEditorial {
  const count = (value: unknown) => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
  return record(value) && record(value.infoGapCounts)
    && count(value.infoGapCounts["overseas-to-cn"]) && count(value.infoGapCounts["cn-to-overseas"])
    && Array.isArray(value.infoGapHighlights) && value.infoGapHighlights.length <= 3
    && value.infoGapHighlights.every(entry => record(entry) && (entry.direction === "overseas-to-cn" || entry.direction === "cn-to-overseas")
      && validDigestTopic(entry.topic))
    && record(value.semanticResonance) && count(value.semanticResonance.count)
    && Array.isArray(value.semanticResonance.topics) && value.semanticResonance.topics.length <= 3
    && value.semanticResonance.topics.every(validDigestTopic);
}
