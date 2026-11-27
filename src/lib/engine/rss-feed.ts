import { sources } from "../../config/sources";
import { CACHE_TTL_MS } from "../cache";
import { matchesSearchTerms, searchTerms } from "../client/literal-match";
import { discussionLabel, discussionUrl, gapLabels } from "../client/model";
import { isGoldenTopic } from "../client/opportunity";
import { contentOutline } from "../client/outline";
import { safeUrl } from "../client/validation";
import type { RadarSnapshot } from "../radar";
import { escapeMarkup, radarFeedGenerator } from "../rss-format";
import { cleanRssQuery, normalizeRssSources, rssSubscriptionPath, type RssFilters } from "../rss-subscription";
import type { SourceItem, TopicCluster } from "../types";
import { HIGH_GAP_SCORE } from "./gaps";

export type RssMode = NonNullable<RssFilters["mode"]>;

function linkedUrl(url: string) {
  const escaped = escapeMarkup(new URL(url).href);
  return `<a href="${escaped}">${escaped}</a>`;
}

function sourceLine(item: SourceItem) {
  const label = escapeMarkup(`${sources[item.source].name} · ${discussionLabel(item)}`);
  const links = [...new Set([item.url, discussionUrl(item)])].filter(safeUrl).map(linkedUrl);
  return [label, ...links].join(" · ");
}

function description(topic: TopicCluster) {
  // First encode untrusted text inside the HTML fragment. The caller then
  // escapes the entire fragment for the enclosing RSS description element.
  const sections: string[] = [];
  if (topic.primaryItem.description) sections.push(escapeMarkup(topic.primaryItem.description));
  if (topic.gapReason) sections.push("<strong>选题切入</strong><br/>" + escapeMarkup(topic.gapReason));
  const outline = contentOutline(topic);
  if (outline.length) {
    sections.push(["<strong>建议内容大纲</strong>",
      ...outline.map((step, index) => escapeMarkup(`${index + 1}. ${step}`))].join("<br/>"));
  }
  sections.push("<strong>原帖</strong><br/>" + sourceLine(topic.primaryItem));
  if (topic.relatedItems.length) {
    sections.push(["<strong>关联讨论</strong>", ...topic.relatedItems.map(sourceLine)].join("<br/>"));
  }
  return sections.join("<br/><br/>");
}

function renderItem(topic: TopicCluster, fetchedAt: number) {
  const title = `【流速 ${topic.velocityScore} · 缺口 ${topic.gapScore}】${topic.title}`;
  const publishedAt = Date.parse(topic.primaryItem.publishedAt ?? "");
  const categories = [topic.category];
  if (topic.gapType) categories.push(gapLabels[topic.gapType]);
  if (isGoldenTopic(topic)) categories.push("黄金选题");
  return [
    "<item>",
    `<title>${escapeMarkup(title)}</title>`,
    `<link>${escapeMarkup(new URL(topic.primaryItem.url).href)}</link>`,
    `<guid isPermaLink="false">trendgap:${escapeMarkup(topic.id)}</guid>`,
    `<pubDate>${new Date(Number.isFinite(publishedAt) ? publishedAt : fetchedAt).toUTCString()}</pubDate>`,
    ...categories.map(category => `<category>${escapeMarkup(category)}</category>`),
    `<description>${escapeMarkup(description(topic))}</description>`,
    "</item>",
  ].join("\n");
}

function matchesSubscription(topic: TopicCluster, { gap, region, sources }: RssFilters, terms: string[]) {
  if (gap && topic.gapType !== gap) return false;
  if (sources && !topic.sourceIds.some(id => sources.includes(id))) return false;
  if (region && topic.primaryItem.region !== region && !topic.relatedItems.some(item => item.region === region)) return false;
  if (!terms.length) return true;
  return matchesSearchTerms([topic.title, topic.gapReason, ...topic.keywords,
    topic.primaryItem.title, topic.primaryItem.description,
    ...topic.relatedItems.flatMap(item => [item.title, item.description])], terms);
}

export function renderRssFeed(snapshot: Pick<RadarSnapshot, "topics" | "fetchedAt">,
  siteUrl: string | URL, selection: RssMode | RssFilters = {}): string {
  const filters: RssFilters = typeof selection === "string" ? { mode: selection }
    : { ...selection, sources: normalizeRssSources(selection.sources) };
  const { mode = "gaps", gap, region } = filters;
  const q = cleanRssQuery(filters.q);
  const site = new URL("/", siteUrl);
  const self = new URL(rssSubscriptionPath(filters), site);
  const terms = searchTerms(q ?? "");
  const timestamp = Date.parse(snapshot.fetchedAt);
  const fetchedAt = Number.isFinite(timestamp) ? timestamp : 0;
  const topics = snapshot.topics.filter(topic => safeUrl(topic.primaryItem.url)
    && (mode === "all" || (topic.gapType !== null && topic.gapScore >= HIGH_GAP_SCORE) || isGoldenTopic(topic))
    && matchesSubscription(topic, filters, terms));
  topics.sort((a, b) => (mode === "gaps" ? b.gapScore - a.gapScore : 0)
    || b.velocityScore - a.velocityScore || b.heatIndex - a.heatIndex || a.id.localeCompare(b.id, "en"));
  const all = mode === "all";
  const title = ["TrendGap Radar", all ? "热点排行" : "选题订阅", gap && gapLabels[gap],
    region && (region === "cn" ? "中文社区" : "海外社区"),
    filters.sources?.map(id => sources[id].name).join("、"), q && `关键词「${q}」`].filter(Boolean).join(" · ");
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel>',
    `<title>${escapeMarkup(title)}</title>`,
    `<link>${escapeMarkup(site.href)}</link>`,
    `<atom:link href="${escapeMarkup(self.href)}" rel="self" type="application/rss+xml"/>`,
    `<description>${all ? "按流速排列的前 30 个跨社区热点。" : "跨社区讨论中的高分内容缺口与黄金选题。"}</description>`,
    "<language>zh-CN</language>",
    `<generator>${radarFeedGenerator}</generator>`,
    `<lastBuildDate>${new Date(fetchedAt).toUTCString()}</lastBuildDate>`,
    `<ttl>${CACHE_TTL_MS / 60000}</ttl>`,
    ...(all ? topics.slice(0, 30) : topics).map(topic => renderItem(topic, fetchedAt)),
    "</channel></rss>",
  ].join("\n");
}
