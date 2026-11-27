import type { GapType, SourceId, TopicCluster, TrendStatus } from "../types";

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

export const gapLabels: Record<GapType, string> = {
  tutorial: "求教程", alternative: "求平替对比", pain_point: "痛点吐槽", deep_dive: "深度科普",
};
export const trendLabels: Record<TrendStatus, string> = {
  surging: "飙升", rising: "上升", steady: "平稳", cooling: "回落",
};
