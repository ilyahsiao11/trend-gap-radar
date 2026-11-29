import { sources } from "@/config/sources";
import { aiBriefStyles, type AiBriefStyle } from "../ai-brief-style";
import type { AiBrief } from "../ai-content";
import { restorePainPitch } from "../engine/gaps";
import { topicTranslationItem, type Translation } from "../translation-shared";
import type { SourceItem } from "../types";
import { aiBriefMarkdown } from "./ai-writing";
import { discussionLabel, discussionUrl, gapLabels, isArchived, type IdeaTopic } from "./model";
import { contentOutline } from "./outline";
import { hasLibraryNote } from "./library-search";
import { readSavedBriefs, type SavedBriefs } from "./saved-briefs";
import { record, safeUrl, validTopic } from "./validation";

export { filterLibrary } from "./library-search";
export type { SavedBrief, SavedBriefs } from "./saved-briefs";

export const statusLabels = { planned: "待写", drafting: "起稿中", published: "已发布" } as const;
export type WritingStatus = keyof typeof statusLabels;
export type LibrarySort = "updated" | "gap" | "velocity";
export type SavedStatuses = ReadonlyMap<string, WritingStatus>;
export const writingStatuses = Object.keys(statusLabels) as WritingStatus[];

export interface LibraryEntry {
  topic: IdeaTopic;
  note: string;
  savedAt: string;
  updatedAt?: string;
  status: WritingStatus;
  savedBriefs?: SavedBriefs;
}

export function savedStatusesById(entries: readonly LibraryEntry[]): SavedStatuses {
  return new Map(entries.map(entry => [entry.topic.id, entry.status]));
}

export function saveButtonLabel(status: WritingStatus | undefined) {
  if (!status) return "收藏";
  return status === "planned" ? "已收藏" : statusLabels[status];
}

export function restoreLibraryPitch(topic: IdeaTopic): IdeaTopic {
  if (topic.gapType !== "pain_point") return topic;
  return isArchived(topic) ? restorePainPitch(topic) : restorePainPitch(topic, topic.primaryItem, topic.relatedItems);
}

export const libraryPrefix = "trend-gap-radar.library.v1.";
type LibraryStorage = Pick<Storage, "length" | "key" | "getItem" | "setItem" | "removeItem">;

export function parseEntry(raw: string | null, id: string): LibraryEntry | null {
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (record(value) && validTopic(value.topic) && value.topic.id === id && typeof value.note === "string"
      && typeof value.savedAt === "string" && Number.isFinite(Date.parse(value.savedAt))) {
      const status = writingStatuses.find(status => status === value.status) ?? "planned";
      const updated = typeof value.updatedAt === "string" && Number.isFinite(Date.parse(value.updatedAt))
        ? { updatedAt: value.updatedAt } : {};
      const savedBriefs = readSavedBriefs(value.savedBriefs);
      return { topic: restoreLibraryPitch(value.topic), savedAt: value.savedAt, note: value.note, status, ...updated,
        ...(savedBriefs ? { savedBriefs } : {}) };
    }
  } catch {
    // Other selections remain usable if a stored record is incomplete.
  }
  return null;
}

export function readLibrary(storage: LibraryStorage): LibraryEntry[] {
  const entries: LibraryEntry[] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (!key?.startsWith(libraryPrefix)) continue;
    const entry = parseEntry(storage.getItem(key), key.slice(libraryPrefix.length));
    if (entry) entries.push(entry);
  }
  return entries.sort((a, b) => Date.parse(b.savedAt) - Date.parse(a.savedAt));
}

export function writeEntry(storage: LibraryStorage, id: string, entry: LibraryEntry | null) {
  // One key per topic keeps an edit in another tab from replacing the whole library.
  if (entry) storage.setItem(libraryPrefix + id, JSON.stringify(entry));
  else storage.removeItem(libraryPrefix + id);
}

function nextEditTime(previous: LibraryEntry, now: Date, briefTime?: string) {
  // Keep successive edits ordered even when two devices' clocks differ.
  const previousEdit = Date.parse(previous.updatedAt ?? previous.savedAt);
  const latest = briefTime ? Math.max(previousEdit, Date.parse(briefTime)) : previousEdit;
  return new Date(Math.max(now.getTime(), latest + 1)).toISOString();
}

