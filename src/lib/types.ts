export type Region = "overseas" | "cn";
export type SourceId = "hackernews" | "reddit" | "producthunt" | "devto" | "v2ex" | "sspai";
export type GapType = "tutorial" | "alternative" | "pain_point" | "deep_dive";
export type TrendStatus = "surging" | "rising" | "steady" | "cooling";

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
  /** One-based position in the source RSS feed, before aggregation or filtering. */
  feedRank?: number;
  tags: string[];
}

export interface SourceHealth {
  source: SourceId;
  status: "ok" | "degraded" | "error";
  itemCount: number;
  latencyMs: number;
  error?: string;
}

export interface TopicCluster {
  id: string;
  title: string;
  primaryItem: SourceItem;
  relatedItems: SourceItem[];
  sourceIds: SourceId[];
  /** Platforms carrying the shared entity, grouped by independent event. */
  resonance?: { entity: string; sourceGroups: SourceId[][] };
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
