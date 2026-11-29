import type { SurgingKeyword } from "../engine/reports";
import { isReportableKeyword } from "../engine/keywords";
import type { TopicTranslationLookup } from "../translation-shared";
import type { TopicCluster } from "../types";
import { findLiteral } from "./literal-match";
import { keywordMuteFilter } from "./mutewords";
import { createWordList, normalizeWord, wordListLimit } from "./word-list";

export const watchwordKey = "trendgap.watchwords.v1";
export const watchwordLimit = wordListLimit;
export type WatchFilter = "any" | { word: string } | null;
export const normalizeWatchword = normalizeWord;
export const watchwordList = createWordList(watchwordKey, "关注词");
export const { add: addWatchword, read: readWatchwords, write: writeWatchwords,
  clear: clearConfirmedWatchwords, edit: editWatchwords } = watchwordList;

export function recommendWatchwords(keywords: readonly SurgingKeyword[], mutedWords: readonly string[] = []): string[] {
  const allowed = keywordMuteFilter(mutedWords);
  const ranked = keywords.filter(word => new Set(word.sourceIds).size >= 2 && isReportableKeyword(word.term) && allowed(word.term))
    .sort((a, b) => b.averageVelocity - a.averageVelocity);
  let words: string[] = [];
  for (const { term } of ranked) {
    words = addWatchword(words, term).words;
    if (words.length === 4) break;
  }
  return words.length ? words : ["Claude", "Agent", "独立开发", "效率工具"].filter(allowed);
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
