import type { AiBrief } from "../ai-content";
import { aiBriefStyleLabels, defaultAiBriefStyle, parseAiBriefStyle, type AiBriefStyle } from "../ai-brief-style";
import type { IdeaTopic } from "./model";

export const aiBriefStyleKey = "trendgap.ai-brief-style.v1";

export function readAiBriefStyle(storage?: Pick<Storage, "getItem">): AiBriefStyle {
  try { return parseAiBriefStyle((storage ?? window.localStorage).getItem(aiBriefStyleKey)); }
  catch { return defaultAiBriefStyle; }
}

export function writeAiBriefStyle(style: AiBriefStyle, storage?: Pick<Storage, "setItem">) {
  try { (storage ?? window.localStorage).setItem(aiBriefStyleKey, style); }
  catch { /* The active style still applies in this drawer. */ }
}

export function aiBriefQuery(id: string, style: AiBriefStyle) {
  return new URLSearchParams({ id, style }).toString();
}

export function aiMarkdownLine(text: string) {
  return text.replace(/\s+/gu, " ").trim().replace(/[\\`*_{}\[\]<>#!|~]/gu, "\\$&");
}

const baseTitle = "## AI 深度拆解";
const briefTitle = (style: AiBriefStyle) => `${baseTitle}（${aiBriefStyleLabels[style]}）`;

export function aiBriefMarkdown(brief: AiBrief, style: AiBriefStyle = defaultAiBriefStyle) {
  const bullets = (lines: readonly string[]) => lines.map(line => "- " + aiMarkdownLine(line));
  return [
    briefTitle(style), "", "### 标题备选", "", ...bullets(brief.titles), "",
    "### 差异化切入角度", "", aiMarkdownLine(brief.angle), "",
    "### 写作大纲", "", ...brief.outline.map((step, index) => `${index + 1}. ${aiMarkdownLine(step)}`), "",
    "### 事实核查清单", "", ...bullets(brief.factChecks),
  ].join("\n");
}

export function hasAiBriefInNote(note: string, markdown: string, style: AiBriefStyle = defaultAiBriefStyle) {
  if (note.includes(markdown)) return true;
  const title = briefTitle(style) + "\n";
  return style === defaultAiBriefStyle && markdown.startsWith(title)
    && note.includes(baseTitle + "\n" + markdown.slice(title.length));
}

export function addAiBriefToNote(topic: IdeaTopic, note: string, markdown: string,
  onNote: (topic: IdeaTopic, note: string) => void, style: AiBriefStyle = defaultAiBriefStyle): boolean {
  if (hasAiBriefInNote(note, markdown, style)) return false;
  const separator = note.endsWith("\n\n") ? "" : note.endsWith("\n") ? "\n" : "\n\n";
  onNote(topic, note ? note + separator + markdown : markdown);
  return true;
}
