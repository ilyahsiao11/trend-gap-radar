import type { TopicCluster } from "../types";

export const watchwordKey = "trendgap.watchwords.v1";
export const watchwordLimit = 12;
export type WatchFilter = "any" | { word: string } | null;
type WordList = { words: string[]; error?: string };

function clean(value: string) {
  return value.normalize("NFKC").trim().replace(/\s+/gu, " ");
}

export function addWatchword(words: string[], raw: string): WordList {
  const word = clean(raw);
  if (!word) return { words, error: "请输入关注词。" };
  if (words.some(other => other.toLowerCase() === word.toLowerCase())) return { words, error: "该关注词已添加。" };
  if (words.length >= watchwordLimit) return { words, error: "最多可添加 12 个关注词。" };
  return { words: [...words, word] };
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

const latinOrDigit = /[a-z0-9]/u;

function containsTerm(text: string, term: string) {
  // Latin terms have word boundaries (NAS vs NASA); Chinese can adjoin either side.
  for (let i = text.indexOf(term); i !== -1; i = text.indexOf(term, i + 1)) {
    const insideStart = latinOrDigit.test(term[0]) && latinOrDigit.test(text.charAt(i - 1));
    const insideEnd = latinOrDigit.test(term[term.length - 1]) && latinOrDigit.test(text.charAt(i + term.length));
    if (!insideStart && !insideEnd) return true;
  }
  return false;
}

export function watchwordMatches(topics: TopicCluster[], words: string[]) {
  const matches = new Map(words.map(word => [word, new Set<string>()]));
  if (!words.length) return matches;
  const terms = words.map(word => ({ key: clean(word).toLowerCase(), ids: matches.get(word)! }));
  for (const topic of topics) {
    const fields = [topic.title, ...topic.keywords, ...[topic.primaryItem, ...topic.relatedItems].flatMap(
      item => [item.title, item.description, ...item.tags],
    )];
    // A phrase must occur in one field of one discussion.
    const text = fields.map(field => clean(field).toLowerCase()).join("\n");
    for (const { key, ids } of terms) {
      if (key && containsTerm(text, key)) ids.add(topic.id);
    }
  }
  return matches;
}

export function filterWatchedTopics(topics: TopicCluster[], selection: WatchFilter, matches: Map<string, Set<string>>) {
  if (!selection) return topics;
  const active = selection === "any" ? [...matches.values()] : [matches.get(selection.word)];
  return topics.filter(topic => active.some(ids => ids?.has(topic.id)));
}
