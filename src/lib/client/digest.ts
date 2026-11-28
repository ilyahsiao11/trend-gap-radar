import { sources } from "../../config/sources";
import { digestMarkdown, rankGaps, type DailyDigest, type DigestTopic } from "../engine/reports";
import type { GapType } from "../types";
import { gapTypes } from "./gap-distribution";
import { aiMarkdownLine } from "./ai-writing";
import { gapLabels, type IdeaTopic } from "./model";
export { digestOverview } from "../engine/reports";

export function countSavedDigestTopics(group: readonly DigestTopic[], saved: Pick<ReadonlySet<string>, "has">) {
  const savedIds = new Set<string>();
  for (const { id } of group) {
    if (saved.has(id)) savedIds.add(id);
  }
  return savedIds.size;
}

export function digestGroupAction(visible: readonly GapType[], collapsed: readonly GapType[]) {
  if (visible.length < 2) return null;
  const outside = collapsed.filter(type => !visible.includes(type));
  return visible.some(type => !collapsed.includes(type))
    ? { label: "全部收起", nextCollapsed: [...outside, ...visible] }
    : { label: "全部展开", nextCollapsed: outside };
}

export function digestDetailTopic(report: DailyDigest, entry: DigestTopic, group?: GapType): IdeaTopic {
  if (entry.snapshot) return entry.snapshot.topic;
  const gapType = group ?? gapTypes.find(type => report.topGaps[type].some(pick => pick.id === entry.id)) ?? null;
  return { ...entry, archived: true, date: report.date, gapType };
}

export function digestReadingSequence(report: DailyDigest, expandedGroups: readonly GapType[], opened: IdeaTopic) {
  const topics = new Map<string, IdeaTopic>();
  function add(entry: DigestTopic, group?: GapType) {
    // A lead and a category pick can preserve different observations of the same topic.
    if (!topics.has(entry.id)) topics.set(entry.id, entry.id === opened.id ? opened : digestDetailTopic(report, entry, group));
  }
  if (report.topTrend) add(report.topTrend);
  for (const group of expandedGroups) {
    for (const entry of report.topGaps[group]) add(entry, group);
  }
  return [...topics.values()];
}

export function digestExport(report: DailyDigest, selected: GapType | null, intro?: string | null) {
  const markdown = digestMarkdown(report.date, report.topTrend, report.topGaps, selected ? [selected] : undefined);
  const introLine = intro && aiMarkdownLine(intro);
  return {
    filename: `trendgap-digest-${report.date}.md`,
    markdown: introLine ? markdown.replace("\n## 今日头号趋势", () =>
      `\n## 主编导语\n\n${introLine}\n\n## 今日头号趋势`) : markdown,
  };
}

const graphemes = new Intl.Segmenter("zh-CN", { granularity: "grapheme" });
const fallbackAngles: Record<GapType, string> = {
  tutorial: "用一个最小示例演示操作步骤和预期结果。",
  alternative: "让候选方案完成同一项任务，比较成本与使用体验。",
  pain_point: "复现用户遇到的问题，再实测一种规避办法。",
  deep_dive: "用一个具体案例讲清背后的工作原理。",
};

// The classifier introduces its suggested headline before the concrete reporting step.
const pitchIntro = /^(?:可写《[^》]*》|(?:可做一次从|可围绕|围绕|把|从|以)「[^」]*」(?:到「[^」]*」)?[^。]*)。\s*(?=\S)/u;

function briefLine(value: string, limit: number) {
  const text = value.replace(/\s+/gu, " ").trim();
  if (text.length <= limit) return text;
  const characters: string[] = [];
  for (const { segment } of graphemes.segment(text)) {
    if (characters.length === limit) return characters.slice(0, -1).join("").trimEnd() + "…";
    characters.push(segment);
  }
  return text;
}

export function digestSocialBrief(report: DailyDigest, selectedGap: GapType | null = null, intro?: string | null): string {
  const types = selectedGap ? [selectedGap] : gapTypes;
  const picks = rankGaps(types.flatMap(type => report.topGaps[type].map(topic => ({ ...topic, type }))));
  const lines = [
    `选题速报 · ${report.date}`,
    ...(intro?.trim() ? ["", "主编导语", intro.replace(/\s+/gu, " ").trim(), ""] : []),
    `头号趋势 · ${report.topTrend ? briefLine(report.topTrend.title, 60) : "暂无"}`,
    "",
    selectedGap ? `精选缺口 · ${gapLabels[selectedGap]}` : "精选缺口",
  ];
  if (!picks.length) lines.push("当前范围暂无入选缺口。");
  for (const [index, pick] of picks.entries()) {
    const reason = pick.gapReason.trim();
    const action = reason.replace(pitchIntro, "").replace(/\s*\d+ 个平台有相近的讨论。$/u, "");
    lines.push(`${index + 1}）${gapLabels[pick.type]} · ${briefLine(pick.title, 48)}`,
      `切入点 · ${briefLine(action || reason || fallbackAngles[pick.type], 60)}`);
  }
  const platforms = new Set([...(report.topTrend?.sourceIds ?? []), ...picks.flatMap(pick => pick.sourceIds)]);
  const names = [...platforms].map(id => sources[id].name).join("、");
  lines.push("", `来源 · ${platforms.size} 个平台${names ? `（${names}）` : ""}`);
  return lines.join("\n");
}
