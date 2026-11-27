import { sources } from "@/config/sources";
import type { SourceId, SourceItem } from "../types";
import { discussionLabel, discussionUrl, gapLabels, isArchived, type IdeaTopic } from "./model";
import { contentOutline } from "./outline";

export interface LibraryEntry {
  topic: IdeaTopic;
  note: string;
  savedAt: string;
}

export const libraryPrefix = "trend-gap-radar.library.v1.";
type LibraryStorage = Pick<Storage, "length" | "key" | "getItem" | "setItem" | "removeItem">;

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isSource(value: unknown): value is SourceId {
  return typeof value === "string" && Object.hasOwn(sources, value);
}

function safeUrl(value: unknown) {
  if (typeof value !== "string") return false;
  try {
    return ["http:", "https:"].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

function stringList(value: unknown) {
  return Array.isArray(value) && value.every(item => typeof item === "string");
}

function validItem(item: unknown) {
  return record(item) && typeof item.id === "string" && isSource(item.source)
    && (item.region === "overseas" || item.region === "cn") && typeof item.title === "string"
    && typeof item.description === "string" && safeUrl(item.url)
    && (item.publishedAt === null || typeof item.publishedAt === "string")
    && Number.isFinite(item.comments) && Number.isFinite(item.points) && stringList(item.tags);
}

function validTopic(topic: unknown): topic is IdeaTopic {
  if (!record(topic) || typeof topic.id !== "string" || typeof topic.title !== "string"
    || !Array.isArray(topic.sourceIds) || !topic.sourceIds.length || !topic.sourceIds.every(isSource)
    || !Number.isFinite(topic.velocityScore) || !Number.isFinite(topic.heatIndex)
    || !Number.isFinite(topic.gapScore) || typeof topic.gapReason !== "string"
    || !(topic.gapType === null || (typeof topic.gapType === "string" && Object.hasOwn(gapLabels, topic.gapType)))) return false;

  if ("archived" in topic) return topic.archived === true && safeUrl(topic.url) && typeof topic.date === "string";
  const resonance = topic.resonance;
  if (resonance !== undefined && !(record(resonance) && typeof resonance.entity === "string"
    && Array.isArray(resonance.sourceGroups) && resonance.sourceGroups.every(group =>
      Array.isArray(group) && group.every(isSource)))) return false;
  return validItem(topic.primaryItem) && Array.isArray(topic.relatedItems) && topic.relatedItems.every(validItem)
    && Array.isArray(topic.sparkline) && topic.sparkline.every(Number.isFinite)
    && ["surging", "rising", "steady", "cooling"].includes(String(topic.trendStatus))
    && stringList(topic.keywords) && typeof topic.category === "string";
}

export function parseEntry(raw: string | null, id: string): LibraryEntry | null {
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (record(value) && validTopic(value.topic) && value.topic.id === id && typeof value.note === "string"
      && typeof value.savedAt === "string" && Number.isFinite(Date.parse(value.savedAt))) {
      return { topic: value.topic, savedAt: value.savedAt, note: value.note };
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

export function changeEntry(previous: LibraryEntry | undefined, topic: IdeaTopic, note?: string, now = new Date()): LibraryEntry | null {
  if (note === undefined && previous) return null;
  return { topic: previous?.topic ?? topic, savedAt: previous?.savedAt ?? now.toISOString(), note: note ?? "" };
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

export function topicBriefMarkdown(topic: IdeaTopic) {
  const type = topic.gapType ? gapLabels[topic.gapType] : "普通热点";
  const lines = [`# ${singleLine(topic.title)}`, "",
    `流速 ${topic.velocityScore}/100 · 缺口分 ${topic.gapScore}/100 · ${type}`,
    "", "## 选题切入", "",
    singleLine(topic.gapReason) || (topic.gapType ? "暂无切入理由。" : "当前话题尚未识别出内容缺口。"),
  ];
  const outline = contentOutline(topic);
  if (outline.length) {
    lines.push("", "## 建议内容大纲", "", ...outline.map((step, index) => `${index + 1}. ${singleLine(step)}`));
  }
  lines.push("", "## 原帖", "");
  if (isArchived(topic)) {
    lines.push(`- ${markdownLink(topic.title, topic.url)}`);
  } else {
    lines.push(sourceLine(topic.primaryItem));
    if (topic.relatedItems.length) {
      const heading = topic.resonance ? "## 关联讨论 · " + singleLine(topic.resonance.entity) : "## 关联讨论";
      lines.push("", heading, "", ...topic.relatedItems.map(sourceLine));
    }
  }
  return lines.join("\n") + "\n";
}

export function libraryMarkdown(entries: readonly LibraryEntry[], date: string) {
  const lines = ["# TrendGap Radar 选题简报", "", `导出日期 ${date}，共 ${entries.length} 条选题。`];
  for (const { topic, note } of entries) {
    const url = isArchived(topic) ? topic.url : topic.primaryItem.url;
    const title = singleLine(topic.title);
    lines.push("", `## ${title}`, "", `- 流速 ${topic.velocityScore}/100 · 热度 ${topic.heatIndex}/100`,
      `- 信源：${topic.sourceIds.map(id => sources[id].name).join("、")}`);
    if (safeUrl(url)) lines.push("- " + markdownLink("查看原帖", url));
    if (topic.gapType) {
      lines.push(`- ${gapLabels[topic.gapType]} · 缺口分 ${topic.gapScore}/100`);
      if (topic.gapReason) lines.push("", literal(topic.gapReason.replace(/\s+/gu, " ")));
    }
    if (note.trim()) lines.push("", "灵感备注", "", ...note.trim().split(/\r?\n/u).map(line => `> ${literal(line)}`));
  }
  return lines.join("\n") + "\n";
}
