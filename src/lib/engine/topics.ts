import { createHash } from 'node:crypto';
import type { SourceItem, TopicCluster } from '../types';
import { classifyGap } from './gaps';
import { categorizeKeywords, extractKeywords } from './keywords';
import { calculateVelocity } from './velocity';

function canonicalUrl(value: string): string {
  try {
    const url = new URL(value);
    if (!['https:', 'http:'].includes(url.protocol)) return '';
    for (const key of [...url.searchParams.keys()]) {
      if (/^(?:utm_.+|fbclid|gclid)$/iu.test(key)) url.searchParams.delete(key);
    }
    url.searchParams.sort();
    // A site's homepage is weak evidence: multiple stories may link there.
    if (url.pathname === '/' && !url.search) return '';
    return url.host.toLowerCase().replace(/^www\./u, '') + url.pathname.replace(/\/$/u, '') + url.search + (/^#\//u.test(url.hash) ? url.hash : '');
  } catch {
    return '';
  }
}

const broadTerms = new Set(['ai', 'app', 'api', 'model', 'llm', 'data', 'software', 'opensource', 'code', 'developer', 'architecture', 'deploy', 'local', 'system', 'performance', 'database']);

function prepare(item: SourceItem, now: number) {
  return {
    item,
    key: `${item.source}:${item.id}`,
    url: canonicalUrl(item.url),
    title: item.title.normalize('NFKC').toLowerCase().replace(/^(?:(?:show|ask|tell) hn\s*:)\s*/u, '').replace(/[\p{P}\s]+/gu, ' ').trim(),
    tokens: new Set(extractKeywords(item.title)),
    rank: calculateVelocity([item], now).velocityScore,
  };
}
type Entry = ReturnType<typeof prepare>;

function sameArticle(a: Entry, b: Entry) {
  return Boolean(a.url && a.url === b.url) || (a.title.length >= 8 && a.title === b.title);
}

function similarity(a: Entry, b: Entry, weights: Map<string, number>) {
  let shared = 0;
  let overlapWeight = 0;
  let specific = false;
  for (const token of a.tokens) {
    if (!b.tokens.has(token)) continue;
    shared += 1;
    specific ||= !broadTerms.has(token);
    overlapWeight += weights.get(token) ?? 1;
  }
  if (shared < 2 || !specific) return 0;
  const sum = (tokens: Set<string>) => [...tokens].reduce((total, token) => total + (weights.get(token) ?? 1), 0);
  const left = sum(a.tokens);
  const right = sum(b.tokens);
  const jaccard = overlapWeight / (left + right - overlapWeight);
  const containment = overlapWeight / Math.min(left, right);
  if (jaccard < 0.28 || containment < 0.54) return 0;
  return 0.65 * jaccard + 0.35 * containment;
}

export function clusterTopics(items: SourceItem[], now = Date.now()): TopicCluster[] {
  const entries = items.filter(item => item.title.trim()).map(item => prepare(item, now))
    .sort((a, b) => b.rank - a.rank || a.key.localeCompare(b.key, 'en'));
  const unique = new Map<string, Entry>();
  for (const entry of entries) if (!unique.has(entry.key)) unique.set(entry.key, entry);

  const frequency = new Map<string, number>();
  for (const entry of unique.values()) {
    for (const token of entry.tokens) frequency.set(token, 1 + (frequency.get(token) ?? 0));
  }
  const weights = new Map<string, number>();
  for (const [token, count] of frequency) {
    weights.set(token, (1 + Math.log((unique.size + 1) / (count + 1))) * (broadTerms.has(token) ? 0.6 : 1));
  }

  const groups: Entry[][] = [];
  for (const entry of unique.values()) {
    let best: Entry[] | undefined;
    let bestScore = 0.45;
    for (const group of groups) {
      // A direct repost can share any member's URL. For fuzzy matches only
      // use the representative, so small successive changes do not chain.
      const score = group.some(member => sameArticle(entry, member)) ? 1
        : similarity(entry, group[0], weights);
      if (score > bestScore) {
        best = group;
        bestScore = score;
      }
    }
    if (best) best.push(entry);
    else groups.push([entry]);
  }

  return groups.map(group => {
    const members = group.map(entry => entry.item);
    const [primaryItem, ...relatedItems] = members;
    const keywords = [...new Set(group.flatMap(entry => [...entry.tokens]))];
    const tagKeywords = members.flatMap(item => item.tags.flatMap(extractKeywords));
    const stableKey = group.map(entry => entry.key).sort()[0];
    return {
      id: createHash('sha256').update(stableKey).digest('hex').slice(0, 16),
      title: primaryItem.title,
      primaryItem,
      relatedItems,
      sourceIds: [...new Set(members.map(item => item.source))],
      category: categorizeKeywords([...keywords, ...tagKeywords]),
      keywords,
      ...calculateVelocity(members, now),
      ...classifyGap(members),
    };
  }).sort((a, b) => b.velocityScore - a.velocityScore || b.heatIndex - a.heatIndex || a.id.localeCompare(b.id));
}
