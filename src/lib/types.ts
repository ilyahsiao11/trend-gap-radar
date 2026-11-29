export type Region = "overseas" | "cn";
export type SourceId = "hackernews" | "reddit" | "producthunt" | "devto" | "v2ex" | "sspai"
  | "douyin" | "zhihu" | "bilibili" | "juejin" | "baidu" | "ithome"
  | "lobsters" | "huggingface" | "arstechnica" | "techcrunch";
export type GapType = "tutorial" | "alternative" | "pain_point" | "deep_dive";
export type TrendStatus = "surging" | "rising" | "steady" | "cooling";
export type LowSignalReason = "gossip" | "giveaway" | "clickbait" | "promo" | "fluff";

export interface SourceItem {
  id: string;
  source: SourceId;
  region: Region;
  title: string;
  url: string;
  description: string;
  publishedAt: string | null;
  points: number;
  comments: number;
  /** A fallback feed omitted both counts that this source's API normally supplies. */
  interactionsUnavailable?: true;
  /** Native popularity index (not votes or replies), when published by the platform. */
  heatValue?: number;
  /** One-based position in the upstream feed or ranking, before aggregation or filtering. */
  feedRank?: number;
  tags: string[];
}

export interface SourceHealth {
  source: SourceId;
  status: "ok" | "degraded" | "error";
  itemCount: number;
  latencyMs: number;
  cachedAt?: string;
  error?: string;
}

export interface TopicCluster {
  id: string;
  title: string;
  primaryItem: SourceItem;
  relatedItems: SourceItem[];
  sourceIds: SourceId[];
  /** Platforms carrying the shared entity, grouped by independent event. */
  resonance?: { entity: string; sourceGroups: SourceId[][]; kind?: "semantic"; semanticReason?: string };
  lowSignal?: true;
  lowSignalReason?: LowSignalReason;
  category: string;
  keywords: string[];
  velocityScore: number;
  heatIndex: number;
  trendStatus: TrendStatus;
  sparkline: number[];
  gapType: GapType | null;
  gapScore: number;
  gapReason: string;
}
