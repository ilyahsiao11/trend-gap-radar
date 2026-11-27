import { digestMarkdown, type DailyDigest } from "../engine/reports";
import type { GapType } from "../types";
import { isGoldenTopic } from "./opportunity";

export function digestOverview(report: DailyDigest) {
  const picks = Object.values(report.topGaps).flat();
  const entries = report.topTrend ? [report.topTrend, ...picks] : picks;
  return {
    gaps: new Set(picks.map(entry => entry.id)).size,
    golden: new Set(entries.filter(isGoldenTopic).map(entry => entry.id)).size,
    platforms: new Set(entries.flatMap(entry => entry.sourceIds)).size,
  };
}

export function digestExport(report: DailyDigest, selected: GapType | null) {
  return {
    filename: `trendgap-digest-${report.date}.md`,
    markdown: selected ? digestMarkdown(report.date, report.topTrend, report.topGaps, [selected]) : report.markdown,
  };
}