export function changeEntry(previous: LibraryEntry | undefined, topic: IdeaTopic, edit?: string | { status: WritingStatus }, now = new Date()): LibraryEntry | null {
  if (!previous) return typeof edit === "object" ? null : { topic, savedAt: now.toISOString(), note: edit ?? "", status: "planned" };
  if (edit === undefined) return null;
  const note = typeof edit === "string" ? edit : previous.note;
  const status = typeof edit === "object" ? edit.status : previous.status;
  if (note === previous.note && status === previous.status) return previous;
  return { ...previous, note, status, updatedAt: nextEditTime(previous, now) };
}

export function saveLibraryBrief(previous: LibraryEntry | undefined, topic: IdeaTopic,
  style: AiBriefStyle, brief: AiBrief, now = new Date()): LibraryEntry {
  if (!previous) {
    const savedAt = now.toISOString();
    return { topic, note: "", status: "planned", savedAt, savedBriefs: { [style]: { brief, savedAt } } };
  }
  const savedAt = nextEditTime(previous, now, previous.savedBriefs?.[style]?.savedAt);
  return { ...previous, updatedAt: savedAt, savedBriefs: { ...previous.savedBriefs, [style]: { brief, savedAt } } };
}

export function removeLibraryBrief(previous: LibraryEntry | undefined, style: AiBriefStyle, now = new Date()): LibraryEntry | null {
  if (!previous) return null;
  const removed = previous.savedBriefs?.[style];
  if (!removed) return previous;
  const { savedBriefs: { [style]: _, ...remaining } = {}, ...entry } = previous;
  return { ...entry, updatedAt: nextEditTime(previous, now, removed.savedAt),
    ...(Object.keys(remaining).length ? { savedBriefs: remaining } : {}) };
}

export function libraryStatusCounts(entries: readonly LibraryEntry[]): Record<WritingStatus, number> {
  const counts = { planned: 0, drafting: 0, published: 0 };
  for (const entry of entries) counts[entry.status]++;
  return counts;
}

export function libraryOverview(entries: readonly LibraryEntry[]) {
  const withNotes = entries.filter(entry => hasLibraryNote(entry.note)).length;
  return { total: entries.length, ...libraryStatusCounts(entries), withNotes };
}

export function sortLibrary(entries: readonly LibraryEntry[], sort: LibrarySort = "updated"): LibraryEntry[] {
  return [...entries].sort((a, b) => {
    if (sort !== "updated") {
      const gap = b.topic.gapScore - a.topic.gapScore;
      const velocity = b.topic.velocityScore - a.topic.velocityScore;
      const byScore = sort === "gap" ? gap || velocity : velocity || gap;
      if (byScore) return byScore;
    }
    const recent = Date.parse(b.updatedAt ?? b.savedAt) - Date.parse(a.updatedAt ?? a.savedAt);
    return recent || a.topic.id.localeCompare(b.topic.id, "en");
  });
}

