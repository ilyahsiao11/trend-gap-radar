import { digestMarkdown, type DailyDigest } from "../engine/reports";
import type { GapType } from "../types";
export { digestOverview } from "../engine/reports";

export function digestExport(report: DailyDigest, selected: GapType | null) {
  return {
    filename: `trendgap-digest-${report.date}.md`,
    markdown: digestMarkdown(report.date, report.topTrend, report.topGaps, selected ? [selected] : undefined),
  };
}
