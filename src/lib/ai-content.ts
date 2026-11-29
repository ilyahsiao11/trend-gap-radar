import { sources } from "../config/sources";
import { parseAiBriefStyle } from "./ai-brief-style";
import { gapLabels, isArchived, itemDescription, type IdeaTopic } from "./client/model";
import { record } from "./client/validation";
import type { GapType } from "./types";

export type AiContentProvider = "openai" | "deepseek" | "cache" | "none";

export interface AiBriefInput {
  id: string;
  title: string;
  summary: string;
  sourceNames: string[];
  gapType: GapType | null;
  gapReason: string;
  relatedTitles: string[];
}

export interface AiBrief {
  titles: string[];
  angle: string;
  outline: string[];
  factChecks: string[];
}

export type AiBriefResponse = { brief: AiBrief | null; provider: AiContentProvider };
export type AiDigestResponse = { intro: string | null; provider: AiContentProvider };

const inputLimits = { title: 320, summary: 1200, sourceName: 80, gapReason: 1200, sources: 16, related: 5 } as const;

function tidy(text: string) {
  return text.trim().replace(/\s+/gu, " ");
}

function short(text: string, max: number) {
  return tidy(text).slice(0, max).replace(/[\uD800-\uDBFF]$/u, "").trimEnd();
}

export function validAiTopicId(value: unknown): value is string {
  return typeof value === "string" && /^[\p{L}\p{N}_.:/-]{1,320}$/u.test(value);
}

export function validAiDigestDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/u.test(value)) return false;
  const stamp = new Date(value + "T00:00:00Z");
  return Number.isFinite(stamp.getTime()) && stamp.toISOString().slice(0, 10) === value;
}

export function topicBriefInput(topic: IdeaTopic): AiBriefInput {
  return {
    id: topic.id,
    title: short(topic.title, inputLimits.title),
    summary: isArchived(topic) ? "" : short(itemDescription(topic.primaryItem), inputLimits.summary),
    sourceNames: [...new Set(topic.sourceIds)].slice(0, inputLimits.sources).map(id => sources[id].name),
    gapType: topic.gapType,
    gapReason: short(topic.gapReason, inputLimits.gapReason),
    relatedTitles: isArchived(topic) ? [] : topic.relatedItems.slice(0, inputLimits.related).map(item => short(item.title, inputLimits.title)),
  };
}

function boundedText(value: unknown, maximum: number): value is string {
  return typeof value === "string" && value.length <= maximum && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(value);
}

function textArray(value: unknown, maximum: number, itemLimit: number, minimum = 0): value is string[] {
  return Array.isArray(value) && value.length >= minimum && value.length <= maximum
    && value.every(item => boundedText(item, itemLimit) && item.trim().length > 0);
}

export function parseAiBriefInput(value: unknown): AiBriefInput | null {
  if (!record(value) || Object.keys(value).length !== 7) return null;
  const { id, title, summary, sourceNames, gapType, gapReason, relatedTitles } = value;
  if (!validAiTopicId(id) || !boundedText(title, inputLimits.title) || !title.trim()
    || !boundedText(summary, inputLimits.summary) || !boundedText(gapReason, inputLimits.gapReason)
    || !textArray(sourceNames, inputLimits.sources, inputLimits.sourceName, 1)
    || !textArray(relatedTitles, inputLimits.related, inputLimits.title)
    || (gapType !== null && (typeof gapType !== "string" || !Object.hasOwn(gapLabels, gapType)))) return null;
  return { id, title: tidy(title), summary: tidy(summary), sourceNames: sourceNames.map(tidy),
    gapType: gapType as GapType | null, gapReason: tidy(gapReason), relatedTitles: relatedTitles.map(tidy) };
}

export function parseAiBriefRequest(value: unknown) {
  if (!record(value)) return null;
  const { style, ...body } = value;
  const input = parseAiBriefInput(body);
  return input && { input, style: parseAiBriefStyle(style) };
}

function prose(value: unknown, maximum: number, minimum = 1) {
  if (typeof value !== "string") return null;
  const text = tidy(value);
  return text.length >= minimum && boundedText(text, maximum) && /\p{Script=Han}/u.test(text) ? text : null;
}

function proseList(value: unknown, minimum: number, maximum: number, length: number): string[] | null {
  if (!Array.isArray(value) || value.length < minimum || value.length > maximum) return null;
  const list = value.map(item => prose(item, length));
  return list.every((item): item is string => item !== null) && new Set(list).size === list.length ? list : null;
}

export function parseAiBrief(value: unknown): AiBrief | null {
  if (!record(value) || Object.keys(value).length !== 4) return null;
  const titles = proseList(value.titles, 3, 3, 100);
  const angle = prose(value.angle, 500);
  const outline = proseList(value.outline, 4, 5, 240);
  const factChecks = proseList(value.factChecks, 2, 3, 220);
  return titles && angle && outline && factChecks ? { titles, angle, outline, factChecks } : null;
}

export function parseAiDigestIntro(value: unknown): string | null {
  return record(value) && Object.keys(value).length === 1 ? prose(value.intro, 240, 20) : null;
}
