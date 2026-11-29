import { sources } from "../../config/sources";
import { formatMagnitude, topicInteractions } from "../client/interactions";
import { gapLabels, isArchived, type IdeaTopic } from "../client/model";
import type { LowSignalReason, SourceId } from "../types";
import { classifyInfoGap, type InfoGapKind } from "./info-gap";
import { classifyLowSignalItem, getLowSignalReason, lowSignalReasonLabels } from "./quality";

export type EditorialRating = "high" | "medium" | "watch";

export const editorialRatingLabels: Record<EditorialRating, string> = {
  high: "高优先",
  medium: "值得跟进",
  watch: "观察参考",
};

const dimensionLabels = {
  momentum: "传播流速",
  gap: "内容缺口",
  reach: "跨平台与信息差",
  quality: "信号质量",
} as const;

const dimensionLimits = { momentum: 30, gap: 35, reach: 20, quality: 15 } as const;
type DimensionKey = keyof typeof dimensionLabels;

export interface EditorialDimension {
  key: DimensionKey;
  label: string;
  score: number;
  max: number;
  reason: string;
}

export interface EditorialValue {
  score: number;
  rating: EditorialRating;
  dimensions: readonly EditorialDimension[];
  penalty: number;
  capped: boolean;
}

const highThreshold = 78;
const mediumThreshold = 58;
const lowSignalPenalty = 25;

// Specialist communities and publications offer a small, bounded source bonus.
const specialistSources = new Set<SourceId>([
  "hackernews", "devto", "lobsters", "huggingface", "arstechnica", "v2ex", "sspai", "juejin",
]);

const regionLabels: Record<Exclude<InfoGapKind, "none">, string> = {
  "overseas-to-cn": "海外→国内信息差",
  "cn-to-overseas": "国内→海外信息差",
  "cross-region": "海内外共振",
};

const gapActions = {
  tutorial: "可整理成操作步骤和实例",
  alternative: "可按同一条件对比方案",
  pain_point: "可核查问题与解决路径",
  deep_dive: "可拆解机制与证据",
} as const;

function normalizedScore(value: number) {
  return Number.isFinite(value) ? Math.max(0, Math.min(100, Math.round(value))) : 0;
}

function dimension(key: DimensionKey, score: number, reason: string): EditorialDimension {
  return { key, score, reason, label: dimensionLabels[key], max: dimensionLimits[key] };
}

export function editorialRating(score: number): EditorialRating {
  if (score >= highThreshold) return "high";
  return score >= mediumThreshold ? "medium" : "watch";
}

function momentumDimension(topic: IdeaTopic, velocity: number) {
  const base = Math.round(velocity * 0.25);
  if (isArchived(topic)) return dimension("momentum", base, `归档流速 ${velocity}/100，归档未收录互动量。`);

  const { points, comments } = topicInteractions([topic.primaryItem, ...topic.relatedItems]);
  const captured: string[] = [];
  if (points !== null) captured.push(`${formatMagnitude(points)} 赞`);
  if (comments !== null) captured.push(`${formatMagnitude(comments)} 评论`);
  const engagement = Math.max(0, points ?? 0) + 2 * Math.max(0, comments ?? 0);
  const bonus = Math.min(5, Math.round(5 * Math.log10(1 + engagement) / 3));
  const basis = captured.length ? `${captured.join("、")}，互动折算 +${bonus}。` : "信源未提供可比互动量。";
  return dimension("momentum", base + bonus, `流速 ${velocity}/100，${basis}`);
}

function gapDimension(topic: IdeaTopic, gap: number) {
  const base = Math.round(gap * 0.30);
  const type = topic.gapType;
  return type
    ? dimension("gap", base + 5, `缺口 ${gap}/100，${gapLabels[type]}方向加 5 分，${gapActions[type]}。`)
    : dimension("gap", base, `缺口 ${gap}/100，暂无明确缺口类型。`);
}

function reachDimension(topic: IdeaTopic, sourceCount: number, velocity: number, gap: number, lowSignal: boolean) {
  const platformBonus = Math.max(0, Math.min(8, (sourceCount - 1) * 4));
  const region = classifyInfoGap({ sourceIds: topic.sourceIds, velocityScore: velocity, gapScore: gap, lowSignal });
  const regionBonus = region === "cross-region" ? 8 : region === "none" ? 0 : 5;
  const semanticBonus = sourceCount >= 2 && !isArchived(topic) && topic.resonance?.kind === "semantic" ? 4 : 0;
  const basis = [`覆盖 ${sourceCount} 个平台${platformBonus ? ` +${platformBonus}` : ""}`];
  if (region !== "none") basis.push(`${regionLabels[region]} +${regionBonus}`);
  if (semanticBonus) basis.push(`语义共振 +${semanticBonus}`);
  return dimension("reach", platformBonus + regionBonus + semanticBonus, basis.join("，") + "。");
}

function qualityDimension(topic: IdeaTopic, lowSignal: boolean, reason: LowSignalReason | undefined) {
  if (lowSignal) {
    const finding = reason ? `命中「${lowSignalReasonLabels[reason]}」低质规则` : "历史记录标记为低质";
    return dimension("quality", 0, `${finding}，信号质量分归零，评级最高为「观察参考」。`);
  }
  const specialist = topic.sourceIds.find(source => specialistSources.has(source));
  const basis = isArchived(topic) ? "归档标题通过低质初筛" : "通过低质规则检查";
  return specialist
    ? dimension("quality", 15, `${basis}，专业信源 ${sources[specialist].name} 加 7 分。`)
    : dimension("quality", 8, `${basis}，获得基础质量分。`);
}

export function evaluateEditorialValue(topic: IdeaTopic): EditorialValue {
  const archived = isArchived(topic);
  const reason = archived ? classifyLowSignalItem({ title: topic.title, description: "", tags: [] }) : getLowSignalReason(topic);
  const lowSignal = reason !== undefined || (!archived && topic.lowSignal === true);
  const velocity = normalizedScore(topic.velocityScore);
  const gap = normalizedScore(topic.gapScore);
  const dimensions = [
    momentumDimension(topic, velocity), gapDimension(topic, gap),
    reachDimension(topic, new Set(topic.sourceIds).size, velocity, gap, lowSignal), qualityDimension(topic, lowSignal, reason),
  ];
  const penalty = lowSignal ? lowSignalPenalty : 0;
  const subtotal = dimensions.reduce((sum, value) => sum + value.score, 0) - penalty;
  const ceiling = lowSignal ? mediumThreshold - 1 : 100;
  const score = Math.max(0, Math.min(subtotal, ceiling));
  return { score, rating: editorialRating(score), dimensions, penalty, capped: subtotal > ceiling };
}
