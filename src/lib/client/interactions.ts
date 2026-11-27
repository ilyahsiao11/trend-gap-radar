import { sources } from "@/config/sources";
import type { SourceItem } from "@/lib/types";

export const interactionCount = new Intl.NumberFormat("zh-CN");
const compactNumber = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 1 });

export function formatMagnitude(value: number, suffix = "") {
  if (value >= 100_000_000) return `${compactNumber.format(value / 100_000_000)} 亿${suffix}`;
  if (value >= 10_000) return `${compactNumber.format(value / 10_000)} 万${suffix}`;
  return interactionCount.format(value) + (suffix ? ` ${suffix}` : "");
}

export function topicInteractions(items: readonly SourceItem[]) {
  const points = items.reduce((sum, item) => sum + item.points, 0);
  const comments = items.reduce((sum, item) => sum + item.comments, 0);
  const reported = items.filter(item => !item.interactionsUnavailable).map(item => sources[item.source].interactions);
  // Each platform has its own heat scale. Prefer the primary item's value without summing scales.
  const firstHeat = items.find(item => (item.heatValue ?? 0) > 0);
  const heat = firstHeat?.heatValue ? { value: firstHeat.heatValue, source: firstHeat.source } : null;
  return {
    points: points > 0 || reported.some(metric => metric.points) ? points : null,
    comments: comments > 0 || reported.some(metric => metric.comments) ? comments : null,
    heat,
  };
}