function literal(text: string) {
  return text.replace(/([\\`*_{}\[\]<>#!|~])/gu, "\\$1");
}

function singleLine(text: string) {
  return literal(text.replace(/\s+/gu, " ").trim());
}

function markdownLink(label: string, url: string) {
  return safeUrl(url) ? `[${singleLine(label)}](<${new URL(url).href}>)` : singleLine(label);
}

function sourceLine(item: SourceItem) {
  const discussion = discussionUrl(item);
  const article = markdownLink(discussionLabel(item), item.url);
  const links = discussion === item.url ? article : article + " · " + markdownLink("社区讨论", discussion);
  return `- ${sources[item.source].name} · ${links}`;
}

function outlineLines(topic: IdeaTopic, heading: string) {
  const outline = contentOutline(topic);
  return outline.length ? ["", heading, "", ...outline.map((step, index) => `${index + 1}. ${singleLine(step)}`)] : [];
}

export function topicBriefMarkdown(topic: IdeaTopic, writing?: Pick<LibraryEntry, "status" | "note">, translation?: Translation) {
  const type = topic.gapType ? gapLabels[topic.gapType] : "普通热点";
  const titleZh = translation?.titleZh && singleLine(translation.titleZh);
  const lines = [`# ${titleZh || singleLine(topic.title)}`, ""];
  if (titleZh) lines.push(`> 原题：${singleLine(topic.title)}`, "");
  lines.push(
    `流速 ${topic.velocityScore}/100 · 缺口分 ${topic.gapScore}/100 · ${type}`,
  );
  if (translation?.summaryZh) {
    const original = topicTranslationItem(topic).summary;
    if (original) lines.push("", "## 内容简述", "", singleLine(translation.summaryZh), "", `> 原文：${singleLine(original)}`);
  }
  lines.push(
    "", "## 选题切入", "",
    singleLine(topic.gapReason) || (topic.gapType ? "暂无切入理由。" : "当前话题尚未识别出内容缺口。"),
  );
  lines.push(...outlineLines(topic, "## 建议内容大纲"), "", "## 原帖", "");
  if (isArchived(topic)) {
    lines.push(`- ${markdownLink(topic.title, topic.url)}`);
  } else {
    lines.push(sourceLine(topic.primaryItem));
    if (topic.relatedItems.length) {
      const heading = topic.resonance ? "## 关联讨论 · " + singleLine(topic.resonance.entity) : "## 关联讨论";
      lines.push("", heading, "", ...topic.relatedItems.map(sourceLine));
    }
  }
  if (writing) {
    lines.push("", "## 我的选题", "", `创作状态 · ${statusLabels[writing.status]}`,
      ...noteLines(writing.note, "### 灵感备注"));
  }
  return lines.join("\n") + "\n";
}

function noteLines(note: string, heading: string) {
  const trimmed = note.trim();
  if (!trimmed) return [];
  return ["", heading, "", ...trimmed.split(/\r\n?|\n/u).map(line => `> ${literal(line)}`)];
}

export function libraryEntryMarkdown(entry: LibraryEntry, translation?: Translation) {
  const base = topicBriefMarkdown(entry.topic, entry, translation);
  const sections = savedBriefSections(entry.savedBriefs);
  return sections.length ? base + sections.join("\n") + "\n" : base;
}

function savedBriefSections(savedBriefs: SavedBriefs | undefined, nested = false) {
  const sections: string[] = [];
  for (const style of aiBriefStyles) {
    const archive = savedBriefs?.[style];
    if (!archive) continue;
    const markdown = aiBriefMarkdown(archive.brief, style);
    sections.push("", nested ? markdown.replace(/^#{2,3} /gmu, "##$&") : markdown);
  }
  return sections;
}

function entryLines({ topic, note, savedBriefs }: LibraryEntry) {
  const url = isArchived(topic) ? topic.url : topic.primaryItem.url;
  const lines = ["", `### ${singleLine(topic.title)}`, "", `- 流速 ${topic.velocityScore}/100 · 热度 ${topic.heatIndex}/100`,
    `- 信源：${topic.sourceIds.map(id => sources[id].name).join("、")}`];
  if (safeUrl(url)) {
    const discussion = isArchived(topic) ? url : discussionUrl(topic.primaryItem);
    lines.push("- " + markdownLink("查看原帖", url) + (discussion === url ? "" : " · " + markdownLink("社区讨论", discussion)));
  }
  if (topic.gapType) {
    lines.push(`- ${gapLabels[topic.gapType]} · 缺口分 ${topic.gapScore}/100`);
    if (topic.gapReason) lines.push("", singleLine(topic.gapReason));
    lines.push(...outlineLines(topic, "#### 建议内容大纲"));
  }
  if (!isArchived(topic) && topic.relatedItems.length) {
    lines.push("", "#### 关联讨论", "", ...topic.relatedItems.map(sourceLine));
  }
  lines.push(...noteLines(note, "#### 灵感备注"), ...savedBriefSections(savedBriefs, true));
  return lines;
}

export function libraryMarkdown(entries: readonly LibraryEntry[], date: string) {
  const lines = ["# TrendGap Radar 选题简报", "", `导出日期 ${date}，共 ${entries.length} 条选题。`];
  for (const status of writingStatuses) {
    const group = entries.filter(entry => entry.status === status);
    if (!group.length) continue;
    lines.push("", `## ${statusLabels[status]}`);
    for (const entry of group) lines.push(...entryLines(entry));
  }
  return lines.join("\n") + "\n";
}
