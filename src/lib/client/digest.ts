import { digestMarkdown, type DailyDigest, type DigestTopic } from "../engine/reports";
import type { GapType } from "../types";
import type { SavedStatuses } from "./library";
export { digestOverview } from "../engine/reports";

export function countSavedDigestTopics(group: readonly DigestTopic[], savedStatuses: SavedStatuses) {
  const savedIds = new Set<string>();
  for (const { id } of group) {
    if (savedStatuses.has(id)) savedIds.add(id);
  }
  return savedIds.size;
}

export function digestExport(report: DailyDigest, selected: GapType | null) {
  return {
    filename: `trendgap-digest-${report.date}.md`,
    markdown: digestMarkdown(report.date, report.topTrend, report.topGaps, selected ? [selected] : undefined),
  };
}
