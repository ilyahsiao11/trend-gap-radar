import type { TopicTranslationLookup } from "../translation-shared";
import type { TopicCluster } from "../types";
import { extractKeywords } from "../engine/keywords";
import { findLiteral, normalizeSearchText } from "./literal-match";
import { createWordList, wordListLimit } from "./word-list";

export const mutewordKey = "trendgap.mutewords.v1";
export const mutewordLimit = wordListLimit;
export const mutewordList = createWordList(mutewordKey, "屏蔽词");
export const { add: addMuteword, read: readMutewords, write: writeMutewords,
  clear: clearConfirmedMutewords, edit: editMutewords } = mutewordList;

// Suggestions compare complete labels as substrings. The feed still matches English word boundaries.
export function keywordMuteFilter(words: readonly string[]) {
  const muted = [...new Set(words.map(normalizeSearchText).filter(Boolean))];
  return (term: string) => {
    const normalized = normalizeSearchText(term);
    return !muted.some(word => normalized.includes(word));
  };
}

export function mutedTopicIds(topics: readonly TopicCluster[], words: readonly string[], lookupTranslation?: TopicTranslationLookup): ReadonlySet<string> {
  const hidden = new Set<string>();
  const terms = [...new Set(words.map(normalizeSearchText).filter(Boolean))];
  if (!terms.length) return hidden;
  for (const topic of topics) {
    const translated = lookupTranslation?.(topic);
    const fields = [topic.title, ...[topic.primaryItem, ...topic.relatedItems].flatMap(item => [item.title, item.description]),
      translated?.titleZh ?? "", translated?.summaryZh ?? ""];
    const text = fields.map(normalizeSearchText).join("\n");
    if (terms.some(term => findLiteral(text, term, true) >= 0)) {
      hidden.add(topic.id);
      continue;
    }
    // A drawer chip may use a canonical spelling such as postgres for PostgreSQL.
    const possibleAliases = terms.filter(term => topic.keywords.includes(term));
    if (possibleAliases.length && fields.some(field => extractKeywords(field).some(term => possibleAliases.includes(term)))) hidden.add(topic.id);
  }
  return hidden;
}
