import type { AiBrief } from "../ai-content";
import type { IdeaTopic } from "./model";

export function aiMarkdownLine(text: string) {
  return text.replace(/\s+/gu, " ").trim().replace(/[\\`*_{}\[\]<>#!|~]/gu, "\\$&");
}

export function aiBriefMarkdown(brief: AiBrief) {
  const bullets = (lines: readonly string[]) => lines.map(line => "- " + aiMarkdownLine(line));
  return [
    "## AI 深度拆解", "", "### 标题备选", "", ...bullets(brief.titles), "",
    "### 差异化切入角度", "", aiMarkdownLine(brief.angle), "",
    "### 写作大纲", "", ...brief.outline.map((step, index) => `${index + 1}. ${aiMarkdownLine(step)}`), "",
    "### 事实核查清单", "", ...bullets(brief.factChecks),
  ].join("\n");
}

export function addAiBriefToNote(topic: IdeaTopic, note: string, markdown: string,
  onNote: (topic: IdeaTopic, note: string) => void): boolean {
  if (note.includes(markdown)) return false;
  const separator = note.endsWith("\n\n") ? "" : note.endsWith("\n") ? "\n" : "\n\n";
  onNote(topic, note ? note + separator + markdown : markdown);
  return true;
}
