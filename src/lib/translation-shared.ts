import { isArchived, itemDescription, type IdeaTopic } from "./client/model";
import type { SourceItem } from "./types";

export interface TranslationItem {
  id: string;
  title?: string;
  summary?: string;
}

export interface Translation {
  titleZh?: string;
  summaryZh?: string;
}

export type TopicTranslationLookup = (topic: IdeaTopic) => Translation | undefined;
export type TranslationProviderName = "openai" | "deepseek" | "free" | "cache" | "none";
export const translationBatchLimit = 24;
export const translationBatchSize = 20;
export const translationTextLimits = { title: 300, summary: 400 } as const;
export const translationFields = [["title", "titleZh"], ["summary", "summaryZh"]] as const;

export function normalizeTranslationText(text: string) {
  return text.normalize("NFKC").trim().replace(/\s+/gu, " ");
}

export function needsZhTranslation(text: string): boolean {
  const prose = normalizeTranslationText(text).replace(/(?:https?:\/\/|www\.)\S+|\b[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]+\b|\b(?:[a-z0-9-]+\.)+(?:com|org|net|io|dev|ai|cn|app|edu|co|me|tech)\b(?:\/\S*)?/giu, "");
  const latin = prose.match(/\p{Script=Latin}/gu)?.length ?? 0;
  const han = prose.match(/\p{Script=Han}/gu)?.length ?? 0;
  const letters = prose.match(/\p{L}/gu)?.length ?? 0;
  return latin >= 6 && han <= 2 && latin >= 30 * han && latin >= 4 * (letters - latin);
}

export function limitTranslationText(text: string, field: keyof typeof translationTextLimits): string {
  const normalized = normalizeTranslationText(text);
  const encoder = new TextEncoder();
  if (normalized.length <= translationTextLimits[field] && encoder.encode(normalized).length <= 500) return normalized;
  let bytes = 0;
  let result = "";
  for (const char of normalized) {
    bytes += encoder.encode(char).length;
    if (bytes > 500 || result.length + char.length > translationTextLimits[field]) break;
    result += char;
  }
  const boundary = result.lastIndexOf(" ");
  return (boundary > result.length * 0.85 ? result.slice(0, boundary) : result).trimEnd();
}

export function sourceTranslationItem(item: SourceItem, id = item.id): TranslationItem {
  const title = limitTranslationText(item.title, "title");
  const summary = limitTranslationText(itemDescription(item), "summary");
  return { id, ...(needsZhTranslation(title) ? { title } : {}),
    ...(summary !== title && needsZhTranslation(summary) ? { summary } : {}) };
}

export function topicTranslationItem(topic: IdeaTopic): TranslationItem {
  if (!isArchived(topic)) return sourceTranslationItem({ ...topic.primaryItem, title: topic.title });
  const title = limitTranslationText(topic.title, "title");
  return { id: topic.id, ...(needsZhTranslation(title) ? { title } : {}) };
}

export function validZhTranslation(value: unknown): value is string {
  return typeof value === "string" && value.length <= 1600 && /\p{Script=Han}/u.test(value);
}
