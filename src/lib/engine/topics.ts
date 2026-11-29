import { createHash } from 'node:crypto';
import { itemDescription } from '../client/model';
import type { SourceId, SourceItem, TopicCluster } from '../types';
import { isSubstantiveExcerpt } from './excerpt';
import { broadTerms, isDistinctiveNewsTerm, resonanceLabel, resonanceSignals } from './resonance';
import { summarizeTopic } from './summary';
import { conflictingTitleActions, conflictingTitleModels, prepareTitle, titleSimilarity } from './title-match';
import { extractKeywords } from './keywords';
import { calculateVelocity } from './velocity';

function canonicalUrl(value: string): string {
  try {
    const url = new URL(value);
    if (!['https:', 'http:'].includes(url.protocol)) return '';
    for (const key of [...url.searchParams.keys()]) {
      if (/^(?:utm_.+|fbclid|gclid)$/iu.test(key)) url.searchParams.delete(key);
    }
    url.searchParams.sort();
    const route = /^#\//u.test(url.hash) ? url.hash : '';
    if (url.pathname === '/' && !url.search && !route) return '';
    return url.host.toLowerCase().replace(/^www\./u, '') + url.pathname.replace(/\/$/u, '') + url.search + route;
  } catch {
    return '';
  }
}

function prepare(item: SourceItem, now: number) {
  const url = canonicalUrl(item.url);
  const signals = resonanceSignals(item);
  const evidence = new Set<string>();
  for (const anchor of signals.anchors) {
    if (signals.fine.has(anchor)) evidence.add(anchor);
    const terms = signals.newsAnchors.has(anchor) ? signals.newsContext : signals.context;
    for (const word of terms) evidence.add(anchor + ':' + word);
  }
  return {
    item, key: item.source + ':' + item.id, url, domain: url.split(/[/?#]/u)[0], evidence, signals,
    title: prepareTitle(item.title),
    tokens: new Set(extractKeywords(item.title)),
    versions: new Set(Array.from(item.title.normalize('NFKC').matchAll(/\bv?(\d+\.\d+(?:\.\d+)*)\b/giu), match => match[1])),
    substantiveExcerpt: isSubstantiveExcerpt(itemDescription(item), item.title),
    rank: calculateVelocity([item], now).velocityScore,
    engagement: item.points + 2 * item.comments,
  };
}
type Entry = ReturnType<typeof prepare>;

function sameArticle(a: Entry, b: Entry) {
  return Boolean(a.url && a.url === b.url) || (!a.title.isShort && a.title.normalized === b.title.normalized
    && [...a.tokens].some(token => !broadTerms.has(token)));
}

function canGroup(left: readonly Entry[], right: readonly Entry[]) {
  // Check all members so a repost without a model cannot bridge conflicting versions.
  return left.every(a => right.every(b => !conflictingTitleModels(a.title, b.title)
    && ((a.url && a.url === b.url) || !conflictingTitleActions(a.title, b.title))
    && (!a.signals.models.size || !b.signals.models.size || intersection(a.signals.models, b.signals.models).size > 0)));
}

function headlineSimilarity(a: Entry, b: Entry, weights: Map<string, number>) {
  if (a.title.isShort || b.title.isShort) return 0;
  if (a.versions.size && b.versions.size && !intersection(a.versions, b.versions).size) return 0;
  if (a.signals.facet !== b.signals.facet && intersection(a.signals.newsAnchors, b.signals.newsAnchors).size) return 0;
  const sameSource = a.item.source === b.item.source;
  const near = titleSimilarity(a.title, b.title, sameSource);
  if (near || sameSource) return near;
  const shared = [...a.tokens].filter(token => b.tokens.has(token));
  if (shared.length < 2 || !shared.some(token => !broadTerms.has(token))) return 0;
  // Removing boilerplate can reduce unrelated headlines to the same product
  // name ("Claude Code guide", "Claude Code alternatives"). Such an overlap
  // belongs to the cross-platform pass.
  if (intersection(a.signals.anchors, b.signals.anchors).size) {
    const context = intersection(a.signals.context, b.signals.context);
    if (!context.size) return 0;
    if (intersection(a.signals.newsAnchors, b.signals.newsAnchors).size
      && !intersection(a.signals.newsContext, b.signals.newsContext).size
      && [...context].filter(isDistinctiveNewsTerm).length < 2) return 0;
  }
  const sum = (tokens: Iterable<string>) => [...tokens].reduce((n, token) => n + (weights.get(token) ?? 1), 0);
  const common = sum(shared);
  const left = sum(a.tokens), right = sum(b.tokens);
  const jaccard = common / (left + right - common);
  const sameDomain = a.domain && a.domain === b.domain;
  return jaccard >= 0.66 || (sameDomain && jaccard >= 0.52 && common / Math.min(left, right) >= 0.8)
    ? jaccard : 0;
}

function findEvents(entries: Entry[]) {
  const direct: Entry[][] = [];
  for (const entry of entries) {
    const matches = direct.filter(group => group.some(other => sameArticle(entry, other)) && canGroup([entry], group));
    if (!matches.length) { direct.push([entry]); continue; }
    matches[0].push(entry);
    // A repost's headline and URL can connect two previously separate copies.
    for (const group of matches.slice(1)) {
      if (!canGroup(matches[0], group)) continue;
      matches[0].push(...group);
      direct.splice(direct.indexOf(group), 1);
    }
  }
  const frequency = new Map<string, number>();
  for (const entry of entries) {
    for (const token of entry.tokens) frequency.set(token, 1 + (frequency.get(token) ?? 0));
  }
  const weights = new Map<string, number>();
  for (const [token, count] of frequency) {
    weights.set(token, (1 + Math.log((entries.length + 1) / (count + 1))) * (broadTerms.has(token) ? 0.6 : 1));
  }

  const events: Entry[][] = [];
  for (const copies of direct) {
    let best: Entry[] | undefined;
    let bestScore = 0;
    for (const event of events) {
      // Fuzzy reposts must match the representative rather than extend a chain.
      const score = Math.max(...copies.map(copy => headlineSimilarity(copy, event[0], weights)));
      if (score > bestScore && canGroup(copies, event)) { bestScore = score; best = event; }
    }
    if (best) best.push(...copies);
    else events.push(copies);
  }
  return events;
}

function intersection<T>(left: Set<T>, right: Set<T>) {
  return new Set([...left].filter(value => right.has(value)));
}

// The key includes the independent context word except for narrowly named products.
// Keep the intersection across the entire group so a multi-product post cannot
// act as a bridge between unrelated communities.
function bestAnchor(keys: Set<string>) {
  const scores = new Map<string, number>();
  for (const key of keys) {
    const [entity, context] = key.split(':');
    scores.set(entity, (scores.get(entity) ?? 0) + (context ? 3 : 2));
  }
  return [...scores].sort(([a, x], [b, y]) => y - x
    || Number(b === 'claude-code') - Number(a === 'claude-code') || a.localeCompare(b, 'en'))[0];
}

function groupResonance(events: Entry[][]) {
  const groups = events.map((entries, index) => ({
    indices: [index],
    members: entries,
    evidence: new Set(entries.flatMap(entry => [...entry.evidence])),
    sources: new Set(entries.map(entry => entry.item.source)),
  }));
  const edges: { left: number; right: number; score: number }[] = [];
  for (let left = 0; left < events.length; left++) {
    for (let right = left + 1; right < events.length; right++) {
      const a = groups[left], b = groups[right];
      if (intersection(a.sources, b.sources).size || !a.evidence.size || !b.evidence.size) continue;
      const match = bestAnchor(intersection(a.evidence, b.evidence));
      if (match) edges.push({ left, right, score: match[1] });
    }
  }
  // Match the strongest common angle first, independent of fetch completion order.
  edges.sort((a, b) => b.score - a.score || a.left - b.left || a.right - b.right);
  for (const edge of edges) {
    const a = groups[edge.left], b = groups[edge.right];
    if (a === b || intersection(a.sources, b.sources).size) continue;
    const common = intersection(a.evidence, b.evidence);
    if (!common.size || !canGroup(a.members, b.members)) continue;
    a.evidence = common;
    a.members = [...a.members, ...b.members];
    for (const source of b.sources) a.sources.add(source);
    for (const index of b.indices) { groups[index] = a; a.indices.push(index); }
  }
  return [...new Set(groups)];
}

function byRank(a: Entry, b: Entry) {
  return b.rank - a.rank || b.engagement - a.engagement || a.key.localeCompare(b.key, 'en');
}

// Additional copies stay in the feed as their own panels. Every original ID
// is still counted by heatmaps, keyword reports and source-filter projections.
function takePanel(remaining: Entry[]) {
  const [primary] = remaining.splice(0, 1);
  const members = [primary];
  const sources = new Set<SourceId>([primary.item.source]);
  while (members.length < 6 && remaining.length) {
    // Keep an excerpt available when using the last slot with equal platform coverage.
    const preferExcerpt = members.length === 5 && !members.some(member => member.substantiveExcerpt);
    let best = 0;
    for (let i = 1; i < remaining.length; i++) {
      const a = remaining[i], b = remaining[best];
      const fresh = Number(!sources.has(a.item.source)) - Number(!sources.has(b.item.source));
      const excerpt = preferExcerpt ? Number(a.substantiveExcerpt) - Number(b.substantiveExcerpt) : 0;
      if ((fresh || excerpt || a.engagement - b.engagement) > 0) best = i;
    }
    const [entry] = remaining.splice(best, 1);
    members.push(entry);
    sources.add(entry.item.source);
  }
  return members;
}

function chooseHeadline(panel: Entry[], event: Entry[]) {
  const [lead] = panel;
  const leadLength = lead.title.normalized.length;
  const headlineScore = (entry: Entry) => Math.min(entry.title.normalized.length, Math.ceil(leadLength * 1.4))
    - (entry.title.removedPrefix ? 12 : 0);
  let best = lead;
  for (const candidate of panel.slice(1)) {
    // A cleaner headline can represent the same event, even with less engagement.
    if (!event.includes(candidate) || candidate.title.isShort) continue;
    const similar = candidate.title.normalized === lead.title.normalized
      || titleSimilarity(lead.title, candidate.title, lead.item.source === candidate.item.source) > 0;
    if (similar && headlineScore(candidate) > headlineScore(best)) best = candidate;
  }
  return best === lead ? panel : [best, ...panel.filter(entry => entry !== best)];
}

export function clusterTopics(items: SourceItem[], now = Date.now()): TopicCluster[] {
  const entries = items.filter(item => item.title.trim()).map(item => prepare(item, now)).sort(byRank);
  const unique = new Map<string, Entry>();
  for (const entry of entries) if (!unique.has(entry.key)) unique.set(entry.key, entry);
  const events = findEvents([...unique.values()]);
  const topics: TopicCluster[] = [];
  for (const group of groupResonance(events)) {
    const membersByEvent = group.indices.map(index => events[index]);
    const remaining = [...group.members].sort(byRank);
    const entity = group.indices.length > 1 ? bestAnchor(group.evidence)?.[0] : undefined;
    while (remaining.length) {
      const copies = takePanel(remaining);
      const event = membersByEvent.find(members => members.includes(copies[0]))!;
      const panel = chooseHeadline(copies, event);
      const id = createHash('sha256').update(panel.map(entry => entry.key).sort()[0]).digest('hex').slice(0, 16);
      const keywords = [...new Set(panel.flatMap(entry => [...entry.tokens]))];
      const represented = membersByEvent.filter(event => event.some(entry => panel.includes(entry)));
      const topic = summarizeTopic(id, panel.map(entry => entry.item), now, keywords, represented.length > 1);
      if (entity) {
        const evidence = [...group.evidence].filter(key => key === entity || key.startsWith(entity + ':'));
        const sourceGroups = represented.map(event => [...new Set(event
          .filter(entry => panel.includes(entry) && evidence.some(key => entry.evidence.has(key)))
          .map(entry => entry.item.source))]).filter(sources => sources.length);
        if (sourceGroups.length >= 2) topic.resonance = { entity: resonanceLabel(entity), sourceGroups };
      }
      topics.push(topic);
    }
  }
  return topics.sort((a, b) => b.velocityScore - a.velocityScore || b.heatIndex - a.heatIndex || a.id.localeCompare(b.id));
}
