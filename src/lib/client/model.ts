import { sources } from "../../config/sources";
import { httpUrl } from "../http-url";
import { stripRssFooter } from "../rss-summary";
import type { GapType, SourceId, SourceItem, TopicCluster, TrendStatus } from "../types";

export interface ArchivedTopic {
  archived: true;
  id: string;
  title: string;
  sourceIds: SourceId[];
  velocityScore: number;
  heatIndex: number;
  gapScore: number;
  gapReason: string;
  gapType: GapType | null;
  url: string;
  date: string;
}

export type IdeaTopic = TopicCluster | ArchivedTopic;
export const isArchived = (topic: IdeaTopic): topic is ArchivedTopic => "archived" in topic;

// Saved topics and older snapshots may still contain feed navigation links.
export function itemDescription(item: SourceItem) {
  return sources[item.source].type === "rss" ? stripRssFooter(item.description) : item.description;
}

// Product Hunt often supplies only a product name as its headline.
export function discussionLabel(item: SourceItem) {
  if (item.source !== "producthunt") return item.title;
  const tagline = itemDescription(item).trim();
  if (!tagline || tagline === item.title) return item.title;
  return item.title + " · " + (tagline.length > 120 ? tagline.slice(0, 119).trimEnd() + "…" : tagline);
}

export function discussionUrl(item: SourceItem) {
  const hnId = item.source === "hackernews" && item.id.match(/^(?:hackernews:)?(\d+)$/u)?.[1];
  return hnId ? "https://news.ycombinator.com/item?id=" + hnId : item.url;
}

export function originalPostUrl(topic: IdeaTopic) {
  return httpUrl(isArchived(topic) ? topic.url : discussionUrl(topic.primaryItem));
}

export const gapLabels: Record<GapType, string> = {
  tutorial: "求教程", alternative: "求平替对比", pain_point: "痛点吐槽", deep_dive: "深度科普",
};
export const categoryLabels: Record<string, string> = {
  ai: "人工智能", development: "开发技术", business: "商业创业", productivity: "效率工具",
  technology: "科技", science: "科学", general: "综合",
};
export const trendLabels: Record<TrendStatus, string> = {
  surging: "飙升", rising: "上升", steady: "平稳", cooling: "回落",
};
