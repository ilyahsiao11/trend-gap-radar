import type { SurgingKeyword } from "../engine/reports";
import { extractKeywords } from "../engine/keywords";
import type { TopicTranslationLookup } from "../translation-shared";
import type { TopicCluster } from "../types";
import { findLiteral } from "./literal-match";

export const watchwordKey = "trendgap.watchwords.v1";
export const watchwordLimit = 12;
export type WatchFilter = "any" | { word: string } | null;
type WordList = { words: string[]; error?: string };
type WatchwordStorage = Pick<Storage, "getItem" | "setItem">;

export function normalizeWatchword(value: string) {
  return value.normalize("NFKC").trim().replace(/\s+/gu, " ");
}

export function addWatchword(words: string[], raw: string): WordList {
  const word = normalizeWatchword(raw);
  if (!word) return { words, error: "请输入关注词。" };
  if (words.some(other => normalizeWatchword(other).toLowerCase() === word.toLowerCase())) return { words, error: "该关注词已添加。" };
  if (words.length >= watchwordLimit) return { words, error: "最多可添加 12 个关注词。" };
  return { words: [...words, word] };
}

export function recommendWatchwords(keywords: readonly SurgingKeyword[]): string[] {
  const ranked = keywords.filter(word => new Set(word.sourceIds).size >= 2 && extractKeywords(word.term).length > 0)
    .sort((a, b) => b.averageVelocity - a.averageVelocity);
  let words: string[] = [];
  for (const { term } of ranked) {
    words = addWatchword(words, term).words;
    if (words.length === 4) break;
  }
  return words.length ? words : ["Claude", "Agent", "独立开发", "效率工具"];
}

export function readWatchwords(storage: Pick<Storage, "getItem">) {
  const raw = storage.getItem(watchwordKey);
  if (!raw) return [];
  let data: unknown;
  try { data = JSON.parse(raw); } catch { return []; }
  if (!Array.isArray(data)) return [];
  let words: string[] = [];
  for (const item of data) {
    if (typeof item === "string") words = addWatchword(words, item).words;
    if (words.length === watchwordLimit) break;
  }
  return words;
}

export function writeWatchwords(storage: Pick<Storage, "setItem">, words: string[]) {
  storage.setItem(watchwordKey, JSON.stringify(words));
}

export function clearConfirmedWatchwords(confirmed: readonly string[], storage?: WatchwordStorage) {
  let remaining: string[] = [];
  try {
    storage ??= window.localStorage;
    // A different tab may add a word before its storage event reaches this page.
    remaining = readWatchwords(storage).filter(word => !confirmed.includes(word));
    writeWatchwords(storage, remaining);
    return { words: remaining, sessionOnly: false };
  } catch {
    return { words: remaining, sessionOnly: true };
  }
}

// Recheck the saved list at click time: another tab may have added the word or filled the last slot.
export function editWatchwords(current: string[], word: string, action: "add" | "remove", sessionOnly: boolean,
  storage?: WatchwordStorage): WordList & { sessionOnly: boolean } {
  let previous = current;
  try {
    storage ??= window.localStorage;
    if (!sessionOnly) previous = readWatchwords(storage);
  } catch { sessionOnly = true; }
  const result = action === "add" ? addWatchword(previous, word) : { words: previous.filter(value => value !== word) };
  if (!result.error && storage) {
    try {
      writeWatchwords(storage, result.words);
      sessionOnly = false;
    } catch { sessionOnly = true; }
  }
  return { ...result, sessionOnly };
}

export function watchwordMatches(topics: TopicCluster[], words: string[], lookupTranslation?: TopicTranslationLookup) {
  const matches = new Map(words.map(word => [word, new Set<string>()]));
  if (!words.length) return matches;
  const terms = words.map(word => ({ key: normalizeWatchword(word).toLowerCase(), ids: matches.get(word)! }));
  for (const topic of topics) {
    const translation = lookupTranslation?.(topic);
    const fields = [topic.title, ...topic.keywords, ...[topic.primaryItem, ...topic.relatedItems].flatMap(
      item => [item.title, item.description, ...item.tags],
    ), translation?.titleZh ?? "", translation?.summaryZh ?? ""];
    // A phrase must occur in one field of one discussion.
    const text = fields.map(field => normalizeWatchword(field).toLowerCase()).join("\n");
    for (const { key, ids } of terms) {
      if (findLiteral(text, key, true) >= 0) ids.add(topic.id);
    }
  }
  return matches;
}

export function filterWatchedTopics(topics: TopicCluster[], selection: WatchFilter, matches: Map<string, Set<string>>) {
  if (!selection) return topics;
  const active = selection === "any" ? [...matches.values()] : [matches.get(selection.word)];
  return topics.filter(topic => active.some(ids => ids?.has(topic.id)));
}
